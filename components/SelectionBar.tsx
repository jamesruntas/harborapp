import { StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BarButton } from "@/components/Button";
import { addToAlbum, confirmDelete, removeFromAlbum, save, setFavorites } from "@/services/actions";
import { selectedIds, stopSelecting, useAllFavorites, useSelectionCount } from "@/services/selection";
import { colors, TAB_BAR_HEIGHT } from "@/services/theme";

// What to do with the selected photos. In an album they can also be taken out of it.
export default function SelectionBar({ album }: { album?: { id: number; name: string } }) {
  const insets = useSafeAreaInsets();
  const none = useSelectionCount() === 0;
  const allFavorites = useAllFavorites();

  async function saveSelected() {
    const ids = [...selectedIds()];
    stopSelecting();
    await save(ids);
  }
  async function favoriteSelected() {
    const ids = [...selectedIds()];
    stopSelecting();
    await setFavorites(ids, !allFavorites);
  }
  async function deleteSelected() {
    if ((await confirmDelete([...selectedIds()])).length > 0) stopSelecting();
  }
  async function takeOut() {
    const ids = [...selectedIds()];
    stopSelecting();
    if (album) await removeFromAlbum(album, ids);
  }

  const button = { color: colors.accent, disabled: none };
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom, height: TAB_BAR_HEIGHT + insets.bottom }]}>
      <BlurView intensity={90} tint="systemChromeMaterialDark" style={StyleSheet.absoluteFill} />
      <BarButton {...button} icon="save" label="Save to iPhone" onPress={() => void saveSelected()} />
      <BarButton
        {...button}
        icon={allFavorites ? "favorite" : "notFavorite"}
        label={allFavorites ? "Remove from Favorites" : "Add to Favorites"}
        onPress={() => void favoriteSelected()}
      />
      <BarButton {...button} icon="addToAlbum" label="Add to Album" onPress={() => addToAlbum([...selectedIds()], stopSelecting)} />
      {album && <BarButton {...button} icon="takeOut" label="Remove from Album" onPress={() => void takeOut()} />}
      <BarButton {...button} icon="trash" label="Delete" onPress={() => void deleteSelected()} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    overflow: "hidden",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
  },
});
