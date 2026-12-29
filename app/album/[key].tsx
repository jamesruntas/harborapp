import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassButton } from "@/components/Button";
import Message from "@/components/Message";
import PhotoGrid, { type GridHandle } from "@/components/PhotoGrid";
import SelectionBar from "@/components/SelectionBar";
import { albums, refreshAlbums, removeAlbum, updateAlbum } from "@/services/albums";
import { askName } from "@/services/askName";
import type { Rect } from "@/services/gridLayout";
import { library, refreshLibrary } from "@/services/library";
import { startSelecting, stopSelecting, useSelecting, useSelectionCount } from "@/services/selection";
import { colors, TAB_BAR_HEIGHT, TOP_BAR_HEIGHT } from "@/services/theme";
import { viewer } from "@/services/viewer";

// The photos of one album, or the favorites.
export default function AlbumScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isFavorites = key === "favorites";
  const album = albums.use((a) => a.list.find((x) => String(x.id) === key));
  const loaded = albums.use((a) => a.loaded);
  const { items: all, access, favorites, loaded: libraryLoaded } = library.use((l) => l);
  const selecting = useSelecting();
  const selected = useSelectionCount();
  const [columns, setColumns] = useState(3);
  const grid = useRef<GridHandle>(null);

  useEffect(() => {
    if (!isFavorites) void refreshAlbums();
    return stopSelecting;
  }, [isFavorites]);

  const items = useMemo(() => {
    const wanted = isFavorites ? favorites : new Set(album?.items);
    return all.filter((i) => wanted.has(i.id));
  }, [all, favorites, album, isFavorites]);
  const latest = useRef(items);
  latest.current = items;
  const open = useCallback((index: number, rect: Rect) => {
    viewer.set({ items: latest.current, index, rect, reveal: (id) => grid.current?.reveal(id) ?? null });
  }, []);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/albums"));

  const problem = (what: string) => (e: any) => Alert.alert(what, e?.message ?? String(e));
  async function rename() {
    if (!album) return;
    const name = (await askName("Rename Album", "Rename", album.name))?.trim();
    if (name && name !== album.name) await updateAlbum(album.id, { name }).catch(problem("Could not rename the album"));
  }
  function remove() {
    if (!album) return;
    Alert.alert(`Delete “${album.name}”?`, "Only the album is deleted. Its photos stay in Harbor.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete Album", style: "destructive", onPress: () => void removeAlbum(album.id).then(back, problem("Could not delete the album")) },
    ]);
  }
  const more = () =>
    Alert.alert(album?.name ?? "", undefined, [
      { text: "Rename Album", onPress: () => void rename() },
      { text: "Delete Album", style: "destructive", onPress: remove },
      { text: "Cancel", style: "cancel" },
    ]);

  const refresh = useCallback(async () => {
    await Promise.all([refreshLibrary(), refreshAlbums()]);
  }, []);

  const top = insets.top + TOP_BAR_HEIGHT;
  const name = isFavorites ? "Favorites" : (album?.name ?? "Album");
  const count = `${items.length.toLocaleString("en-US")} ${items.length === 1 ? "item" : "items"}`;
  const waiting = !libraryLoaded || (!isFavorites && !loaded);
  return (
    <View style={styles.container}>
      {waiting ? (
        <ActivityIndicator size="large" color={colors.secondary} style={styles.container} />
      ) : items.length > 0 ? (
        <PhotoGrid
          ref={grid}
          items={items}
          access={access}
          columns={columns}
          onColumns={setColumns}
          top={top}
          bottom={insets.bottom + TAB_BAR_HEIGHT}
          grouping="year"
          onOpen={open}
          onRefresh={refresh}
        />
      ) : isFavorites ? (
        <Message icon="notFavorite" title="No Favorites Yet" detail="Tap the heart on a photo or video to find it here." />
      ) : album ? (
        <Message icon="albums" title="This Album Is Empty" detail="Select photos in the Photos tab, then tap Add to Album." />
      ) : (
        <Message icon="albums" title="This Album Is Gone" detail="It was deleted. Its photos are still in Harbor." />
      )}
      <LinearGradient
        colors={["rgba(0,0,0,0.85)", "rgba(0,0,0,0.55)", "transparent"]}
        locations={[0, 0.65, 1]}
        pointerEvents="box-none"
        style={[styles.bar, { paddingTop: insets.top, height: top + 22 }]}
      >
        {!selecting && <GlassButton icon="back" accessibilityLabel="Back" onPress={back} />}
        <View style={styles.titles} pointerEvents="none">
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {selecting ? (selected === 0 ? "Select Items" : `${selected.toLocaleString("en-US")} Selected`) : name}
          </Text>
          {!waiting && !selecting && items.length > 0 && <Text style={styles.subtitle}>{count}</Text>}
        </View>
        {items.length > 0 && <GlassButton label={selecting ? "Cancel" : "Select"} onPress={selecting ? stopSelecting : startSelecting} />}
        {album && !selecting && <GlassButton icon="more" accessibilityLabel="Album Options" onPress={more} />}
      </LinearGradient>
      {selecting && <SelectionBar album={album} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  bar: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "flex-start", gap: 10, paddingHorizontal: 16 },
  titles: { flex: 1 },
  title: { color: colors.text, fontSize: 21, fontWeight: "700" },
  subtitle: { color: colors.secondary, fontSize: 13, fontVariant: ["tabular-nums"] },
});
