import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Asset, AssetUriVersion } from "expo-media-library";
import * as MediaLibrary from "expo-media-library/legacy";
import * as FileSystem from "expo-file-system/legacy";
import {
  checkUploads,
  forgetAccess,
  getAccess,
  hasContent,
  HttpError,
  UnauthorizedError,
  uploadFile,
  type Access,
} from "@/services/HarborClient";
import {
  clearUploadMemory,
  loadUploadMemory,
  saveUploadMemory,
  withPhoneLibrary,
  type UploadMemory,
} from "@/services/uploadMemory";

// Copies every new photo and video to Harbor, one way: nothing is ever deleted or
// changed on the phone. It runs while the app is open and picks up where it left off.

export type UploadState = {
  phase: "idle" | "checking" | "uploading" | "done" | "waiting" | "noPermission";
  message: string; // why it is waiting
  total: number;
  added: number; // how many of those are new; the rest changed on the phone
  done: number;
  uploaded: number; // files Harbor did not have yet
  current: string; // file being sent
  sent: number; // how much of it, 0 to 1
  failed: { name: string; reason: string }[];
  skipped: number; // kinds of files Harbor does not store
  limited: boolean; // the user shared only some photos with the app
};

const initial: UploadState = {
  phase: "idle",
  message: "",
  total: 0,
  added: 0,
  done: 0,
  uploaded: 0,
  current: "",
  sent: 0,
  failed: [],
  skipped: 0,
  limited: false,
};

let state = initial;
const listeners = new Set<() => void>();

function set(change: Partial<UploadState>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

export function subscribeToUploads(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getUploadState = () => state;
export const useUploadState = () => useSyncExternalStore(subscribeToUploads, getUploadState);

// New photos still to go. Changes far less often than the full state.
export const useUploadsLeft = () =>
  useSyncExternalStore(subscribeToUploads, () =>
    state.phase === "uploading" ? Math.max(0, state.added - state.done - state.failed.length) : 0
  );

// ── When to run ─────────────────────────────────────────────────────────────

const RETRY_MS = 30_000;
const KEEP_AWAKE_TAG = "harbor-upload";

let running: Promise<void> | null = null;
let again = false;
let retry: ReturnType<typeof setTimeout> | undefined;

// Starts an upload, or if one is running, another look for new photos after it.
export function startUploads(): Promise<void> {
  clearTimeout(retry);
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await run();
    } while (again && state.phase === "done");
  })().finally(() => {
    running = null;
    if (state.phase === "waiting") {
      retry = setTimeout(() => {
        if (AppState.currentState === "active") startUploads();
      }, RETRY_MS);
    }
  });
  return running;
}

// Uploads whenever the app is opened or comes back to the front.
export function uploadWhileOpen(): () => void {
  startUploads();
  const sub = AppState.addEventListener("change", (s) => {
    if (s === "active") startUploads();
  });
  return () => {
    sub.remove();
    clearTimeout(retry);
  };
}

// Compares the whole camera roll with Harbor again, such as after losing files there.
export async function recheckEverything(): Promise<void> {
  await running;
  await clearUploadMemory();
  await startUploads();
}

// ── One run ─────────────────────────────────────────────────────────────────

// Stops the run; it is tried again shortly.
class Waiting extends Error {}

type QueueItem = { asset: MediaLibrary.Asset; isNew: boolean };

const PAGE_SIZE = 500;
const SAVE_EVERY_MS = 5000;
const MAX_FAILURES_IN_A_ROW = 5;
const ICLOUD_TIMEOUT_MS = 10 * 60_000;
// Bigger files are not compared first: iOS reads them into memory for it.
const COMPARE_MAX_BYTES = 50 * 1024 * 1024;

const takenAt = (a: MediaLibrary.Asset) =>
  Math.round(a.creationTime || a.modificationTime || Date.now());
export const modifiedAt = (a: MediaLibrary.Asset) => Math.round(a.modificationTime || 0);

async function run() {
  set({ ...initial, phase: "checking" });
  try {
    let permission = await MediaLibrary.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await MediaLibrary.requestPermissionsAsync();
    }
    if (!permission.granted) {
      set({ phase: "noPermission" });
      return;
    }
    set({ limited: permission.accessPrivileges === "limited" });
    await homeAccess();

    const memory = await loadUploadMemory();
    let savedAt = 0;
    const save = async (force = false) => {
      if (!force && Date.now() - savedAt < SAVE_EVERY_MS) return;
      savedAt = Date.now();
      await saveUploadMemory();
    };

    const queue = await findNew(memory);
    await save(true);
    if (queue.length === 0) {
      set({ phase: "done" });
      return;
    }

    // New ones first. iOS sometimes changes the date of many photos at once, and those
    // are mostly just compared.
    queue.sort((a, b) => Number(b.isNew) - Number(a.isNew));
    set({ phase: "uploading", total: queue.length, added: queue.filter((i) => i.isNew).length });
    // The upload stops when the screen locks, so keep it on.
    await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    try {
      let failuresInARow = 0;
      for (const item of queue) {
        try {
          await sendItem(item);
          memory[item.asset.id] = modifiedAt(item.asset);
          failuresInARow = 0;
          set({ done: state.done + 1 });
          await save();
        } catch (e: any) {
          if (e instanceof Waiting) throw e;
          // Not remembered, so it is tried again next time.
          const reason = e?.message ?? String(e);
          set({ failed: [...state.failed, { name: item.asset.filename, reason }] });
          if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) throw new Waiting(reason);
        }
      }
    } finally {
      await deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
      await save(true);
    }
    set({ phase: "done", current: "", sent: 0 });
  } catch (e: any) {
    set({ phase: "waiting", message: e?.message ?? String(e), current: "", sent: 0 });
  }
}

// Harbor's address on the home network. Through Tailscale this could be hundreds of
// photos over mobile data, so uploads wait for home Wi-Fi.
async function homeAccess(): Promise<Access> {
  let access: Access;
  try {
    access = await getAccess();
  } catch (e) {
    if (e instanceof UnauthorizedError) throw new Waiting("Harbor didn't accept this iPhone. Pair it again.");
    throw new Waiting("Can't reach Harbor. Is it open on your PC, and are you on home Wi-Fi?");
  }
  if (!access.onLan) throw new Waiting("Waiting for home Wi-Fi.");
  return access;
}

// Goes through the camera roll, newest first, and returns what Harbor still needs.
async function findNew(memory: UploadMemory): Promise<QueueItem[]> {
  const queue: QueueItem[] = [];
  let after: string | undefined;
  for (;;) {
    // Not while a photo from Harbor is being saved: it must be remembered first.
    const { page, unknown } = await withPhoneLibrary(async () => {
      const page = await MediaLibrary.getAssetsAsync({
        mediaType: ["photo", "video"],
        sortBy: MediaLibrary.SortBy.creationTime,
        first: PAGE_SIZE,
        after,
      });
      return { page, unknown: page.assets.filter((a) => memory[a.id] === undefined) };
    });
    const answers = unknown.length
      ? await ask(unknown.map((a) => ({ name: a.filename, taken: takenAt(a) })))
      : [];
    const answer = new Map(unknown.map((a, i) => [a.id, answers[i]]));
    for (const asset of page.assets) {
      if (memory[asset.id] === undefined) {
        const a = answer.get(asset.id);
        if (a === "have") memory[asset.id] = modifiedAt(asset);
        else if (a === "skip") set({ skipped: state.skipped + 1 });
        else queue.push({ asset, isNew: true });
      } else if (memory[asset.id] !== modifiedAt(asset)) {
        // Uploaded before and changed since: it may have been edited.
        queue.push({ asset, isNew: false });
      }
    }
    if (!page.hasNextPage) return queue;
    after = page.endCursor;
  }
}

async function ask(items: { name: string; taken: number }[]) {
  const access = await homeAccess();
  try {
    return await checkUploads(access, items);
  } catch (e) {
    if (e instanceof HttpError) throw new Waiting(e.message);
    forgetAccess();
    throw new Waiting("Lost the connection to Harbor.");
  }
}

// Sends the original, and the edited version next to it if there is one.
async function sendItem({ asset, isNew }: QueueItem) {
  const photo = new Asset(`ph://${asset.id}`);
  const taken = takenAt(asset);
  const stem = asset.filename.replace(/\.[^.]*$/, "");

  const original = await fileFor(photo, AssetUriVersion.ORIGINAL);
  if (isNew) {
    const ext = extension(original) || extension(asset.filename);
    await sendFile(original, stem + ext, taken);
  }
  // iOS counts slow motion as an edit, and would re-encode the whole video for it.
  if (asset.mediaSubtypes?.includes("highFrameRate")) return;
  const current = await fileFor(photo, AssetUriVersion.CURRENT);
  if (current !== original) {
    const name = `${stem}_edit${extension(current)}`;
    if (!isNew && (await isInLibrary(current, name))) return;
    await sendFile(current, name, taken);
  }
}

const extension = (path: string) => path.match(/\.[^./]+$/)?.[0] ?? "";

// Gets the file from the photo library; iOS downloads it from iCloud if needed.
async function fileFor(photo: Asset, version: AssetUriVersion): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("iCloud took too long to send it")), ICLOUD_TIMEOUT_MS);
  });
  try {
    const uri = await Promise.race([photo.getUri({ version }), timeout]);
    return uri.split("#")[0];
  } finally {
    clearTimeout(timer);
  }
}

// Most photos whose date changed were not edited, so Harbor has the same file already.
async function isInLibrary(uri: string, name: string): Promise<boolean> {
  set({ current: name, sent: 0 });
  try {
    const { size } = (await FileSystem.getInfoAsync(uri)) as { size?: number };
    if (!size || size > COMPARE_MAX_BYTES) return false;
    const { md5 } = (await FileSystem.getInfoAsync(uri, { md5: true })) as { md5?: string };
    return !!md5 && (await hasContent(await homeAccess(), size, md5));
  } catch (e) {
    if (e instanceof Waiting) throw e;
    return false; // send it: Harbor compares it on arrival
  }
}

async function sendFile(uri: string, name: string, taken: number) {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists || !info.size) {
    // Typically still in iCloud. Syncthing stored these as empty files.
    throw new Error("The iPhone returned an empty file");
  }
  set({ current: name, sent: 0 });
  for (let attempt = 1; ; attempt++) {
    const access = await homeAccess();
    try {
      const isNew = await uploadFile(access, uri, name, taken, (sent) => {
        if (sent - state.sent >= 0.01) set({ sent });
      });
      if (isNew) set({ uploaded: state.uploaded + 1 });
      return;
    } catch (e) {
      if (e instanceof HttpError && e.status === 503) throw new Waiting(e.message);
      if (e instanceof HttpError && e.status !== 401) throw e;
      // Connection lost. Look for Harbor again and resend; it ignores duplicates.
      forgetAccess();
      if (attempt === 2) throw new Error("The connection dropped");
    }
  }
}
