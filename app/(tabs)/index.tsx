import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useNavigation, useRouter } from "expo-router";
import * as FileSystem from "expo-file-system/legacy";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassButton } from "@/components/Button";
import Icon from "@/components/Icon";
import Message from "@/components/Message";
import PhotoGrid, { type GridHandle } from "@/components/PhotoGrid";
import { MAX_COLUMNS, MIN_COLUMNS, type Rect } from "@/services/gridLayout";
import { library, refreshLibrary } from "@/services/library";
import { startSelecting, stopSelecting, useSelecting, useSelectionCount } from "@/services/selection";
import { colors, TAB_BAR_HEIGHT, TOP_BAR_HEIGHT } from "@/services/theme";
import { viewer } from "@/services/viewer";

const COLUMNS_PATH = `${FileSystem.documentDirectory}harbor-columns.txt`;

export default function PhotosTab() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const router = useRouter();
  const { items, access, loaded, error, needsPairing, pairings } = library.use((l) => l);
  const selecting = useSelecting();
  const selected = useSelectionCount();
  const [title, setTitle] = useState("");
  const [columns, setColumns] = useState(3);
  const grid = useRef<GridHandle>(null);

  // The zoom level stays as it was left.
  useEffect(() => {
    FileSystem.readAsStringAsync(COLUMNS_PATH)
      .then((text) => {
        const saved = parseInt(text, 10);
        if (saved >= MIN_COLUMNS && saved <= MAX_COLUMNS) setColumns(saved);
      })
      .catch(() => {});
  }, []);
  const changeColumns = useCallback((next: number) => {
    setColumns(next);
    FileSystem.writeAsStringAsync(COLUMNS_PATH, String(next)).catch(() => {});
  }, []);

  // The tab's own button goes back to the newest photos.
  useEffect(
    () =>
      navigation.addListener("tabPress" as never, () => {
        if (navigation.isFocused()) grid.current?.scrollToTop();
      }),
    [navigation]
  );
  useEffect(() => stopSelecting, []);

  const open = useCallback((index: number, rect: Rect) => {
    viewer.set({ items: library.get().items, index, rect, reveal: (id) => grid.current?.reveal(id) ?? null });
  }, []);

  const top = insets.top + TOP_BAR_HEIGHT;
  const bottom = insets.bottom + TAB_BAR_HEIGHT;

  if (!loaded || (error && items.length === 0)) {
    return (
      <View style={styles.container}>
        {needsPairing ? (
          <Message
            icon="scan"
            title="Pair This iPhone Again"
            detail="Open Settings in Harbor on your PC, then scan the code shown there."
            action="Scan Code"
            onAction={() => router.push("/pairing")}
          />
        ) : error ? (
          <Message icon="offline" title="Can't Load Photos" detail={error} action="Try Again" onAction={() => void refreshLibrary()} />
        ) : (
          <ActivityIndicator size="large" color={colors.secondary} style={styles.container} />
        )}
      </View>
    );
  }
  if (items.length === 0) {
    return (
      <View style={styles.container}>
        <Message
          icon="photos"
          title="No Photos Yet"
          detail="Photos and videos from this iPhone appear here as they are uploaded."
          action="Check Again"
          onAction={() => void refreshLibrary()}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <PhotoGrid
        key={pairings}
        ref={grid}
        items={items}
        access={access}
        columns={columns}
        onColumns={changeColumns}
        top={top}
        bottom={bottom}
        onOpen={open}
        onTitle={setTitle}
        onRefresh={refreshLibrary}
      />
      <LinearGradient
        colors={["rgba(0,0,0,0.85)", "rgba(0,0,0,0.55)", "transparent"]}
        locations={[0, 0.65, 1]}
        pointerEvents="box-none"
        style={[styles.bar, { paddingTop: insets.top, height: top + 22 }]}
      >
        <View style={styles.titles} pointerEvents="none">
          <Text style={styles.title} numberOfLines={1}>
            {!selecting ? title || "Photos" : selected === 0 ? "Select Items" : `${selected.toLocaleString("en-US")} Selected`}
          </Text>
          {error && !needsPairing ? (
            <View style={styles.offline}>
              <Icon name="offline" size={12} color={colors.secondary} />
              <Text style={styles.subtitle} numberOfLines={1}>
                {error}
              </Text>
            </View>
          ) : null}
        </View>
        <GlassButton label={selecting ? "Cancel" : "Select"} onPress={selecting ? stopSelecting : startSelecting} />
      </LinearGradient>
      {needsPairing && !selecting && (
        <View style={[styles.pair, { bottom: bottom + 14 }]} pointerEvents="box-none">
          <GlassButton icon="scan" label="Pair This iPhone Again" onPress={() => router.push("/pairing")} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  bar: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 16 },
  pair: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  titles: { flex: 1, paddingTop: 1, paddingRight: 12 },
  title: { color: colors.text, fontSize: 27, fontWeight: "700", letterSpacing: 0.2 },
  offline: { flexDirection: "row", alignItems: "center", gap: 5 },
  subtitle: { color: colors.secondary, fontSize: 12, flexShrink: 1 },
});
