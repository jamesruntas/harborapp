import { AppState } from "react-native";
import { forgetAlbums, removeFromAlbums } from "@/services/albums";
import { getAccess, getTimeline, loadCredentials, UnauthorizedError, type Access } from "@/services/HarborClient";
import type { TimelineItem } from "@/services/gridLayout";
import { fromArrays, loadLibraryCache, saveLibraryCache } from "@/services/libraryCache";
import { createStore } from "@/services/store";
import { getUploadState, subscribeToUploads } from "@/services/uploader";

// Every photo and video Harbor has, as shown in the grid.
export type LibraryState = {
  items: TimelineItem[];
  favorites: ReadonlySet<number>; // apart from the items, so the grid stays as it is
  version: string;
  loaded: boolean; // items are real, even if there are none
  error: string;
  needsPairing: boolean; // Harbor refused this phone's token
  pairings: number; // goes up after pairing, to load pictures that were refused before
  access: Access | null;
};

export const library = createStore<LibraryState>({
  items: [],
  favorites: new Set(),
  version: "",
  loaded: false,
  error: "",
  needsPairing: false,
  pairings: 0,
  access: null,
});

const change = (part: Partial<LibraryState>) => library.set({ ...library.get(), ...part });

let refreshing: Promise<void> | null = null;

export function refreshLibrary(): Promise<void> {
  refreshing ??= (async () => {
    try {
      const access = await getAccess();
      // Keep the same object while the address stays, so the pictures don't reload.
      const shown = library.get().access;
      if (access.baseUrl !== shown?.baseUrl || access.headers.Authorization !== shown.headers.Authorization) {
        change({ access });
      }
      const answer = await getTimeline(library.get().version);
      if (answer.items) {
        const next = { version: answer.version, ...fromArrays(answer.items) };
        change({ ...next, loaded: true, error: "", needsPairing: false });
        void saveLibraryCache(next);
      } else {
        change({ loaded: true, error: "", needsPairing: false });
      }
    } catch (e: any) {
      if (!library.get().access) {
        // Pictures seen before are on the phone, and are found by Harbor's usual address.
        const creds = await loadCredentials();
        if (creds) change({ access: { baseUrl: creds.lan_url, headers: { Authorization: `Bearer ${creds.token}` }, onLan: true } });
      }
      change({
        error: e?.message ?? String(e),
        needsPairing: e instanceof UnauthorizedError,
      });
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// After pairing again. Another Harbor has other photos, so the old ones go at once.
export async function reloadLibrary(sameHarbor: boolean): Promise<void> {
  await refreshing; // may still be using the old token
  if (!sameHarbor) {
    change({ items: [], favorites: new Set(), version: "", loaded: false, access: null });
    forgetAlbums();
  }
  change({ error: "", needsPairing: false });
  await refreshLibrary();
  change({ pairings: library.get().pairings + 1 });
}

// Takes deleted photos out at once. The version no longer matches, so the next refresh
// fetches the list again.
export function removeFromLibrary(ids: Iterable<number>) {
  const gone = new Set(ids);
  const items = library.get().items.filter((i) => !gone.has(i.id));
  const favorites = new Set([...library.get().favorites].filter((id) => !gone.has(id)));
  const next = { items, favorites, version: "" };
  change(next);
  void saveLibraryCache(next);
  removeFromAlbums(gone);
}

// Shows a change of favorites at once. Here too the next refresh fetches the list again.
export function markFavorites(ids: Iterable<number>, favorite: boolean) {
  const favorites = new Set(library.get().favorites);
  for (const id of ids) favorite ? favorites.add(id) : favorites.delete(id);
  change({ favorites, version: "" });
  void saveLibraryCache({ items: library.get().items, favorites, version: "" });
}

const UPLOAD_REFRESH_MS = 15_000;
const RETRY_MS = 10_000;

// Loads the library and keeps it current while the app is open.
export function keepLibraryFresh(): () => void {
  let active = true;
  (async () => {
    if (!library.get().loaded) {
      const cached = await loadLibraryCache();
      if (cached && active && !library.get().loaded) change({ ...cached, loaded: true });
    }
    if (active) await refreshLibrary();
  })();

  const appState = AppState.addEventListener("change", (s) => {
    if (s === "active") void refreshLibrary();
  });
  // New photos from this phone show up while they are being uploaded.
  let seen = getUploadState().uploaded;
  let refreshedAt = 0;
  const unsubscribe = subscribeToUploads(() => {
    const { uploaded, phase } = getUploadState();
    if (uploaded === seen) return;
    if (phase === "uploading" && Date.now() - refreshedAt < UPLOAD_REFRESH_MS) return;
    seen = uploaded;
    refreshedAt = Date.now();
    if (uploaded > 0) void refreshLibrary();
  });
  const retry = setInterval(() => {
    if (library.get().error && AppState.currentState === "active") void refreshLibrary();
  }, RETRY_MS);
  return () => {
    active = false;
    clearInterval(retry);
    appState.remove();
    unsubscribe();
  };
}

// Width divided by height of pictures that have been on screen. The viewer needs it to
// grow a square thumbnail into the whole photo.
export const aspectRatios = new Map<number, number>();
