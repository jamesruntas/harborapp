import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { GridRows } from "@/components/GridRows";
import Scrubber from "@/components/Scrubber";
import type { Access } from "@/services/HarborClient";
import {
  buildLayout,
  groupTitle,
  hitTest,
  MAX_COLUMNS,
  maxScroll,
  MIN_COLUMNS,
  nearestIndex,
  rectOf,
  rowAt,
  type Grouping,
  type Layout,
  type Rect,
  type TimelineItem,
} from "@/services/gridLayout";
import { isSelecting, selectedIds, setSelection, toggle, toggleGroup } from "@/services/selection";
import { colors } from "@/services/theme";

export type GridHandle = {
  scrollToTop: () => void;
  // Brings a photo on screen if it is not, and says where it is then.
  reveal: (id: number) => Rect | null;
};

type Props = {
  items: TimelineItem[];
  access: Access | null;
  columns: number;
  onColumns: (columns: number) => void;
  top: number; // covered by the bar above
  bottom: number; // and below
  grouping?: Grouping; // the same at every zoom, instead of what fits it
  onOpen: (index: number, rect: Rect) => void;
  onTitle?: (title: string) => void;
  onRefresh: () => Promise<void>;
};

// Two copies of the grid that are on screen only during a pinch: the number of columns
// just below and just above the current zoom. One fades into the other as they scale.
type Zoom = {
  run: number; // which pinch this is
  low: number;
  anchor: number; // the photo under the fingers
  part: number; // how far down in that photo, 0 to 1
  x: number;
  y: number;
};

const SETTLE = { duration: 240, easing: Easing.out(Easing.cubic) };

export default forwardRef<GridHandle, Props>(function PhotoGrid(
  { items, access, columns, onColumns, top, bottom, grouping, onOpen, onTitle, onRefresh },
  ref
) {
  const { width, height } = useWindowDimensions();
  const layout = useMemo(() => buildLayout(items, columns, width, top, bottom, grouping), [items, columns, width, top, bottom, grouping]);
  // Gestures outlive a render, so they read the latest values from here.
  const latest = useRef({ items, layout, onOpen });
  latest.current = { items, layout, onOpen };

  const scroll = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useSharedValue(0);
  const scrolledAt = useSharedValue(0);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // ── Which rows to draw ────────────────────────────────────────────────────

  // Half screens from the top. Drawing changes only when this does.
  const [step, setStep] = useState(0);
  const half = height / 2;
  useAnimatedReaction(
    () => Math.round(scrollY.value / half),
    (now, before) => {
      if (now !== before) runOnJS(setStep)(now);
    },
    [half]
  );
  const from = rowAt(layout, (step - 1.4) * half);
  const to = rowAt(layout, (step + 3.4) * half);

  // ── Title of what is at the top ───────────────────────────────────────────

  const showTitle = useCallback(
    (y: number) => {
      if (!onTitle) return;
      const { items, layout } = latest.current;
      if (y < 30 || items.length === 0) return onTitle("");
      const item = items[layout.rows[rowAt(layout, y + top + 8)].start];
      // Between day titles, the month says more.
      onTitle(groupTitle(item.date, layout.grouping === "day" ? "month" : layout.grouping));
    },
    [onTitle, top]
  );
  useAnimatedReaction(
    () => Math.round(scrollY.value / 30),
    (now, before) => {
      if (now !== before) runOnJS(showTitle)(scrollY.value);
    },
    [showTitle]
  );
  useEffect(() => showTitle(scrollY.value), [layout, showTitle]);

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
    scrolledAt.value = Date.now();
  });

  const jumpTo = useCallback(
    (y: number) => {
      scroll.current?.scrollTo({ y, animated: false });
      scrollY.value = y;
      setStep(Math.round(y / half));
    },
    [half]
  );

  // Photos that arrive or disappear above must not move what is on screen.
  const shown = useRef(layout);
  const shownItems = useRef(items);
  useLayoutEffect(() => {
    const before = shown.current;
    const beforeItems = shownItems.current;
    shown.current = layout;
    shownItems.current = items;
    if (beforeItems === items || beforeItems.length === 0 || before.columns !== layout.columns) return;
    if (scrollY.value <= top) return; // at the top, new photos should show
    const index = nearestIndex(before, 0, scrollY.value + top);
    // The photo itself may be the one that is gone; then the next one that is left.
    const now = new Map(items.map((item, i) => [item.id, i]));
    for (let i = index; i < beforeItems.length; i++) {
      const at = now.get(beforeItems[i].id);
      if (at === undefined) continue;
      const y = scrollY.value + rectOf(layout, at).y - rectOf(before, i).y;
      jumpTo(Math.max(0, Math.min(y, maxScroll(layout, height))));
      return;
    }
  }, [items, layout]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToTop: () => scroll.current?.scrollTo({ y: 0, animated: true }),
      reveal(id) {
        const { items, layout } = latest.current;
        const index = items.findIndex((i) => i.id === id);
        if (index < 0) return null;
        const rect = rectOf(layout, index);
        let y = scrollY.value;
        if (rect.y < y + top || rect.y + rect.height > y + height - bottom) {
          y = Math.max(0, Math.min(rect.y - (height - rect.height) / 2, maxScroll(layout, height)));
          jumpTo(y);
        }
        return { ...rect, y: rect.y - y };
      },
    }),
    [height, top, bottom, jumpTo]
  );

  // ── Pinch to zoom ─────────────────────────────────────────────────────────

  const [zoom, setZoom] = useState<Zoom | null>(null);
  const zooming = useRef<Zoom | null>(null);
  const level = useSharedValue(columns); // columns, with fractions
  const startLevel = useSharedValue(columns);
  const focusY = useSharedValue(0);
  const shift = useSharedValue(0); // brings the grid within its limits at the end
  const zoomOpacity = useSharedValue(0);
  const zoomShown = useSharedValue(false);
  const focusFrom = useSharedValue(0);
  const [settledAt, setSettledAt] = useState<{ y: number } | null>(null);

  const changeZoom = useCallback((next: Zoom | null) => {
    zooming.current = next;
    zoomShown.value = next !== null;
    setZoom(next);
  }, []);

  const run = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const startZoom = useCallback((x: number, y: number) => {
    clearTimeout(hideTimer.current);
    setScrollEnabled(false);
    if (zooming.current) return; // the previous pinch was still settling: carry on from there
    const { layout } = latest.current;
    const at = scrollY.value + y;
    const anchor = nearestIndex(layout, x, at);
    if (anchor < 0) return setScrollEnabled(true);
    const rect = rectOf(layout, anchor);
    const part = Math.max(0, Math.min(1, (at - rect.y) / rect.height));
    changeZoom({ run: ++run.current, low: Math.min(layout.columns, MAX_COLUMNS - 1), anchor, part, x, y });
  }, []);

  const crossColumns = useCallback((low: number) => {
    if (zooming.current && zooming.current.low !== low) {
      void Haptics.selectionAsync();
      changeZoom({ ...zooming.current, low });
    }
  }, []);
  useAnimatedReaction(
    () => Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS - 1, Math.floor(level.value))),
    (now, before) => {
      if (before !== null && now !== before) runOnJS(crossColumns)(now);
    }
  );

  // The copies stay in front while the grid behind them is replaced.
  const finishZoom = useCallback(
    (target: number, y: number) => {
      onColumns(target);
      setSettledAt({ y });
    },
    [onColumns]
  );

  // The scroll position belongs to the new layout, so set it once that is in place.
  useLayoutEffect(() => {
    if (!settledAt) return;
    jumpTo(settledAt.y);
    setScrollEnabled(true);
    // A moment for the pictures behind to appear, so nothing flickers.
    hideTimer.current = setTimeout(() => {
      zoomOpacity.value = withTiming(0, { duration: 120 }, (done) => {
        if (done) runOnJS(changeZoom)(null);
      });
    }, 120);
    return () => clearTimeout(hideTimer.current);
  }, [settledAt]);

  const endZoom = useCallback(
    (now: number, y: number, velocity: number) => {
      const zoom = zooming.current;
      if (!zoom) return;
      // A quick flick goes one further than where the fingers stopped.
      const lean = Math.max(-0.45, Math.min(0.45, -velocity * 0.25));
      const target = Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, Math.round(now + lean)));
      const next = buildLayout(latest.current.items, target, width, top, bottom, grouping);
      const rect = rectOf(next, zoom.anchor);
      const wanted = rect.y + zoom.part * rect.height - y;
      const end = Math.max(0, Math.min(wanted, maxScroll(next, height)));
      shift.value = withTiming(wanted - end, SETTLE);
      level.value = withTiming(target, SETTLE, (done) => {
        if (done) runOnJS(finishZoom)(target, end);
      });
    },
    [width, height, top, bottom, grouping, finishZoom]
  );

  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .onStart((e) => {
          cancelAnimation(level);
          cancelAnimation(zoomOpacity);
          cancelAnimation(shift);
          if (zoomShown.value) {
            zoomOpacity.value = 1;
            focusFrom.value = focusY.value - e.focalY;
          } else {
            zoomOpacity.value = 0;
            level.value = columns;
            shift.value = 0;
            focusY.value = e.focalY;
            focusFrom.value = 0;
          }
          startLevel.value = level.value;
          runOnJS(startZoom)(e.focalX, e.focalY);
        })
        .onUpdate((e) => {
          let next = startLevel.value / e.scale;
          // Beyond the limits it gives a little.
          if (next < MIN_COLUMNS) next = MIN_COLUMNS - (MIN_COLUMNS - next) * 0.25;
          if (next > MAX_COLUMNS) next = MAX_COLUMNS + (1 - MAX_COLUMNS / next) * 1.5;
          level.value = next;
          // Lifting one finger moves the middle to the other one.
          if (e.numberOfPointers > 1) focusY.value = e.focalY + focusFrom.value;
        })
        .onEnd((e) => {
          runOnJS(endZoom)(level.value, focusY.value, e.velocity);
        }),
    [columns, startZoom, endZoom]
  );

  // ── Tap, and hold to select ───────────────────────────────────────────────

  const activate = useCallback((index: number) => {
    const { items, layout, onOpen } = latest.current;
    if (index < 0 || index >= items.length) return;
    if (isSelecting()) {
      void Haptics.selectionAsync();
      toggle(items[index].id);
    } else {
      const rect = rectOf(layout, index);
      onOpen(index, { ...rect, y: rect.y - scrollY.value });
    }
  }, []);
  const activateId = useCallback(
    (id: number) => activate(latest.current.items.findIndex((i) => i.id === id)),
    [activate]
  );

  const tapAt = useCallback((x: number, y: number) => {
    const { items, layout } = latest.current;
    const hit = hitTest(layout, x, y + scrollY.value);
    if (!hit) return;
    if ("index" in hit) activate(hit.index);
    else if (isSelecting()) {
      void Haptics.selectionAsync();
      toggleGroup(items.slice(hit.header.start, hit.header.end).map((i) => i.id));
    }
  }, []);

  const moving = useSharedValue(false);
  const tap = useMemo(
    () =>
      Gesture.Tap()
        .maxDuration(300)
        .maxDistance(10)
        .onBegin(() => {
          // A touch that stops the grid is not meant for the photo that ends up there.
          moving.value = Date.now() - scrolledAt.value < 80;
        })
        .onEnd((e, success) => {
          if (success && !moving.value) runOnJS(tapAt)(e.x, e.y);
        }),
    [tapAt]
  );

  const drag = useRef<{ first: number; adding: boolean; before: ReadonlySet<number>; x: number; y: number; scroll: number; last: number; timer: ReturnType<typeof setInterval> } | null>(null);

  const extendSelection = useCallback(() => {
    const d = drag.current;
    if (!d) return;
    const { items, layout } = latest.current;
    const index = nearestIndex(layout, d.x, d.y + d.scroll);
    if (index < 0 || index === d.last) return;
    if (d.last >= 0) void Haptics.selectionAsync();
    d.last = index;
    const next = new Set(d.before);
    for (let i = Math.min(d.first, index); i <= Math.max(d.first, index); i++) {
      if (d.adding) next.add(items[i].id);
      else next.delete(items[i].id);
    }
    setSelection(next);
  }, []);

  const startDrag = useCallback(
    (x: number, y: number) => {
      const { items, layout } = latest.current;
      const hit = hitTest(layout, x, y + scrollY.value);
      if (!hit || !("index" in hit)) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setScrollEnabled(false);
      const before = selectedIds();
      // Near the top or bottom edge the grid scrolls along.
      const timer = setInterval(() => {
        const d = drag.current;
        if (!d) return;
        const above = top + 50 - d.y;
        const below = d.y - (height - bottom - 50);
        const speed = above > 0 ? -Math.min(above, 80) / 4 : below > 0 ? Math.min(below, 80) / 4 : 0;
        if (speed === 0) return;
        // Counted here, because the grid reports its position too late for the next step.
        d.scroll = Math.max(0, Math.min(d.scroll + speed, maxScroll(latest.current.layout, height)));
        scroll.current?.scrollTo({ y: d.scroll, animated: false });
        extendSelection();
      }, 16);
      drag.current = { first: hit.index, adding: !before.has(items[hit.index].id), before, x, y, scroll: scrollY.value, last: -1, timer };
      extendSelection();
    },
    [top, bottom, height]
  );
  const moveDrag = useCallback((x: number, y: number) => {
    if (!drag.current) return;
    drag.current.x = x;
    drag.current.y = y;
    extendSelection();
  }, []);
  const endDrag = useCallback(() => {
    if (!drag.current) return;
    clearInterval(drag.current.timer);
    drag.current = null;
    setScrollEnabled(true);
  }, []);
  // Also when photos come or go: the positions that the drag counts with have then shifted.
  useEffect(() => endDrag, [items]);

  const hold = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(280)
        .maxPointers(1)
        .onStart((e) => runOnJS(startDrag)(e.x, e.y))
        .onUpdate((e) => runOnJS(moveDrag)(e.x, e.y))
        .onFinalize(() => runOnJS(endDrag)()),
    [startDrag]
  );

  const native = useMemo(() => Gesture.Native(), []);
  const gestures = useMemo(
    () => Gesture.Simultaneous(native, pinch, Gesture.Exclusive(hold, tap)),
    [native, pinch, hold, tap]
  );

  async function refresh() {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  }

  return (
    <View style={styles.container}>
      <GestureDetector gesture={gestures}>
        <Animated.ScrollView
          ref={scroll}
          onScroll={onScroll}
          scrollEventThrottle={16}
          scrollEnabled={scrollEnabled}
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.secondary} progressViewOffset={top} />
          }
        >
          <View style={{ height: layout.height }}>
            <GridRows items={items} layout={layout} from={from} to={to} access={access} onActivate={activateId} />
          </View>
        </Animated.ScrollView>
      </GestureDetector>

      {zoom && (
        <ZoomLayers
          key={zoom.run}
          zoom={zoom}
          items={items}
          access={access}
          width={width}
          height={height}
          top={top}
          bottom={bottom}
          grouping={grouping}
          level={level}
          focusY={focusY}
          shift={shift}
          opacity={zoomOpacity}
        />
      )}

      <Scrubber
        scroll={scroll}
        scrollY={scrollY}
        max={maxScroll(layout, height)}
        top={top}
        bottom={bottom}
        titleAt={(y) => {
          const row = layout.rows[rowAt(layout, y + top + 8)];
          return row ? groupTitle(items[row.start].date, layout.grouping === "day" ? "month" : layout.grouping) : "";
        }}
      />
    </View>
  );
});

type LayersProps = {
  zoom: Zoom;
  items: TimelineItem[];
  access: Access | null;
  width: number;
  height: number;
  top: number;
  bottom: number;
  grouping?: Grouping;
  level: SharedValue<number>;
  focusY: SharedValue<number>;
  shift: SharedValue<number>;
  opacity: SharedValue<number>;
};

function ZoomLayers({ opacity, ...props }: LayersProps) {
  // Take over from the real grid once these are drawn.
  useEffect(() => {
    const frame = requestAnimationFrame(() => (opacity.value = 1));
    return () => cancelAnimationFrame(frame);
  }, []);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const { low } = props.zoom;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.layers, style]} pointerEvents="none">
      <ZoomLayer key={low + 1} {...props} columns={low + 1} fades={false} />
      <ZoomLayer key={low} {...props} columns={low} fades />
    </Animated.View>
  );
}

function ZoomLayer({
  zoom,
  items,
  access,
  width,
  height,
  top,
  bottom,
  grouping,
  level,
  focusY,
  shift,
  columns,
  fades,
}: Omit<LayersProps, "opacity"> & { columns: number; fades: boolean }) {
  const { anchor, part, x, y } = zoom;
  const layout = useMemo(() => buildLayout(items, columns, width, top, bottom, grouping), [items, columns, width, top, bottom, grouping]);
  const rect = rectOf(layout, Math.min(anchor, items.length - 1));
  const point = rect.y + part * rect.height;
  // Enough rows for the smallest this copy gets, and for the fingers moving a little.
  const smallest = fades ? columns / (columns + 1) : 1;
  const start = point - y / smallest - height * 0.12;
  const end = point + (height - y) / smallest + height * 0.12;
  const from = rowAt(layout, start);
  const to = rowAt(layout, end);
  const offset = layout.rows[from].y;

  const style = useAnimatedStyle(() => {
    const scale = columns / level.value;
    return {
      opacity: fades ? 1 - Math.max(0, Math.min(1, level.value - columns)) : 1,
      transform: [
        { translateX: x * (1 - scale) },
        { translateY: focusY.value - (point - offset) * scale + shift.value },
        { scale },
      ],
    };
  });
  return (
    <Animated.View style={[styles.layer, { width }, style]}>
      <GridRows items={items} layout={layout} from={from} to={to} offset={offset} access={access} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  layers: { backgroundColor: colors.background, overflow: "hidden" },
  layer: { position: "absolute", top: 0, left: 0, height: 1, transformOrigin: "0 0" },
});
