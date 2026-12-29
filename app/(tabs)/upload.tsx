import { ActivityIndicator, Alert, FlatList, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PrimaryButton } from "@/components/Button";
import Icon, { type IconName } from "@/components/Icon";
import ScreenTitle from "@/components/ScreenTitle";
import { library } from "@/services/library";
import { colors, TAB_BAR_HEIGHT } from "@/services/theme";
import { recheckEverything, startUploads, useUploadState, type UploadState } from "@/services/uploader";

function summary(s: UploadState): { title: string; detail: string } {
  switch (s.phase) {
    case "idle":
    case "checking":
      return { title: "Looking for new photos…", detail: "Comparing your camera roll with Harbor." };
    case "uploading": {
      const next = s.done + s.failed.length + 1;
      if (next <= s.added) return { title: `Uploading ${next} of ${s.added}`, detail: "Keep Harbor open until this is finished." };
      const changed = s.total - s.added;
      return {
        title: `Checking ${Math.min(next - s.added, changed)} of ${changed}`,
        detail: "These are on your PC already, but their date changed on this iPhone. Only the ones you edited are sent.",
      };
    }
    case "waiting":
      return { title: "Upload is waiting", detail: `${s.message}\nHarbor tries again every 30 seconds.` };
    case "noPermission":
      return {
        title: "No access to your photos",
        detail: "Allow access to all photos in Settings so Harbor can upload them.",
      };
    case "done":
      return s.failed.length > 0
        ? { title: `${s.failed.length} not uploaded`, detail: "Harbor tries these again the next time you open the app." }
        : { title: "Everything is on your PC", detail: s.uploaded > 0 ? `${s.uploaded} uploaded just now.` : "Nothing new to upload." };
  }
}

function statusIcon(s: UploadState): { name: IconName; color: string } {
  if (s.phase === "done") return s.failed.length > 0 ? { name: "problem", color: "#FFD60A" } : { name: "done", color: "#30D158" };
  if (s.phase === "waiting") return { name: "offline", color: colors.secondary };
  if (s.phase === "noPermission") return { name: "locked", color: colors.secondary };
  return { name: "upload", color: colors.accent };
}

export default function UploadTab() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const s = useUploadState();
  const needsPairing = library.use((l) => l.needsPairing);
  const busy = s.phase === "idle" || s.phase === "checking" || s.phase === "uploading";
  const { title, detail } = summary(s);
  const progress = s.total > 0 ? (s.done + s.failed.length + s.sent) / s.total : 0;

  function confirmRecheck() {
    Alert.alert(
      "Compare everything again?",
      "Harbor uploads any photo that is missing on your PC, including ones you deleted there.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Compare", onPress: () => void recheckEverything() },
      ]
    );
  }

  return (
    <View style={styles.container}>
      <ScreenTitle>Upload</ScreenTitle>

      <FlatList
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + TAB_BAR_HEIGHT + 16 }}
        data={s.failed}
        keyExtractor={(_, i) => String(i)}
        ListHeaderComponent={
          <>
            <View style={styles.card}>
              <Icon {...statusIcon(s)} size={54} />
              <View style={styles.titleRow}>
                <Text style={styles.title}>{title}</Text>
                {busy && s.phase !== "uploading" && <ActivityIndicator color={colors.secondary} />}
              </View>
              {s.phase === "uploading" && (
                <>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${Math.min(progress, 1) * 100}%` }]} />
                  </View>
                  <Text style={styles.file} numberOfLines={1}>
                    {s.current ? `${s.current} · ${Math.round(s.sent * 100)}%` : "Getting the next photo…"}
                  </Text>
                </>
              )}
              <Text style={styles.detail}>{detail}</Text>
              {s.limited && (
                <Text style={styles.detail}>
                  Harbor can only see the photos you selected. Allow all photos in Settings to upload everything.
                </Text>
              )}
              {s.skipped > 0 && (
                <Text style={styles.detail}>
                  {s.skipped} left out: Snapchat chat media, or a file type Harbor can't show.
                </Text>
              )}
              {(s.phase === "noPermission" || s.limited) && (
                <PrimaryButton style={styles.button} onPress={() => void Linking.openSettings()}>
                  Open Settings
                </PrimaryButton>
              )}
              {s.phase === "waiting" && needsPairing ? (
                <PrimaryButton style={styles.button} onPress={() => router.push("/pairing")}>
                  Pair Again
                </PrimaryButton>
              ) : (s.phase === "waiting" || s.phase === "done") && (
                <PrimaryButton style={styles.button} onPress={() => void startUploads()}>
                  {s.phase === "waiting" ? "Try Now" : "Check for New Photos"}
                </PrimaryButton>
              )}
            </View>
            {s.failed.length > 0 && <Text style={styles.section}>NOT UPLOADED</Text>}
          </>
        }
        renderItem={({ item }) => (
          <View style={styles.failure}>
            <Text style={styles.failureName} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.failureReason}>{item.reason}</Text>
          </View>
        )}
        ListFooterComponent={
          <>
            {!busy && s.phase !== "noPermission" && (
              <Pressable style={({ pressed }) => [styles.link, pressed && styles.pressed]} onPress={confirmRecheck} accessibilityRole="button">
                <Text style={styles.linkText}>Compare Everything Again</Text>
              </Pressable>
            )}
            <Pressable style={({ pressed }) => [styles.link, pressed && styles.pressed]} onPress={() => router.push("/pairing")} accessibilityRole="button">
              <Text style={styles.linkText}>Pair with Harbor Again</Text>
            </Pressable>
          </>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  card: { backgroundColor: colors.surface, borderRadius: 22, padding: 24, gap: 12, alignItems: "center" },
  titleRow: { flexDirection: "row", gap: 10, alignItems: "center", marginTop: 4 },
  title: { color: colors.text, fontSize: 21, fontWeight: "700", textAlign: "center", flexShrink: 1, fontVariant: ["tabular-nums"] },
  detail: { color: colors.secondary, fontSize: 15, lineHeight: 21, textAlign: "center" },
  file: { color: colors.secondary, fontSize: 13, fontVariant: ["tabular-nums"] },
  track: { alignSelf: "stretch", height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  button: { alignSelf: "stretch", marginTop: 8 },
  section: { color: colors.secondary, fontSize: 13, marginTop: 26, marginBottom: 6, marginLeft: 4 },
  failure: { backgroundColor: colors.surface, borderRadius: 14, padding: 14, marginTop: 8, gap: 3 },
  failureName: { color: colors.text, fontSize: 15, fontWeight: "600" },
  failureReason: { color: colors.secondary, fontSize: 14 },
  link: { padding: 16, alignItems: "center" },
  linkText: { color: colors.accent, fontSize: 16 },
  pressed: { opacity: 0.5 },
});
