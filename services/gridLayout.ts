// Works out where every photo and title goes, for any number of columns. All positions
// are known in advance, so the grid can jump anywhere and zoom around a photo exactly.

export const KIND_PHOTO = 0;
export const KIND_VIDEO = 1;
export const KIND_GIF = 2;

export type TimelineItem = {
  id: number;
  date: string; // "2024:03:15 14:22:01", or "" if unknown
  kind: number;
  seconds: number; // the length of a video, 0 if unknown
};

export const MIN_COLUMNS = 2;
export const MAX_COLUMNS = 8;

export type Grouping = "day" | "month" | "year";

export const groupingFor = (columns: number): Grouping =>
  columns <= 3 ? "day" : columns <= 6 ? "month" : "year";

// How much of the date identifies a group.
const KEY_LENGTH = { day: 10, month: 7, year: 4 };
const HEADER_HEIGHT = { day: 46, month: 54, year: 60 };

export type Row = {
  y: number;
  height: number;
  header: boolean;
  start: number; // first item, of the group for a header
  end: number; // after the last item
};

export type Layout = {
  columns: number;
  grouping: Grouping;
  width: number;
  cell: number;
  gap: number;
  rows: Row[];
  rowOf: Int32Array; // item → its row
  height: number;
};

export function buildLayout(
  items: TimelineItem[],
  columns: number,
  width: number,
  top: number,
  bottom: number,
  grouping = groupingFor(columns)
): Layout {
  const gap = columns <= 4 ? 2 : 1;
  const cell = (width - gap * (columns - 1)) / columns;
  const rows: Row[] = [];
  const rowOf = new Int32Array(items.length);
  const keyLength = KEY_LENGTH[grouping];
  let y = top;
  for (let start = 0; start < items.length; ) {
    const key = items[start].date.slice(0, keyLength);
    let end = start + 1;
    while (end < items.length && items[end].date.slice(0, keyLength) === key) end++;
    rows.push({ y, height: HEADER_HEIGHT[grouping], header: true, start, end });
    y += HEADER_HEIGHT[grouping];
    for (let i = start; i < end; i += columns) {
      const last = Math.min(i + columns, end);
      rowOf.fill(rows.length, i, last);
      rows.push({ y, height: cell + gap, header: false, start: i, end: last });
      y += cell + gap;
    }
    y += 10;
    start = end;
  }
  return { columns, grouping, width, cell, gap, rows, rowOf, height: y + bottom };
}

// The last row that starts at or above y.
export function rowAt({ rows }: Layout, y: number): number {
  let low = 0;
  let high = rows.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (rows[middle].y <= y) low = middle;
    else high = middle - 1;
  }
  return low;
}

export type Rect = { x: number; y: number; width: number; height: number };

export function rectOf(layout: Layout, index: number): Rect {
  const row = layout.rows[layout.rowOf[index]];
  return {
    x: (index - row.start) * (layout.cell + layout.gap),
    y: row.y,
    width: layout.cell,
    height: layout.cell,
  };
}

const columnAt = (layout: Layout, x: number) =>
  Math.max(0, Math.min(layout.columns - 1, Math.floor(x / (layout.cell + layout.gap))));

export type Hit = { header: Row } | { index: number } | null;

// What is at this point, exactly.
export function hitTest(layout: Layout, x: number, y: number): Hit {
  if (layout.rows.length === 0) return null;
  const row = layout.rows[rowAt(layout, y)];
  if (y < row.y || y >= row.y + row.height) return null;
  if (row.header) return { header: row };
  const index = row.start + columnAt(layout, x);
  return index < row.end ? { index } : null;
}

// The photo nearest to this point, or -1 for an empty library.
export function nearestIndex(layout: Layout, x: number, y: number): number {
  if (layout.rows.length === 0) return -1;
  const row = layout.rows[rowAt(layout, y)];
  if (row.header) return row.start;
  return Math.min(row.start + columnAt(layout, x), row.end - 1);
}

export const maxScroll = (layout: Layout, viewport: number) => Math.max(0, layout.height - viewport);

// ── Titles ──────────────────────────────────────────────────────────────────

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86_400_000;

function parts(date: string) {
  return { year: +date.slice(0, 4), month: +date.slice(5, 7), day: +date.slice(8, 10) };
}

export function groupTitle(date: string, grouping: Grouping, now = new Date()): string {
  if (!date) return "No Date";
  const { year, month, day } = parts(date);
  if (grouping === "year") return String(year);
  if (grouping === "month") return `${MONTHS[month - 1]} ${year}`;
  // UTC on both sides, so daylight saving cannot shift the difference.
  const that = Date.UTC(year, month - 1, day);
  const daysAgo = (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - that) / DAY_MS;
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  const weekday = WEEKDAYS[new Date(that).getUTCDay()];
  if (daysAgo > 1 && daysAgo < 7) return weekday;
  const name = `${weekday.slice(0, 3)}, ${MONTHS[month - 1].slice(0, 3)} ${day}`;
  return year === now.getFullYear() ? name : `${name}, ${year}`;
}

// 0:07, 12:34 or 1:02:03
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(s / 60);
  const rest = String(s % 60).padStart(2, "0");
  return minutes < 60 ? `${minutes}:${rest}` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${rest}`;
}

export function fullDate(date: string): { day: string; time: string } {
  if (!date) return { day: "No Date", time: "" };
  const { year, month, day } = parts(date);
  const hour = +date.slice(11, 13);
  return {
    day: `${MONTHS[month - 1]} ${day}, ${year}`,
    time: `${hour % 12 || 12}:${date.slice(14, 16)} ${hour < 12 ? "AM" : "PM"}`,
  };
}
