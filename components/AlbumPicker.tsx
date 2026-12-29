import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "@/components/Icon";
import { albumPicker } from "@/services/albumPicker";
import { albums, newAlbum, refreshAlbums, updateAlbum } from "@/services/albums";
import { askName } from "@/services/askName";
import { thumbnailSource, type Album } from "@/services/HarborClient";
import { library } from "@/services/library";
import { colors } from "@/services/theme";
import { showToast } from "@/services/toast";

// A sheet with every album, to put photos in one of them or in a new one.
export default function AlbumPicker() {
  const open = albumPicker.use((p) => p);
  const { list, loaded, error } = albums.use((a) => a);
  const access = library.use((l) => l.access);
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) void refreshAlbums();
  }, [open]);

  const close = () => {
    if (!busy) albumPicker.set(null);
  };

  async function add(name: string, work: () => Promise<unknown>, ids: number[]) {
    setBusy(true);
    try {
      await work();
      const done = albumPicker.get()?.onAdded;
      albumPicker.set(null);
      done?.();
      showToast({ text: ids.length === 1 ? `Added to ${name}` : `${ids.length} items added to ${name}`, icon: "done" });
    } catch (e: any) {
      Alert.alert("Could not add to the album", e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function addToNew(ids: number[]) {
    const name = (await askName("New Album", "Create"))?.trim();
    if (name) await add(name, () => newAlbum(name, ids), ids);
  }

  // How many of the photos an album has already.
  function note(album: Album, ids: number[]) {
    const has = new Set(album.items);
    const already = ids.filter((id) => has.has(id)).length;
    if (already === ids.length) return "Already in this album";
    return `${album.items.length.toLocaleString("en-US")} ${album.items.length === 1 ? "item" : "items"}`;
  }

  if (!open) return null;
  const { ids } = open;
  return (
    <Modal transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.outside} onPress={close} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
        <View style={styles.head}>
          <Text style={styles.title} accessibilityRole="header">
            {ids.length === 1 ? "Add to Album" : `Add ${ids.length.toLocaleString("en-US")} Items to Album`}
          </Text>
          {busy ? (
            <ActivityIndicator color={colors.secondary} />
          ) : (
            <Pressable onPress={close} hitSlop={12} accessibilityRole="button">
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
          )}
        </View>
        <FlatList
          data={list}
          keyExtractor={(a) => String(a.id)}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <Pressable disabled={busy} style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => void addToNew(ids)} accessibilityRole="button">
              <View style={styles.cover}>
                <Icon name="add" size={24} color={colors.accent} />
              </View>
              <Text style={[styles.name, styles.new]}>New Album…</Text>
            </Pressable>
          }
          ListFooterComponent={
            error ? <Text style={styles.error}>{error}</Text> : !loaded ? <ActivityIndicator color={colors.secondary} style={styles.loading} /> : undefined
          }
          renderItem={({ item }) => {
            const text = note(item, ids);
            const all = text === "Already in this album";
            return (
              <Pressable
                disabled={busy || all}
                style={({ pressed }) => [styles.row, pressed && styles.pressed, all && styles.full]}
                onPress={() => void add(item.name, () => updateAlbum(item.id, { add: ids }), ids)}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${text}`}
              >
                <View style={styles.cover}>
                  {access && item.items.length > 0 ? (
                    <Image source={thumbnailSource(access, item.items[0])} contentFit="cover" recyclingKey={String(item.items[0])} style={StyleSheet.absoluteFill} />
                  ) : (
                    <Icon name="albums" size={22} color={colors.tertiary} />
                  )}
                </View>
                <View style={styles.texts}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.detail}>{text}</Text>
                </View>
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  outside: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { maxHeight: "70%", minHeight: "40%", backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, marginTop: -20 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 18, paddingBottom: 10 },
  title: { color: colors.text, fontSize: 19, fontWeight: "700", flexShrink: 1 },
  cancel: { color: colors.accent, fontSize: 17 },
  list: { paddingBottom: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18, paddingVertical: 7 },
  cover: { width: 56, height: 56, borderRadius: 9, overflow: "hidden", backgroundColor: colors.raised, alignItems: "center", justifyContent: "center" },
  texts: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 17, fontWeight: "600" },
  new: { color: colors.accent },
  detail: { color: colors.secondary, fontSize: 14 },
  error: { color: colors.secondary, fontSize: 14, padding: 18, textAlign: "center" },
  loading: { padding: 24 },
  pressed: { opacity: 0.55 },
  full: { opacity: 0.45 },
});
