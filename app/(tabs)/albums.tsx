import { useCallback, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassButton } from "@/components/Button";
import Icon, { type IconName } from "@/components/Icon";
import ScreenTitle from "@/components/ScreenTitle";
import { albums, newAlbum, refreshAlbums } from "@/services/albums";
import { askName } from "@/services/askName";
import { largeThumbnailSource } from "@/services/HarborClient";
import { library, refreshLibrary } from "@/services/library";
import { colors, TAB_BAR_HEIGHT } from "@/services/theme";

const GAP = 16;

export default function AlbumsTab() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { list, loaded, error } = albums.use((a) => a);
  const { items, favorites, pairings } = library.use((l) => l);
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(useCallback(() => void refreshAlbums(), [pairings]));

  async function refresh() {
    setRefreshing(true);
    await Promise.all([refreshAlbums(), refreshLibrary()]);
    setRefreshing(false);
  }
  const open = (key: string) => router.push({ pathname: "/album/[key]", params: { key } });

  async function create() {
    const name = (await askName("New Album", "Create"))?.trim();
    if (!name) return;
    try {
      open(String(await newAlbum(name, [])));
    } catch (e: any) {
      Alert.alert("Could not make the album", e?.message ?? String(e));
    }
  }

  const columns = Math.max(2, Math.floor(width / 200));
  const size = Math.floor((width - GAP * (columns + 1)) / columns);
  return (
    <View style={styles.container}>
      <ScreenTitle>Albums</ScreenTitle>
      <View style={[styles.new, { top: insets.top + 9 }]}>
        <GlassButton icon="add" accessibilityLabel="New Album" onPress={() => void create()} />
      </View>
      <ScrollView
        contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + TAB_BAR_HEIGHT + 16 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.secondary} />}
      >
        <View style={styles.grid}>
          <Tile
            name="Favorites"
            icon="favorite"
            count={favorites.size}
            cover={items.find((i) => favorites.has(i.id))?.id}
            size={size}
            onPress={() => open("favorites")}
          />
          {list.map((a) => (
            <Tile key={a.id} name={a.name} icon="albums" count={a.items.length} cover={a.items[0]} size={size} onPress={() => open(String(a.id))} />
          ))}
        </View>
        {error ? (
          <Text style={styles.note}>{error}</Text>
        ) : loaded && list.length === 0 ? (
          <Text style={styles.note}>Tap + to make an album. You can also select photos and add them to a new one.</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

type TileProps = { name: string; icon: IconName; count: number; cover?: number; size: number; onPress: () => void };

function Tile({ name, icon, count, cover, size, onPress }: TileProps) {
  const access = library.use((l) => l.access);
  const amount = count.toLocaleString("en-US");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${amount} ${count === 1 ? "item" : "items"}`}
      style={({ pressed }) => [{ width: size }, pressed && styles.pressed]}
    >
      <View style={[styles.cover, { width: size, height: size }]}>
        {access && cover !== undefined ? (
          <Image source={largeThumbnailSource(access, cover)} recyclingKey={String(cover)} contentFit="cover" transition={150} style={StyleSheet.absoluteFill} />
        ) : (
          <Icon name={icon} size={44} color={colors.tertiary} />
        )}
        {icon === "favorite" && cover !== undefined && <Icon name="favorite" size={20} style={styles.heart} />}
      </View>
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      <Text style={styles.count}>{amount}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  new: { position: "absolute", right: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP, rowGap: 20, paddingHorizontal: GAP },
  cover: { borderRadius: 12, overflow: "hidden", backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  heart: { position: "absolute", left: 10, bottom: 10 },
  name: { color: colors.text, fontSize: 16, fontWeight: "600", marginTop: 8 },
  count: { color: colors.secondary, fontSize: 14, marginTop: 1, fontVariant: ["tabular-nums"] },
  note: { color: colors.secondary, fontSize: 15, lineHeight: 21, textAlign: "center", paddingHorizontal: 40, paddingTop: 34 },
  pressed: { opacity: 0.6 },
});
