import { memo, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image, type ImageLoadEventData } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Icon from "@/components/Icon";
import PlayBadge from "@/components/PlayBadge";
import { largeThumbnailSource, thumbnailSource, type Access } from "@/services/HarborClient";
import { clock, fullDate, groupTitle, KIND_VIDEO, type Layout, type TimelineItem } from "@/services/gridLayout";
import { aspectRatios, library } from "@/services/library";
import { useAllSelected, useSelected, useSelecting } from "@/services/selection";
import { colors } from "@/services/theme";

// Above this many columns the 200px thumbnails are sharp enough.
const LARGE_UP_TO = 4;

// The PC may still have to make a large thumbnail, which takes a moment. So it is only
// asked for once a photo stays on screen; otherwise fast scrolling would hold up the
// small ones. Those that have been shown before come from the phone's cache.
const LARGE_DELAY_MS = 220;
const largeSeen = new Set<number>();

function useLarge(id: number, wanted: boolean): boolean {
  const [ready, setReady] = useState(0); // the photo whose wait is over
  useEffect(() => {
    if (!wanted || largeSeen.has(id)) return;
    const timer = setTimeout(() => setReady(id), LARGE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [id, wanted]);
  return wanted && (ready === id || largeSeen.has(id));
}

type CellProps = {
  id: number;
  kind: number;
  date: string;
  seconds: number;
  x: number;
  size: number;
  columns: number;
  access: Access | null;
  onActivate?: (id: number) => void;
};

const Cell = memo(function Cell({ id, kind, date, seconds, x, size, columns, access, onActivate }: CellProps) {
  const selecting = useSelecting();
  const selected = useSelected(id);
  const favorite = library.use((l) => l.favorites.has(id));
  const showLarge = useLarge(id, columns <= LARGE_UP_TO);
  const small = useMemo(() => access && thumbnailSource(access, id), [access, id]);
  const large = useMemo(() => access && largeThumbnailSource(access, id), [access, id]);

  return (
    <View
      style={[styles.cell, { left: x, width: size, height: size }]}
      accessible
      accessibilityRole="imagebutton"
      accessibilityLabel={`${kind === KIND_VIDEO ? "Video" : "Photo"}, ${fullDate(date).day}${seconds > 0 ? `, ${clock(seconds)}` : ""}${favorite ? ", favorite" : ""}`}
      accessibilityState={{ selected }}
      onAccessibilityTap={onActivate && (() => onActivate(id))}
    >
      <Image
        source={small}
        priority="high"
        contentFit="cover"
        recyclingKey={String(id)}
        cachePolicy="memory-disk"
        style={StyleSheet.absoluteFill}
        onLoad={({ source: { width, height } }: ImageLoadEventData) => {
          if (width > 0 && height > 0) aspectRatios.set(id, width / height);
        }}
      />
      {showLarge && (
        <Image
          source={large}
          priority="low"
          contentFit="cover"
          recyclingKey={String(id)}
          cachePolicy="memory-disk"
          style={StyleSheet.absoluteFill}
          onLoad={() => largeSeen.add(id)}
        />
      )}
      {(seconds > 0 || favorite) && (
        <LinearGradient colors={["transparent", "rgba(0,0,0,0.55)"]} style={[styles.shade, columns > 5 && styles.smallShade]}>
          {favorite && <Icon name="favorite" size={columns > 5 ? 9 : 13} />}
          {seconds > 0 && <Text style={[styles.length, columns > 5 && styles.smallLength]}>{clock(seconds)}</Text>}
        </LinearGradient>
      )}
      {kind === KIND_VIDEO && <PlayBadge size={Math.round(Math.max(18, Math.min(56, size * 0.34)))} />}
      {selected && <View style={styles.dim} />}
      {selecting && (columns <= 6 || selected) && (
        <View style={[styles.check, selected && styles.checked, columns > 5 && styles.smallCheck]}>
          {selected && <Icon name="check" size={columns > 5 ? 9 : 12} weight="bold" />}
        </View>
      )}
    </View>
  );
});

const Header = memo(function Header({
  items,
  start,
  end,
  layout,
  first,
}: {
  items: TimelineItem[];
  start: number;
  end: number;
  layout: Layout;
  first: boolean;
}) {
  const selecting = useSelecting();
  const ids = useMemo(() => (selecting ? items.slice(start, end).map((i) => i.id) : []), [selecting, items, start, end]);
  const all = useAllSelected(ids);
  const { grouping } = layout;
  return (
    <View style={styles.header} accessibilityRole="header">
      {!first && <View style={styles.line} />}
      <Text style={[styles.title, grouping === "month" && styles.monthTitle, grouping === "year" && styles.yearTitle]} numberOfLines={1}>
        {groupTitle(items[start].date, grouping)}
      </Text>
      {selecting ? (
        <Text style={styles.selectAll}>{all ? "Deselect" : "Select"}</Text>
      ) : (
        grouping !== "day" && <Text style={styles.count}>{(end - start).toLocaleString("en-US")}</Text>
      )}
    </View>
  );
});

type RowsProps = {
  items: TimelineItem[];
  layout: Layout;
  from: number; // rows
  to: number;
  offset?: number; // where the top of the container is in the layout
  access: Access | null;
  onActivate?: (id: number) => void;
};

// More rows than are ever on screen at once, so a view that scrolls out at one end is
// reused at the other instead of being created again.
const POOL = 160;

// Draws a range of rows at their place in the layout.
export const GridRows = memo(function GridRows({ items, layout, from, to, offset = 0, access, onActivate }: RowsProps) {
  const rows = [];
  for (let r = from; r <= to && r < layout.rows.length; r++) {
    const row = layout.rows[r];
    if (row.start >= items.length) break;
    rows.push(
      <View
        key={`${row.header ? "h" : "r"}${r % POOL}`}
        style={[styles.row, { top: row.y - offset, height: row.height }]}
        // Touches belong to the grid: a row can scroll out and be reused during one.
        pointerEvents="none"
      >
        {row.header ? (
          <Header items={items} start={row.start} end={row.end} layout={layout} first={r === 0} />
        ) : (
          items.slice(row.start, row.end).map((item, column) => (
            <Cell
              key={column}
              id={item.id}
              kind={item.kind}
              date={item.date}
              seconds={item.kind === KIND_VIDEO ? item.seconds : 0}
              x={column * (layout.cell + layout.gap)}
              size={layout.cell}
              columns={layout.columns}
              access={access}
              onActivate={onActivate}
            />
          ))
        )}
      </View>
    );
  }
  return rows;
});

const styles = StyleSheet.create({
  row: { position: "absolute", left: 0, right: 0 },
  cell: { position: "absolute", top: 0, backgroundColor: colors.surface, overflow: "hidden" },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", padding: 5, paddingTop: 14 },
  smallShade: { padding: 2, paddingTop: 8 },
  length: { color: colors.text, fontSize: 12, fontWeight: "600", marginLeft: "auto", fontVariant: ["tabular-nums"] },
  smallLength: { fontSize: 9 },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.4)", borderWidth: 2, borderColor: colors.accent },
  check: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.85)",
    backgroundColor: "rgba(0,0,0,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  checked: { backgroundColor: colors.accent, borderColor: colors.text },
  smallCheck: { width: 16, height: 16, borderRadius: 8, top: 3, right: 3 },
  header: { flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 9 },
  line: { position: "absolute", top: 0, left: 16, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.separator },
  title: { color: colors.text, fontSize: 16, fontWeight: "600", flexShrink: 1 },
  monthTitle: { fontSize: 20, fontWeight: "700" },
  yearTitle: { fontSize: 26, fontWeight: "700", letterSpacing: 0.2 },
  count: { color: colors.secondary, fontSize: 14, fontVariant: ["tabular-nums"] },
  selectAll: { color: colors.accent, fontSize: 15 },
});
