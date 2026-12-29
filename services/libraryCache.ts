import { Image } from "expo-image";
import * as FileSystem from "expo-file-system/legacy";
import type { TimelineItem } from "@/services/gridLayout";

// The last known library, so the app opens with photos on screen instead of a spinner.
export type LibraryCache = { version: string; items: TimelineItem[] };

const PATH = `${FileSystem.documentDirectory}harbor-library.json`;

export async function loadLibraryCache(): Promise<LibraryCache | null> {
  try {
    const { version, items } = JSON.parse(await FileSystem.readAsStringAsync(PATH));
    return { version, items: fromArrays(items) };
  } catch {
    return null;
  }
}

export async function saveLibraryCache({ version, items }: LibraryCache): Promise<void> {
  const arrays = items.map((i) => [i.id, i.date, i.kind]);
  await FileSystem.writeAsStringAsync(PATH, JSON.stringify({ version, items: arrays })).catch(() => {});
}

// For another Harbor: its photos have the same numbers but are different ones.
export async function clearLibraryCache(): Promise<void> {
  await FileSystem.deleteAsync(PATH, { idempotent: true });
  await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {});
}

export const fromArrays = (arrays: [number, string, number][]): TimelineItem[] =>
  arrays.map(([id, date, kind]) => ({ id, date, kind }));
