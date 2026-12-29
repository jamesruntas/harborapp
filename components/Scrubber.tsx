import { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  scrollTo,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from "react-native-reanimated";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import Icon from "@/components/Icon";
import { colors } from "@/services/theme";

const HANDLE = 48;

type Props = {
  scroll: AnimatedRef<Animated.ScrollView>;
  scrollY: SharedValue<number>;
  max: number;
  top: number;
  bottom: number;
  titleAt: (y: number) => string;
};

// The handle at the right edge that appears while scrolling. Dragging it goes through
// years in one movement.
export default function Scrubber({ scroll, scrollY, max, top, bottom, titleAt }: Props) {
  const { height } = useWindowDimensions();
  const [title, setTitle] = useState("");
  const dragging = useSharedValue(false);
  const visible = useSharedValue(0);
  const start = useSharedValue(0);
  const track = Math.max(1, height - top - bottom - HANDLE - 16);
  const enabled = max > height * 3;

  const latest = useRef(titleAt);
  latest.current = titleAt;
  const shown = useRef("");
  const showTitle = useCallback((y: number) => {
    const next = latest.current(y);
    if (next === shown.current) return;
    if (shown.current) void Haptics.selectionAsync();
    shown.current = next;
    setTitle(next);
  }, []);
  const hideTitle = useCallback(() => {
    shown.current = "";
    setTitle("");
  }, []);

  useAnimatedReaction(
    () => Math.round(scrollY.value),
    (now, before) => {
      // One small step is a tap or the grid settling, not scrolling.
      if (before === null || Math.abs(now - before) < 3 || dragging.value) return;
      visible.value = 1;
      visible.value = withDelay(1200, withTiming(0, { duration: 300 }));
    }
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .enabled(enabled)
        .onStart(() => {
          dragging.value = true;
          visible.value = 1;
          start.value = (Math.max(0, Math.min(scrollY.value, max)) / max) * track;
          runOnJS(showTitle)(scrollY.value);
        })
        .onUpdate((e) => {
          const at = Math.max(0, Math.min(track, start.value + e.translationY));
          const y = (at / track) * max;
          scrollTo(scroll, 0, y, false);
          runOnJS(showTitle)(y);
        })
        .onFinalize(() => {
          dragging.value = false;
          visible.value = withDelay(1200, withTiming(0, { duration: 300 }));
          runOnJS(hideTitle)();
        }),
    [enabled, max, track]
  );

  const style = useAnimatedStyle(() => ({
    opacity: visible.value,
    // Out of reach while hidden, so it does not catch taps on photos.
    transform: [
      { translateX: visible.value === 0 ? 80 : (1 - visible.value) * 20 },
      { translateY: (Math.max(0, Math.min(scrollY.value, max)) / Math.max(1, max)) * track },
    ],
  }));

  if (!enabled) return null;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.area, { top: top + 8 }, style]} hitSlop={{ left: 12 }} accessibilityElementsHidden>
        {title !== "" && (
          <View style={styles.bubble}>
            <BlurView intensity={80} tint="systemThickMaterialDark" style={StyleSheet.absoluteFill} />
            <Text style={styles.title}>{title}</Text>
          </View>
        )}
        <View style={styles.handle}>
          <BlurView intensity={70} tint="systemThickMaterialDark" style={StyleSheet.absoluteFill} />
          <Icon name="handle" size={17} color={colors.secondary} />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  area: { position: "absolute", right: 0, height: HANDLE, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 14 },
  handle: {
    width: 34,
    height: HANDLE,
    borderTopLeftRadius: 24,
    borderBottomLeftRadius: 24,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  bubble: { borderRadius: 18, overflow: "hidden", paddingHorizontal: 16, paddingVertical: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: "600" },
});
