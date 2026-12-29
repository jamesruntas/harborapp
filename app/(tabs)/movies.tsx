import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassButton } from "@/components/Button";
import Icon from "@/components/Icon";
import Message from "@/components/Message";
import ScreenTitle from "@/components/ScreenTitle";
import VideoPlayer from "@/components/VideoPlayer";
import {
  getMovies,
  getAccess,
  movieThumbnailSource,
  movieStreamSource,
  Access,
  MediaSource,
  MovieItem,
} from "@/services/HarborClient";
import { library } from "@/services/library";
import { colors, TAB_BAR_HEIGHT } from "@/services/theme";

const title = (item: MovieItem) => item.filename.replace(/\.[^.]+$/, "");

function formatSize(bytes: number) {
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`;
}

export default function MoviesTab() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<MovieItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [access, setAccess] = useState<Access | null>(null);
  const [playing, setPlaying] = useState<{ item: MovieItem; source: MediaSource } | null>(null);
  const card = (width - 16 * 3) / 2;

  // Again after pairing, as Harbor refused everything before it.
  const pairings = library.use((l) => l.pairings);
  useEffect(() => {
    void loadMovies(0, true);
  }, [pairings]);

  async function loadMovies(offset: number, replace: boolean) {
    try {
      if (!replace) setLoadingMore(true);
      const res = await getMovies(offset);
      setTotal(res.total);
      setItems((before) => (replace ? res.items : [...before, ...res.items]) ?? []);
      setAccess(await getAccess());
      setError("");
    } catch (e: any) {
      setError(e.message ?? "Failed to load movies");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  async function refresh() {
    setRefreshing(true);
    await loadMovies(0, true);
    setRefreshing(false);
  }

  async function openMovie(item: MovieItem) {
    try {
      setPlaying({ item, source: movieStreamSource(await getAccess(), item.id) });
    } catch (e: any) {
      setError(e.message ?? "Server unreachable");
    }
  }

  return (
    <View style={styles.container}>
      <ScreenTitle>Movies</ScreenTitle>
      {loading ? (
        <ActivityIndicator size="large" color={colors.secondary} style={styles.container} />
      ) : error ? (
        <Message icon="offline" title="Can't Load Movies" detail={error} action="Try Again" onAction={() => void loadMovies(0, true)} />
      ) : items.length === 0 ? (
        <Message icon="movies" title="No Movies Yet" detail="Choose a movies folder in Settings in Harbor on your PC." action="Check Again" onAction={() => void loadMovies(0, true)} />
      ) : (
        <FlashList
          key={pairings}
          data={items}
          numColumns={2}
          extraData={access}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: insets.bottom + TAB_BAR_HEIGHT + 16 }}
          refreshing={refreshing}
          onRefresh={refresh}
          onEndReached={() => {
            if (!loadingMore && items.length < total) void loadMovies(items.length, false);
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.secondary} style={styles.more} /> : null}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => void openMovie(item)}
              accessibilityRole="button"
              accessibilityLabel={title(item)}
              style={({ pressed }) => [styles.card, { width: card }, pressed && styles.pressed]}
            >
              <View style={[styles.poster, { height: (card * 9) / 16 }]}>
                {access && (
                  <Image source={movieThumbnailSource(access, item.id)} recyclingKey={String(item.id)} contentFit="cover" transition={150} style={StyleSheet.absoluteFill} />
                )}
                <View style={styles.play}>
                  <Icon name="play" size={16} />
                </View>
              </View>
              <Text style={styles.name} numberOfLines={2}>
                {title(item)}
              </Text>
              <Text style={styles.size}>{formatSize(item.size)}</Text>
            </Pressable>
          )}
        />
      )}

      <Modal visible={!!playing} animationType="slide" onRequestClose={() => setPlaying(null)}>
        <View style={styles.player}>
          <View style={[styles.playerBar, { paddingTop: insets.top + 6 }]}>
            <GlassButton icon="close" accessibilityLabel="Close" onPress={() => setPlaying(null)} />
            <Text style={styles.playerTitle} numberOfLines={1}>
              {playing ? title(playing.item) : ""}
            </Text>
            <View style={styles.balance} />
          </View>
          {playing && <VideoPlayer source={playing.source} style={styles.container} />}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  card: { marginHorizontal: 8, marginBottom: 20 },
  pressed: { opacity: 0.6 },
  poster: { borderRadius: 12, overflow: "hidden", backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  play: { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  name: { color: colors.text, fontSize: 15, fontWeight: "600", marginTop: 8 },
  size: { color: colors.secondary, fontSize: 13, marginTop: 2 },
  more: { margin: 16 },
  player: { flex: 1, backgroundColor: "#000" },
  playerBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 10, gap: 12 },
  playerTitle: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "600", textAlign: "center" },
  balance: { width: 36 },
});
