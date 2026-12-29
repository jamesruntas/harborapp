import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Cover from "@/components/Cover";
import Message from "@/components/Message";
import ScreenTitle from "@/components/ScreenTitle";
import type { Title } from "@/services/HarborClient";
import { library } from "@/services/library";
import { colors, TAB_BAR_HEIGHT } from "@/services/theme";
import { loadTitles, summary, titles } from "@/services/titles";

const GAP = 16;

export default function MoviesTab() {
  const insets = useSafeAreaInsets();
  const state = titles.use((t) => t);
  const [refreshing, setRefreshing] = useState(false);

  // Again after pairing, as Harbor refused everything before it.
  const pairings = library.use((l) => l.pairings);
  useFocusEffect(useCallback(() => void loadTitles(), [pairings]));

  async function refresh() {
    setRefreshing(true);
    await loadTitles(true);
    setRefreshing(false);
  }

  const shows = state.titles.filter((t) => t.kind === "show");
  const movies = state.titles.filter((t) => t.kind === "movie");
  return (
    <View style={styles.container}>
      <ScreenTitle>Movies & TV</ScreenTitle>
      {!state.loaded && !state.error ? (
        <ActivityIndicator size="large" color={colors.secondary} style={styles.container} />
      ) : state.titles.length === 0 && state.error ? (
        <Message icon="offline" title="Can't Load Movies & TV" detail={state.error} action="Try Again" onAction={() => void loadTitles()} />
      ) : state.titles.length === 0 ? (
        <Message
          icon="movies"
          title="No Movies or Shows Yet"
          detail={
            state.folderSet
              ? "Put them in the Movies & TV folder on your PC."
              : "Choose a Movies & TV folder in Settings in Harbor on your PC."
          }
          action="Check Again"
          onAction={() => void loadTitles(true)}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_HEIGHT + 16 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.secondary} />}
        >
          <Shelf name="TV Shows" list={shows} />
          <Shelf name="Movies" list={movies} />
        </ScrollView>
      )}
    </View>
  );
}

function Shelf({ name, list }: { name: string; list: Title[] }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const access = library.use((l) => l.access);
  if (list.length === 0) return null;
  // Two or more next to each other, as wide as fits.
  const columns = Math.max(2, Math.floor(width / 200));
  const card = Math.floor((width - GAP * (columns + 1)) / columns);
  return (
    <View>
      <Text accessibilityRole="header" style={styles.shelf}>
        {name}
      </Text>
      <View style={styles.grid}>
        {list.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => router.push({ pathname: "/title/[key]", params: { key: t.key } })}
            accessibilityRole="button"
            accessibilityLabel={`${t.title}, ${summary(t)}`}
            style={({ pressed }) => [{ width: card }, pressed && styles.pressed]}
          >
            <Cover title={t} access={access} width={card} />
            <Text style={styles.name} numberOfLines={1}>
              {t.title}
            </Text>
            <Text style={styles.detail} numberOfLines={1}>
              {summary(t)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  shelf: { color: colors.text, fontSize: 21, fontWeight: "700", paddingHorizontal: GAP, paddingTop: 6, paddingBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP, rowGap: 22, paddingHorizontal: GAP, paddingBottom: 26 },
  name: { color: colors.text, fontSize: 15, fontWeight: "600", marginTop: 9 },
  detail: { color: colors.secondary, fontSize: 13, marginTop: 2 },
  pressed: { opacity: 0.6 },
});
