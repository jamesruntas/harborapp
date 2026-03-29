import { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  Modal,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import {
  getMovies,
  movieThumbnailUrl,
  movieStreamUrl,
  MovieItem,
} from "@/services/HarborClient";
import Video from "react-native-video";

export default function MoviesTab() {
  const [items, setItems] = useState<MovieItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [thumbUrls, setThumbUrls] = useState<Record<number, string>>({});
  const [playing, setPlaying] = useState<{ item: MovieItem; url: string } | null>(null);

  useEffect(() => {
    loadMovies(0, true);
  }, []);

  async function loadMovies(offset: number, replace: boolean) {
    try {
      replace ? setLoading(true) : setLoadingMore(true);
      const res = await getMovies(offset);
      setTotal(res.total);
      const next = replace ? res.items : [...items, ...res.items];
      setItems(next);
      const urls: Record<number, string> = {};
      await Promise.all(
        res.items.map(async (item) => {
          urls[item.id] = await movieThumbnailUrl(item.id);
        })
      );
      setThumbUrls((prev) => ({ ...prev, ...urls }));
      setError("");
    } catch (e: any) {
      setError(e.message ?? "Failed to load movies");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  async function openMovie(item: MovieItem) {
    const url = await movieStreamUrl(item.id);
    setPlaying({ item, url });
  }

  function formatSize(bytes: number) {
    const gb = bytes / 1024 ** 3;
    return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  }

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.screenTitle}>Movies & TV</Text>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadMovies(0, true)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlashList
          data={items}
          estimatedItemSize={80}
          keyExtractor={(item) => String(item.id)}
          onEndReached={() => {
            if (!loadingMore && items.length < total) loadMovies(items.length, false);
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color="#007AFF" style={{ margin: 16 }} /> : null
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.row} onPress={() => openMovie(item)}>
              <View style={styles.thumb}>
                {thumbUrls[item.id] ? (
                  <Image source={{ uri: thumbUrls[item.id] }} style={styles.thumbImg} />
                ) : (
                  <View style={[styles.thumbImg, styles.thumbPlaceholder]} />
                )}
                <View style={styles.playOverlay}>
                  <Text style={styles.playIcon}>▶</Text>
                </View>
              </View>
              <View style={styles.info}>
                <Text style={styles.filename} numberOfLines={2}>
                  {item.filename.replace(/\.[^.]+$/, "")}
                </Text>
                <Text style={styles.meta}>{formatSize(item.size)}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      <Modal visible={!!playing} animationType="slide" onRequestClose={() => setPlaying(null)}>
        <View style={styles.player}>
          <TouchableOpacity style={styles.playerClose} onPress={() => setPlaying(null)}>
            <Text style={styles.playerCloseText}>✕  {playing?.item.filename.replace(/\.[^.]+$/, "")}</Text>
          </TouchableOpacity>
          {playing && (
            <Video
              source={{ uri: playing.url }}
              style={styles.video}
              controls
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  screenTitle: { color: "#fff", fontSize: 22, fontWeight: "700", padding: 16, paddingBottom: 8 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  errorText: { color: "#ff453a", marginBottom: 8 },
  retryText: { color: "#007AFF", fontSize: 15 },
  row: { flexDirection: "row", padding: 12, alignItems: "center" },
  thumb: { width: 120, height: 68, borderRadius: 8, overflow: "hidden", position: "relative" },
  thumbImg: { width: 120, height: 68 },
  thumbPlaceholder: { backgroundColor: "#1c1c1e" },
  playOverlay: {
    position: "absolute",
    inset: 0,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  playIcon: { color: "#fff", fontSize: 20 },
  info: { flex: 1, marginLeft: 12 },
  filename: { color: "#fff", fontSize: 15, fontWeight: "600" },
  meta: { color: "#888", fontSize: 13, marginTop: 4 },
  player: { flex: 1, backgroundColor: "#000" },
  playerClose: { paddingTop: 60, paddingHorizontal: 20, paddingBottom: 12 },
  playerCloseText: { color: "#fff", fontSize: 16 },
  video: { flex: 1 },
});
