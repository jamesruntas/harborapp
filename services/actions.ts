import { Alert, Linking } from "react-native";
import * as Haptics from "expo-haptics";
import { deleteMedia } from "@/services/HarborClient";
import { KIND_VIDEO } from "@/services/gridLayout";
import { library, refreshLibrary, removeFromLibrary } from "@/services/library";
import { NoPhotoAccess, saveToPhone } from "@/services/saveToPhone";
import { hideToast, showToast } from "@/services/toast";

// What can be done with selected photos, from the grid and from the viewer.

function describe(ids: number[]): string {
  const wanted = new Set(ids);
  const videos = library.get().items.filter((i) => wanted.has(i.id) && i.kind === KIND_VIDEO).length;
  const noun = videos === ids.length ? "Video" : videos === 0 ? "Photo" : "Item";
  return ids.length === 1 ? noun : `${ids.length} ${noun}s`;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

let busy = false;

export async function save(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  if (busy) {
    Alert.alert("One moment", "Harbor is still working on the previous photos.");
    return;
  }
  busy = true;
  let cancelled = false;
  const total = ids.length;
  const progress = (done: number, fraction: number) =>
    showToast({
      text: cancelled ? "Stopping…" : total === 1 ? "Saving to iPhone…" : `Saving ${done + 1} of ${total}…`,
      progress: (done + fraction) / total,
      onCancel: cancelled ? undefined : () => void (cancelled = true),
    });
  try {
    progress(0, 0);
    const result = await saveToPhone(ids, progress, () => cancelled);
    const parts = [];
    if (result.saved > 0) parts.push(`${result.saved} saved to iPhone`);
    if (result.already > 0) parts.push(total === 1 ? "Already on this iPhone" : `${result.already} already there`);
    if (result.failed.length > 0) parts.push(`${result.failed.length} failed`);
    if (result.cancelled) parts.unshift("Cancelled");
    showToast({
      text: parts.join(" · "),
      icon: result.failed.length > 0 ? "problem" : result.cancelled ? undefined : "done",
    });
    if (result.failed.length > 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const { name, reason } = result.failed[0];
      Alert.alert(
        `${count(result.failed.length, "item")} could not be saved`,
        `${name}: ${reason}${result.failed.length > 1 ? "\n\nThe others may have failed for the same reason." : ""}`
      );
    } else {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  } catch (e: any) {
    hideToast();
    if (e instanceof NoPhotoAccess) {
      Alert.alert("No access to your photos", "Allow access in Settings so Harbor can save photos to this iPhone.", [
        { text: "Cancel", style: "cancel" },
        { text: "Open Settings", onPress: () => void Linking.openSettings() },
      ]);
    } else {
      Alert.alert("Could not save", e?.message ?? String(e));
    }
  } finally {
    busy = false;
  }
}

const DELETE_AT_ONCE = 25;

// Asks first. Returns the ids that were deleted.
export function confirmDelete(ids: number[]): Promise<number[]> {
  if (ids.length === 0) return Promise.resolve([]);
  const what = describe(ids);
  const it = ids.length === 1 ? "It moves" : "They move";
  return new Promise((resolve) => {
    Alert.alert(
      `Delete ${what}?`,
      `${it} to the Recycle Bin on your PC. Photos on this iPhone are not touched.`,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve([]) },
        { text: `Delete ${what}`, style: "destructive", onPress: () => void runDelete(ids).then(resolve) },
      ],
      { onDismiss: () => resolve([]) }
    );
  });
}

async function runDelete(ids: number[]): Promise<number[]> {
  const deleted: number[] = [];
  let problem = "";
  for (let i = 0; i < ids.length && !problem; i += DELETE_AT_ONCE) {
    if (ids.length > DELETE_AT_ONCE) {
      showToast({ text: `Deleting ${i + 1} of ${ids.length}…`, progress: i / ids.length });
    }
    try {
      const answer = await deleteMedia(ids.slice(i, i + DELETE_AT_ONCE));
      deleted.push(...answer.deleted);
      if (answer.failed.length > 0) problem = answer.failed[0].error;
    } catch (e: any) {
      problem = e?.message ?? String(e);
    }
  }
  if (deleted.length > 0) removeFromLibrary(deleted);
  if (problem) {
    void refreshLibrary(); // Harbor may have done more than it could tell us
    hideToast();
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    Alert.alert(`${count(ids.length - deleted.length, "item")} not deleted`, problem);
  } else {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    showToast({ text: `${count(deleted.length, "item")} moved to the PC's Recycle Bin`, icon: "done" });
  }
  return deleted;
}
