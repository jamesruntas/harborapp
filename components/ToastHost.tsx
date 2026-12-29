import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "@/components/Icon";
import { colors, TOP_BAR_HEIGHT } from "@/services/theme";
import { toast } from "@/services/toast";

// Short messages and progress below the title, above everything else.
export default function ToastHost() {
  const current = toast.use((t) => t);
  const insets = useSafeAreaInsets();
  if (!current) return null;
  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      pointerEvents="box-none"
      style={[styles.position, { top: insets.top + TOP_BAR_HEIGHT + 4 }]}
    >
      <View style={styles.toast} accessibilityLiveRegion="polite">
        <BlurView intensity={80} tint="systemThickMaterialDark" style={StyleSheet.absoluteFill} />
        <View style={styles.row}>
          {current.icon && (
            <Icon name={current.icon} size={19} color={current.icon === "done" ? "#30D158" : "#FFD60A"} />
          )}
          <Text style={styles.text} numberOfLines={2}>
            {current.text}
          </Text>
          {current.onCancel && (
            <Pressable onPress={current.onCancel} hitSlop={12} accessibilityRole="button">
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
          )}
        </View>
        {current.progress !== undefined && (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.min(1, current.progress) * 100}%` }]} />
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  position: { position: "absolute", left: 0, right: 0, alignItems: "center", paddingHorizontal: 20 },
  toast: {
    borderRadius: 22,
    overflow: "hidden",
    minWidth: 180,
    maxWidth: 420,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.separator,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, paddingVertical: 12 },
  text: { color: colors.text, fontSize: 15, fontWeight: "600", flexShrink: 1, fontVariant: ["tabular-nums"] },
  cancel: { color: colors.accent, fontSize: 15, fontWeight: "600", marginLeft: 8 },
  track: { height: 3, backgroundColor: colors.separator },
  fill: { height: 3, backgroundColor: colors.accent },
});
