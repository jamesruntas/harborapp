import { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
  Modal,
  SafeAreaView,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import {
  getMedia,
  getMonths,
  getAccess,
  thumbnailSource,
  previewSource,
  streamSource,
  Access,
  MediaItem,
  MonthBucket,
} from "@/services/HarborClient";
import VideoPlayer from "@/components/VideoPlayer";

const SCREEN_WIDTH = Dimensions.get("window").width;
const COLUMNS = 3;
const THUMB_SIZE = Math.floor(SCREEN_WIDTH / COLUMNS);

const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "m4v", "3gp", "avi", "mkv", "mpg", "mpeg", "mts", "wmv", "webm"]);

function isVideo(filename: string) {
  return VIDEO_EXTENSIONS.has(filename.split(".").pop()?.toLowerCase() ?? "");
}

export default function PhotosTab() {
  const [months, setMonths] = useState<MonthBucket[]>([]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedMonth, setSelectedMonth] = useState<{ year: number; month: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [viewer, setViewer] = useState<MediaItem | null>(null);
  const [access, setAccess] = useState<Access | null>(null);

  useEffect(() => {
    getMonths()
      .then(setMonths)
      .catch(() => {});
    loadMedia(0, null, true);
  }, []);

  async function loadMedia(
    offset: number,
    month: { year: number; month: number } | null,
    replace: boolean
  ) {
    try {
      replace ? setLoading(true) : setLoadingMore(true);
      const res = await getMedia(month?.year ?? 0, month?.month ?? 0, offset);
      setTotal(res.total);
      const next = replace ? res.items : [...items, ...res.items];
      setItems(next);
      setAccess(await getAccess());
      setError("");
    } catch (e: any) {
      setError(e.message ?? "Failed to load photos");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  const selectMonth = useCallback((b: MonthBucket | null) => {
    const m = b ? { year: b.year, month: b.month } : null;
    setSelectedMonth(m);
    setItems([]);
    loadMedia(0, m, true);
  }, []);

  async function openViewer(item: MediaItem) {
    // Check the address again: the phone may have left Wi-Fi since the grid loaded.
    try {
      setAccess(await getAccess());
      setViewer(item);
    } catch (e: any) {
      setError(e.message ?? "Server unreachable");
    }
  }

  function loadMore() {
    if (loadingMore || items.length >= total) return;
    loadMedia(items.length, selectedMonth, false);
  }

  const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  return (
    <SafeAreaView style={styles.container}>
      {/* Month sidebar */}
      <View style={styles.monthBar}>
        <FlashList
          data={[null, ...months]}
          horizontal
          keyExtractor={(item, i) => (item ? `${item.year}-${item.month}` : "all")}
          renderItem={({ item }) => {
            const active = item
              ? selectedMonth?.year === item.year && selectedMonth?.month === item.month
              : !selectedMonth;
            return (
              <TouchableOpacity
                style={[styles.monthChip, active && styles.monthChipActive]}
                onPress={() => selectMonth(item)}
              >
                <Text style={[styles.monthChipText, active && styles.monthChipTextActive]}>
                  {item ? `${MONTH_NAMES[item.month - 1]} ${item.year}` : "All"}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadMedia(0, selectedMonth, true)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlashList
          data={items}
          numColumns={COLUMNS}
          extraData={access}
          keyExtractor={(item) => String(item.id)}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color="#007AFF" style={{ margin: 16 }} /> : null
          }
          renderItem={({ item }) => (
            <TouchableOpacity onPress={() => openViewer(item)}>
              <View style={{ width: THUMB_SIZE, height: THUMB_SIZE }}>
                {access ? (
                  <Image
                    source={thumbnailSource(access, item.id)}
                    style={{ width: THUMB_SIZE, height: THUMB_SIZE }}
                  />
                ) : (
                  <View style={[styles.thumbPlaceholder, { width: THUMB_SIZE, height: THUMB_SIZE }]} />
                )}
                {isVideo(item.filename) && (
                  <View style={styles.playBadge}>
                    <Text style={styles.playIcon}>▶</Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Fullscreen viewer */}
      <Modal visible={!!viewer} animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.viewerContainer}>
          <TouchableOpacity style={styles.viewerClose} onPress={() => setViewer(null)}>
            <Text style={styles.viewerCloseText}>✕</Text>
          </TouchableOpacity>
          {viewer && access ? (
            isVideo(viewer.filename) ? (
              <VideoPlayer
                source={streamSource(access, viewer.id)}
                style={styles.viewerMedia}
              />
            ) : (
              <Image
                // GIFs only move in the original; previews are still JPEGs.
                source={
                  /\.gif$/i.test(viewer.filename)
                    ? streamSource(access, viewer.id)
                    : previewSource(access, viewer.id)
                }
                style={styles.viewerMedia}
                resizeMode="contain"
              />
            )
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  monthBar: { height: 48, paddingHorizontal: 8 },
  monthChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 6,
    borderRadius: 16,
    backgroundColor: "#1c1c1e",
  },
  monthChipActive: { backgroundColor: "#007AFF" },
  monthChipText: { color: "#888", fontSize: 13, fontWeight: "600" },
  monthChipTextActive: { color: "#fff" },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  errorText: { color: "#ff453a", marginBottom: 8 },
  retryText: { color: "#007AFF", fontSize: 15 },
  thumbPlaceholder: { backgroundColor: "#1c1c1e" },
  playBadge: {
    position: "absolute",
    bottom: 6,
    right: 6,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 10,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  playIcon: { color: "#fff", fontSize: 10 },
  viewerContainer: { flex: 1, backgroundColor: "#000", justifyContent: "center" },
  viewerClose: {
    position: "absolute",
    top: 60,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  viewerCloseText: { color: "#fff", fontSize: 24 },
  viewerMedia: { width: "100%", height: "100%" },
});
