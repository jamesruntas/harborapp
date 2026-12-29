import { Image } from "expo-image";
import * as FileSystem from "expo-file-system/legacy";
import type { TimelineItem } from "@/services/gridLayout";
import type { Album, TimelineEntry } from "@/services/HarborClient";

// The last known library, so the app opens with photos on screen instead of a spinner.
export type LibraryCache = { version: string; items: TimelineItem[]; favorites: ReadonlySet<number> };

const PATH = `${FileSystem.documentDirectory}harbor-library.json`;
const ALBUMS_PATH = `${FileSystem.documentDirectory}harbor-albums.json`;

export async function loadLibraryCache(): Promise<LibraryCache | null> {
  try {
    const { version, items } = JSON.parse(await FileSystem.readAsStringAsync(PATH));
    return { version, ...fromArrays(items) };
  } catch {
    return null;
  }
}

export async function saveLibraryCache({ version, items, favorites }: LibraryCache): Promise<void> {
  const arrays: TimelineEntry[] = items.map((i) => [i.id, i.date, i.kind, i.seconds, favorites.has(i.id) ? 1 : 0]);
  await FileSystem.writeAsStringAsync(PATH, JSON.stringify({ version, items: arrays })).catch(() => {});
}

// For another Harbor: its photos have the same numbers but are different ones.
export async function clearLibraryCache(): Promise<void> {
  await FileSystem.deleteAsync(PATH, { idempotent: true });
  await FileSystem.deleteAsync(ALBUMS_PATH, { idempotent: true });
  await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {});
}

export const fromArrays = (entries: TimelineEntry[]) => ({
  items: entries.map(([id, date, kind, seconds = 0]): TimelineItem => ({ id, date, kind, seconds })),
  favorites: new Set(entries.filter((e) => e[4]).map((e) => e[0])) as ReadonlySet<number>,
});

export async function loadAlbumCache(): Promise<Album[] | null> {
  try {
    return JSON.parse(await FileSystem.readAsStringAsync(ALBUMS_PATH));
  } catch {
    return null;
  }
}

export async function saveAlbumCache(albums: Album[]): Promise<void> {
  await FileSystem.writeAsStringAsync(ALBUMS_PATH, JSON.stringify(albums)).catch(() => {});
}
