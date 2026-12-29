import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { VideoPlayer } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { BarButton, GlassButton } from "@/components/Button";
import VideoControls from "@/components/VideoControls";
import VideoPage from "@/components/VideoPage";
import { addToAlbum, confirmDelete, save, setFavorites } from "@/services/actions";
import { largeThumbnailSource, previewSource, streamSource, type Access } from "@/services/HarborClient";
import { fullDate, KIND_GIF, KIND_VIDEO, type Rect, type TimelineItem } from "@/services/gridLayout";
import { aspectRatios, library, refreshLibrary } from "@/services/library";
import { viewer, type OpenPhoto } from "@/services/viewer";

const GAP = 24; // between two photos while swiping
const MAX_ZOOM = 6;
const DOUBLE_TAP_ZOOM = 2.5;
const GROW = { duration: 280, easing: Easing.bezier(0.22, 0.9, 0.24, 1) };
const SLIDE = { damping: 34, stiffness: 320, mass: 0.9, overshootClamping: true };
const BACK = { damping: 28, stiffness: 280 };

export default function ViewerHost() {
  const open = viewer.use((v) => v);
  return open ? <Viewer key={open.items[open.index].id} open={open} /> : null;
}

// Where a photo is when it fills the screen.
function fit(id: number, width: number, height: number): Rect {
  const ratio = aspectRatios.get(id) ?? width / height;
  const w = Math.min(width, height * ratio);
  const h = w / ratio;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

function Viewer({ open }: { open: OpenPhoto }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const access = library.use((l) => l.access);
  const favorites = library.use((l) => l.favorites);
  const [items, setItems] = useState(open.items);
  const [index, setIndex] = useState(open.index);
  const [chrome, setChrome] = useState(true);
  const [stage, setStage] = useState<"opening" | "open" | "closing">("opening");
  const [player, setPlayer] = useState<VideoPlayer | null>(null);
  const item = items[index];
  const page = width + GAP;

  // Positions count from the photo that was opened. From the start of a large library
  // they would be too big to stay exact.
  const base = useRef(open.index).current;
  const position = useSharedValue(0); // of the strip of pages
  const current = useSharedValue(open.index); // page the strip rests on
  const zoomed = useSharedValue(open.index); // page the zoom below applies to
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const dragX = useSharedValue(0); // while pulling down to close
  const dragY = useSharedValue(0);
  const backdrop = useSharedValue(0);
  const grown = useSharedValue(0); // 0 = thumbnail, 1 = full screen
  const count = useSharedValue(items.length);
  const ratio = useSharedValue(aspectRatios.get(item.id) ?? width / height);

  // Home Wi-Fi may be gone since the grid loaded, so look for Harbor again.
  useEffect(() => void refreshLibrary(), []);

  // ── Opening and closing ───────────────────────────────────────────────────

  const [thumb, setThumb] = useState(open.rect);
  const [full, setFull] = useState(() => fit(item.id, width, height));
  useEffect(() => {
    backdrop.value = withTiming(1, GROW);
    grown.value = withTiming(1, GROW, (done) => {
      if (done) runOnJS(setStage)("open");
    });
  }, []);

  const finish = useCallback(() => viewer.set(null), []);
  const close = useCallback(() => {
    const id = items[index].id;
    const target = open.reveal(id);
    const from = fit(id, width, height);
    // Continue from where the finger left it.
    const shrink = 1 - Math.min(Math.abs(dragY.value) / height, 0.5) * 0.6;
    const start = {
      x: width / 2 + (from.x - width / 2) * shrink + dragX.value,
      y: height / 2 + (from.y - height / 2) * shrink + dragY.value,
      width: from.width * shrink,
      height: from.height * shrink,
    };
    setFull(start);
    setThumb(target ?? { x: start.x, y: height, width: start.width, height: start.height });
    setStage("closing");
    player?.pause();
    grown.value = 1;
    backdrop.value = withTiming(0, { duration: 240 });
    grown.value = withTiming(0, GROW, () => runOnJS(finish)());
  }, [items, index, width, height, player]);

  const growing = useAnimatedStyle(() => {
    const g = grown.value;
    return {
      left: thumb.x + (full.x - thumb.x) * g,
      top: thumb.y + (full.y - thumb.y) * g,
      width: thumb.width + (full.width - thumb.width) * g,
      height: thumb.height + (full.height - thumb.height) * g,
    };
  }, [thumb, full]);
  const chromeStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.min(Math.abs(dragY.value) / 60, 1) }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const stripStyle = useAnimatedStyle(() => {
    const shrink = 1 - Math.min(Math.abs(dragY.value) / height, 0.5) * 0.6;
    return { transform: [{ translateX: dragX.value }, { translateY: dragY.value }, { scale: shrink }] };
  });

  // ── Going from photo to photo ─────────────────────────────────────────────

  const settle = useCallback((next: number) => {
    setIndex(next);
    setPlayer(null);
  }, []);
  useEffect(() => {
    if (item) ratio.value = aspectRatios.get(item.id) ?? width / height;
  }, [item, width, height]);

  async function remove() {
    const id = item.id;
    if ((await confirmDelete([id])).length === 0) return;
    const left = items.filter((i) => i.id !== id);
    if (left.length === 0) return finish();
    setItems(left);
    settle(Math.min(index, left.length - 1));
  }
  useLayoutEffect(() => {
    count.value = items.length;
    current.value = index;
    zoomed.value = index;
    position.value = (index - base) * page;
    scale.value = 1;
    x.value = 0;
    y.value = 0;
  }, [items, page]);

  // ── Gestures ──────────────────────────────────────────────────────────────

  const mode = useSharedValue<"undecided" | "swipe" | "move" | "close">("undecided");
  const pinching = useSharedValue(false);
  const from = useSharedValue({ x: 0, y: 0, position: 0 });
  const pinchFrom = useSharedValue({ scale: 1, x: 0, y: 0, focalX: 0, focalY: 0 });
  const toggleChrome = useCallback(() => setChrome((c) => !c), []);
  const gestures = useMemo(() => {
    // How far a zoomed photo can move before its edge reaches the screen's.
    const reachX = (s: number) => {
      "worklet";
      return Math.max(0, (Math.min(width, height * ratio.value) * s - width) / 2);
    };
    const reachY = (s: number) => {
      "worklet";
      return Math.max(0, (Math.min(height, width / ratio.value) * s - height) / 2);
    };
    const clamp = (v: number, limit: number) => {
      "worklet";
      return Math.max(-limit, Math.min(limit, v));
    };
    const pan = Gesture.Pan()
      .minDistance(8)
      .maxPointers(2)
      .averageTouches(true)
      .onStart(() => {
        cancelAnimation(x);
        cancelAnimation(y);
        from.value = { x: x.value, y: y.value, position: position.value };
        mode.value = scale.value > 1.01 && zoomed.value === current.value ? "move" : "undecided";
      })
      .onUpdate((e) => {
        const rest = (current.value - base) * page;
        if (mode.value === "undecided") {
          // The distance starts at zero here, so the direction shows only now.
          if (Math.abs(e.translationX) + Math.abs(e.translationY) < 3) return;
          mode.value = Math.abs(e.translationY) > Math.abs(e.translationX) * 1.2 ? "close" : "swipe";
          // When closing, the strip may finish its way to the photo.
          if (mode.value === "swipe") {
            cancelAnimation(position);
            from.value = { ...from.value, position: position.value };
          }
        }
        if (mode.value === "close") {
          if (scale.value > 1.01) return;
          dragX.value = e.translationX;
          dragY.value = e.translationY > 0 ? e.translationY : e.translationY * 0.2;
          backdrop.value = 1 - Math.min(Math.abs(dragY.value) / (height * 0.5), 1) * 0.9;
          return;
        }
        let across = e.translationX;
        if (mode.value === "move") {
          const limitX = reachX(scale.value);
          const limitY = reachY(scale.value);
          const wantX = from.value.x + e.translationX;
          x.value = clamp(wantX, limitX);
          y.value = clamp(from.value.y + e.translationY, limitY);
          // Past the edge of the photo, the next one comes in.
          across = e.numberOfPointers > 1 || pinching.value ? 0 : wantX - x.value;
        } else if (e.numberOfPointers > 1 || pinching.value) {
          across = 0;
        }
        let next = (mode.value === "swipe" ? from.value.position : rest) - across;
        const first = -base * page;
        const last = (count.value - 1 - base) * page;
        if (next < first) next = first + (next - first) * 0.35;
        if (next > last) next = last + (next - last) * 0.35;
        position.value = next;
      })
      .onEnd((e) => {
        if (mode.value === "undecided") return;
        if (mode.value === "close") {
          if (dragY.value > 110 || (dragY.value > 20 && e.velocityY > 700)) {
            runOnJS(close)();
          } else {
            dragX.value = withSpring(0, BACK);
            dragY.value = withSpring(0, BACK);
            backdrop.value = withTiming(1);
          }
          return;
        }
        const rest = (current.value - base) * page;
        const moved = position.value - rest;
        // A quick flick counts by itself: the strip may still be catching up with the last one.
        const flicked = mode.value === "swipe" ? -e.translationX : moved;
        let next = current.value;
        if (moved > width * 0.4 || (flicked > 12 && e.velocityX < -350)) next++;
        else if (moved < -width * 0.4 || (flicked < -12 && e.velocityX > 350)) next--;
        next = Math.max(0, Math.min(count.value - 1, next));
        position.value = withSpring((next - base) * page, { ...SLIDE, velocity: -e.velocityX });
        if (next !== current.value) {
          current.value = next;
          runOnJS(settle)(next);
        } else if (mode.value === "move" && Math.abs(moved) < 1) {
          const limitX = reachX(scale.value);
          const limitY = reachY(scale.value);
          x.value = withDecay({ velocity: e.velocityX, clamp: [-limitX, limitX] });
          y.value = withDecay({ velocity: e.velocityY, clamp: [-limitY, limitY] });
        }
      });

    // The photo that was left behind zoomed in goes back to normal.
    const claimZoom = () => {
      "worklet";
      if (zoomed.value === current.value) return;
      zoomed.value = current.value;
      scale.value = 1;
      x.value = 0;
      y.value = 0;
    };

    const pinch = Gesture.Pinch()
      .onStart((e) => {
        if (mode.value === "close" && dragY.value !== 0) return;
        claimZoom();
        cancelAnimation(scale);
        cancelAnimation(x);
        cancelAnimation(y);
        pinching.value = true;
        position.value = withSpring((current.value - base) * page, SLIDE);
        pinchFrom.value = { scale: scale.value, x: x.value, y: y.value, focalX: e.focalX - width / 2, focalY: e.focalY - height / 2 };
      })
      .onUpdate((e) => {
        if (!pinching.value) return;
        let s = pinchFrom.value.scale * e.scale;
        if (s < 1) s = 1 - (1 - s) * 0.5;
        if (s > MAX_ZOOM) s = MAX_ZOOM + (s - MAX_ZOOM) * 0.2;
        const by = s / pinchFrom.value.scale;
        scale.value = s;
        // The point between the fingers stays there.
        const fx = e.numberOfPointers > 1 ? e.focalX - width / 2 : pinchFrom.value.focalX;
        const fy = e.numberOfPointers > 1 ? e.focalY - height / 2 : pinchFrom.value.focalY;
        x.value = fx - (pinchFrom.value.focalX - pinchFrom.value.x) * by;
        y.value = fy - (pinchFrom.value.focalY - pinchFrom.value.y) * by;
      })
      .onEnd(() => {
        if (!pinching.value) return;
        const s = Math.max(1, Math.min(MAX_ZOOM, scale.value));
        scale.value = withTiming(s, { duration: 200 });
        x.value = withTiming(clamp(x.value, reachX(s)), { duration: 200 });
        y.value = withTiming(clamp(y.value, reachY(s)), { duration: 200 });
      })
      .onFinalize(() => {
        pinching.value = false;
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(220)
      .onEnd((e, success) => {
        if (!success) return;
        claimZoom();
        const s = scale.value > 1.01 ? 1 : DOUBLE_TAP_ZOOM;
        const spring = { duration: 260, easing: Easing.out(Easing.cubic) };
        scale.value = withTiming(s, spring);
        x.value = withTiming(s === 1 ? 0 : clamp((width / 2 - e.x) * (s - 1), reachX(s)), spring);
        y.value = withTiming(s === 1 ? 0 : clamp((height / 2 - e.y) * (s - 1), reachY(s)), spring);
      });
    const tap = Gesture.Tap()
      .maxDuration(250)
      .onEnd((_, success) => {
        if (success) runOnJS(toggleChrome)();
      });
    return Gesture.Race(Gesture.Simultaneous(pan, pinch), Gesture.Exclusive(doubleTap, tap));
  }, [width, height, page, close, settle, toggleChrome]);

  if (!item) return null;
  const { day, time } = fullDate(item.date);
  const visible = chrome && stage === "open";
  const pages = [];
  for (let i = Math.max(0, index - 1); i <= Math.min(items.length - 1, index + 1); i++) {
    pages.push(
      <Page
        key={items[i].id}
        item={items[i]}
        index={i}
        left={(i - base) * page}
        width={width}
        height={height}
        access={access}
        active={i === index && stage === "open"}
        onPlayer={setPlayer}
        onRatio={(r) => {
          aspectRatios.set(items[i].id, r);
          if (i === index) ratio.value = r;
        }}
        zoomed={zoomed}
        scale={scale}
        x={x}
        y={y}
        pulled={dragY}
        current={current}
      />
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} accessibilityViewIsModal>
      <StatusBar hidden={!visible} style="light" animated />
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />

      <GestureDetector gesture={gestures}>
        <Animated.View style={[StyleSheet.absoluteFill, stage === "closing" && styles.hidden, stripStyle]}>
          <Strip position={position}>{pages}</Strip>
        </Animated.View>
      </GestureDetector>

      {stage !== "open" && access && (
        <Animated.View style={[styles.growing, growing]} pointerEvents="none">
          <Image
            source={stage === "closing" && item.kind !== KIND_VIDEO ? previewSource(access, item.id) : largeThumbnailSource(access, item.id)}
            placeholder={largeThumbnailSource(access, item.id)}
            placeholderContentFit="cover"
            contentFit="cover"
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}

      {visible && (
        <Animated.View style={[StyleSheet.absoluteFill, chromeStyle]} pointerEvents="box-none">
          <LinearGradient colors={["rgba(0,0,0,0.65)", "transparent"]} style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
            <GlassButton icon="back" accessibilityLabel="Back" onPress={close} />
            <View style={styles.date} pointerEvents="none">
              <Text style={styles.day}>{day}</Text>
              {time !== "" && <Text style={styles.time}>{time}</Text>}
            </View>
            <View style={styles.balance} />
          </LinearGradient>
          <LinearGradient
            colors={["transparent", "rgba(0,0,0,0.75)"]}
            style={[styles.bottom, { paddingBottom: insets.bottom + 4 }]}
            pointerEvents="box-none"
          >
            {player && <VideoControls player={player} />}
            <View style={styles.toolbar}>
              <BarButton icon="save" label="Save to iPhone" onPress={() => void save([item.id])} />
              <BarButton
                icon={favorites.has(item.id) ? "favorite" : "notFavorite"}
                label={favorites.has(item.id) ? "Remove from Favorites" : "Add to Favorites"}
                onPress={() => void setFavorites([item.id], !favorites.has(item.id))}
              />
              <BarButton icon="addToAlbum" label="Add to Album" onPress={() => addToAlbum([item.id])} />
              <BarButton icon="trash" label="Delete" onPress={() => void remove()} />
            </View>
          </LinearGradient>
        </Animated.View>
      )}
    </View>
  );
}

function Strip({ position, children }: { position: SharedValue<number>; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -position.value }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

type PageProps = {
  item: TimelineItem;
  index: number;
  left: number;
  width: number;
  height: number;
  access: Access | null;
  active: boolean;
  onPlayer: (player: VideoPlayer | null) => void;
  onRatio: (ratio: number) => void;
  zoomed: SharedValue<number>;
  scale: SharedValue<number>;
  x: SharedValue<number>;
  y: SharedValue<number>;
  pulled: SharedValue<number>;
  current: SharedValue<number>;
};

function Page({ item, index, left, width, height, access, active, onPlayer, onRatio, zoomed, scale, x, y, pulled, current }: PageProps) {
  const style = useAnimatedStyle(() => {
    const own = zoomed.value === index;
    return {
      // Only the photo being pulled down shows, not the one next to it.
      opacity: pulled.value !== 0 && current.value !== index ? 0 : 1,
      transform: [
        { translateX: own ? x.value : 0 },
        { translateY: own ? y.value : 0 },
        { scale: own ? scale.value : 1 },
      ],
    };
  });
  const { day } = fullDate(item.date);
  // GIFs only move in the original; previews are JPEGs.
  const source = access && (item.kind === KIND_GIF ? streamSource(access, item.id) : previewSource(access, item.id));
  return (
    <Animated.View
      style={[{ position: "absolute", left, width, height }, style]}
      accessible={item.kind !== KIND_VIDEO}
      accessibilityRole="image"
      accessibilityLabel={`${item.kind === KIND_VIDEO ? "Video" : "Photo"}, ${day}`}
    >
      <Image
        source={source}
        placeholder={access && largeThumbnailSource(access, item.id)}
        placeholderContentFit="contain"
        contentFit="contain"
        priority={active ? "high" : "normal"}
        transition={120}
        style={StyleSheet.absoluteFill}
        onLoad={({ source: { width, height } }) => {
          if (width > 0 && height > 0) onRatio(width / height);
        }}
      />
      {item.kind === KIND_VIDEO && active && access && <VideoPage id={item.id} access={access} onPlayer={onPlayer} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  backdrop: { backgroundColor: "#000" },
  hidden: { opacity: 0 },
  growing: { position: "absolute", overflow: "hidden" },
  top: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 28 },
  date: { flex: 1, alignItems: "center" },
  day: { color: "#fff", fontSize: 16, fontWeight: "600" },
  time: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 1 },
  balance: { width: 36 },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, paddingTop: 36 },
  toolbar: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 14 },
});
