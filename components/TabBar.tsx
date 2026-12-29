import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Tabs } from "expo-router";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BarButton } from "@/components/Button";
import Icon, { type IconName } from "@/components/Icon";
import { confirmDelete, save } from "@/services/actions";
import { selectedIds, stopSelecting, useSelecting, useSelectionCount } from "@/services/selection";
import { colors, TAB_BAR_HEIGHT } from "@/services/theme";

type Props = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, IconName> = { index: "photos", movies: "movies", upload: "upload" };

// The tabs, or what to do with the selected photos.
export default function TabBar({ state, descriptors, emitter, navigateToTab }: Props) {
  const insets = useSafeAreaInsets();
  const selecting = useSelecting();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom, height: TAB_BAR_HEIGHT + insets.bottom }]}>
      <BlurView intensity={90} tint="systemChromeMaterialDark" style={StyleSheet.absoluteFill} />
      {selecting ? (
        <SelectionActions />
      ) : (
        state.routes.map((route, i) => {
          const { title, tabBarBadge } = descriptors[route.key].options;
          const focused = state.index === i;
          const color = focused ? colors.accent : colors.secondary;
          return (
            <Pressable
              key={route.key}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={title}
              onPress={() => {
                const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) {
                  void Haptics.selectionAsync();
                  navigateToTab(route.key);
                }
              }}
            >
              <View>
                <Icon name={ICONS[route.name] ?? "photos"} size={24} color={color} weight={focused ? "semibold" : "regular"} />
                {tabBarBadge !== undefined && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{Number(tabBarBadge) > 999 ? "999+" : tabBarBadge}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.label, { color }]}>{title}</Text>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

function SelectionActions() {
  const count = useSelectionCount();

  async function saveSelected() {
    const ids = [...selectedIds()];
    stopSelecting();
    await save(ids);
  }
  async function deleteSelected() {
    if ((await confirmDelete([...selectedIds()])).length > 0) stopSelecting();
  }

  return (
    <View style={styles.actions}>
      <BarButton icon="save" label="Save to iPhone" color={colors.accent} disabled={count === 0} onPress={() => void saveSelected()} />
      <Text style={styles.count}>
        {count === 0 ? "Select Items" : `${count.toLocaleString("en-US")} ${count === 1 ? "Item" : "Items"} Selected`}
      </Text>
      <BarButton icon="trash" label="Delete" color={colors.accent} disabled={count === 0} onPress={() => void deleteSelected()} />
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
    overflow: "hidden",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
  },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2, paddingTop: 5 },
  label: { fontSize: 10, fontWeight: "600" },
  badge: {
    position: "absolute",
    left: 15,
    top: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.danger,
  },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] },
  actions: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10 },
  count: { color: colors.text, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
