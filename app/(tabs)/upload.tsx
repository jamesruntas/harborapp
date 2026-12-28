import { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  FlatList,
  ActivityIndicator,
  Alert,
  Image,
} from "react-native";
import * as MediaLibrary from "expo-media-library/legacy";
import { uploadFile } from "@/services/HarborClient";

type UploadItem = {
  asset: MediaLibrary.Asset;
  status: "pending" | "uploading" | "done" | "error";
  error?: string;
};

export default function UploadTab() {
  const [permission, requestPermission] = MediaLibrary.usePermissions();
  const [queue, setQueue] = useState<UploadItem[]>([]);
  const [running, setRunning] = useState(false);

  async function pickPhotos() {
    if (!permission?.granted) {
      const { granted } = await requestPermission();
      if (!granted) return;
    }
    const { assets } = await MediaLibrary.getAssetsAsync({
      mediaType: ["photo", "video"],
      first: 50,
      sortBy: MediaLibrary.SortBy.creationTime,
    });
    setQueue(assets.map((asset) => ({ asset, status: "pending" })));
  }

  async function startUpload() {
    if (running) return;
    setRunning(true);
    for (let i = 0; i < queue.length; i++) {
      if (queue[i].status === "done") continue;
      setQueue((prev) =>
        prev.map((item, idx) => (idx === i ? { ...item, status: "uploading" } : item))
      );
      try {
        const asset = queue[i].asset;
        const info = await MediaLibrary.getAssetInfoAsync(asset);
        const uri = info.localUri ?? asset.uri;
        const filename = asset.filename;
        const mimeType = asset.mediaType === "video" ? "video/mp4" : "image/jpeg";
        await uploadFile(uri, filename, mimeType);
        setQueue((prev) =>
          prev.map((item, idx) => (idx === i ? { ...item, status: "done" } : item))
        );
      } catch (e: any) {
        setQueue((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, status: "error", error: e.message } : item
          )
        );
      }
    }
    setRunning(false);
  }

  const pending = queue.filter((i) => i.status === "pending" || i.status === "error").length;
  const done = queue.filter((i) => i.status === "done").length;

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.screenTitle}>Upload</Text>

      {queue.length === 0 ? (
        <View style={styles.centered}>
          {!permission?.granted ? (
            <>
              <Text style={styles.hint}>Photo library access is needed to upload.</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
                <Text style={styles.primaryBtnText}>Allow Access</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.hint}>Select photos and videos to upload to Harbor.</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={pickPhotos}>
                <Text style={styles.primaryBtnText}>Select Photos</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      ) : (
        <>
          <View style={styles.summary}>
            <Text style={styles.summaryText}>
              {done}/{queue.length} uploaded
            </Text>
            <View style={styles.summaryActions}>
              <TouchableOpacity onPress={pickPhotos} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>Change</Text>
              </TouchableOpacity>
              {pending > 0 && (
                <TouchableOpacity
                  onPress={startUpload}
                  style={[styles.primaryBtn, running && styles.btnDisabled]}
                  disabled={running}
                >
                  {running ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Upload {pending}</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </View>

          <FlatList
            data={queue}
            keyExtractor={(item) => item.asset.id}
            renderItem={({ item }) => (
              <View style={styles.queueRow}>
                <Image source={{ uri: item.asset.uri }} style={styles.queueThumb} />
                <Text style={styles.queueFilename} numberOfLines={1}>
                  {item.asset.filename}
                </Text>
                <Text style={styles.queueStatus}>
                  {item.status === "done" && "✓"}
                  {item.status === "uploading" && "..."}
                  {item.status === "error" && "✗"}
                </Text>
              </View>
            )}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  screenTitle: { color: "#fff", fontSize: 22, fontWeight: "700", padding: 16, paddingBottom: 8 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  hint: { color: "#888", textAlign: "center", marginBottom: 20, fontSize: 15 },
  primaryBtn: {
    backgroundColor: "#007AFF",
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  btnDisabled: { opacity: 0.5 },
  secondaryBtn: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#1c1c1e",
    marginRight: 8,
  },
  secondaryBtnText: { color: "#fff", fontSize: 15 },
  summary: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  summaryText: { color: "#888", fontSize: 14 },
  summaryActions: { flexDirection: "row", alignItems: "center" },
  queueRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  queueThumb: { width: 44, height: 44, borderRadius: 6, marginRight: 12 },
  queueFilename: { flex: 1, color: "#fff", fontSize: 14 },
  queueStatus: { color: "#888", fontSize: 16, marginLeft: 8, width: 20, textAlign: "center" },
});
