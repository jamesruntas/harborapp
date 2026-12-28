import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { recheckEverything, startUploads, useUploadState, type UploadState } from "@/services/uploader";

function summary(s: UploadState): { title: string; detail: string } {
  switch (s.phase) {
    case "idle":
    case "checking":
      return { title: "Looking for new photos…", detail: "Comparing your camera roll with Harbor." };
    case "uploading":
      return {
        title: `Uploading ${Math.min(s.done + s.failed.length + 1, s.total)} of ${s.total}`,
        detail: "Keep Harbor open until this is finished.",
      };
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

export default function UploadTab() {
  const s = useUploadState();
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
    <SafeAreaView style={styles.container}>
      <Text style={styles.screenTitle}>Upload</Text>

      <View style={styles.card}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{title}</Text>
          {busy && <ActivityIndicator color="#888" />}
        </View>
        {s.phase === "uploading" && (
          <>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.min(progress, 1) * 100}%` }]} />
            </View>
            <Text style={styles.detail} numberOfLines={1}>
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
          <TouchableOpacity style={styles.button} onPress={() => void Linking.openSettings()}>
            <Text style={styles.buttonText}>Open Settings</Text>
          </TouchableOpacity>
        )}
        {(s.phase === "waiting" || s.phase === "done") && (
          <TouchableOpacity style={styles.button} onPress={() => void startUploads()}>
            <Text style={styles.buttonText}>{s.phase === "waiting" ? "Try now" : "Check for new photos"}</Text>
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        style={styles.list}
        data={s.failed}
        keyExtractor={(_, i) => String(i)}
        renderItem={({ item }) => (
          <View style={styles.failure}>
            <Text style={styles.failureName} numberOfLines={1}>{item.name}</Text>
            <Text style={styles.detail}>{item.reason}</Text>
          </View>
        )}
      />

      {!busy && s.phase !== "noPermission" && (
        <TouchableOpacity style={styles.link} onPress={confirmRecheck}>
          <Text style={styles.linkText}>Compare everything again</Text>
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  screenTitle: { color: "#fff", fontSize: 22, fontWeight: "700", padding: 16, paddingBottom: 8 },
  card: { backgroundColor: "#1c1c1e", borderRadius: 14, marginHorizontal: 16, padding: 16, gap: 10 },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: "#fff", fontSize: 17, fontWeight: "600", flexShrink: 1 },
  detail: { color: "#999", fontSize: 14, lineHeight: 20 },
  track: { height: 6, borderRadius: 3, backgroundColor: "#3a3a3c", overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: "#007AFF" },
  button: { backgroundColor: "#007AFF", borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 4 },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  list: { flex: 1, marginTop: 8 },
  failure: { paddingHorizontal: 16, paddingVertical: 8 },
  failureName: { color: "#fff", fontSize: 14 },
  link: { padding: 16, alignItems: "center" },
  linkText: { color: "#007AFF", fontSize: 15 },
});
