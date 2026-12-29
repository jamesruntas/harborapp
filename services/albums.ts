import { changeAlbum, createAlbum, deleteAlbum, getAlbums, type Album } from "@/services/HarborClient";
import { loadAlbumCache, saveAlbumCache } from "@/services/libraryCache";
import { createStore } from "@/services/store";

export type AlbumsState = {
  list: Album[]; // by name
  loaded: boolean;
  error: string;
};

const initial: AlbumsState = { list: [], loaded: false, error: "" };

export const albums = createStore<AlbumsState>(initial);

let latest = 0;

export async function refreshAlbums(): Promise<void> {
  const request = ++latest;
  if (!albums.get().loaded) {
    const cached = await loadAlbumCache();
    if (cached && !albums.get().loaded) albums.set({ list: cached, loaded: true, error: "" });
  }
  try {
    const list = await getAlbums();
    if (request !== latest) return; // a newer answer is on its way
    albums.set({ list, loaded: true, error: "" });
    void saveAlbumCache(list);
  } catch (e: any) {
    if (request !== latest) return;
    albums.set({ ...albums.get(), error: e?.message ?? String(e) });
  }
}

// For another Harbor, which has other albums.
export const forgetAlbums = () => {
  latest++;
  albums.set(initial);
};

// Harbor says what the albums are after each change.
export async function newAlbum(name: string, ids: number[]): Promise<number> {
  const id = await createAlbum(name, ids);
  await refreshAlbums();
  return id;
}

export async function updateAlbum(id: number, change: { name?: string; add?: number[]; remove?: number[] }): Promise<void> {
  await changeAlbum(id, change);
  await refreshAlbums();
}

export async function removeAlbum(id: number): Promise<void> {
  await deleteAlbum(id);
  await refreshAlbums();
}

// Takes deleted photos out at once.
export function removeFromAlbums(gone: ReadonlySet<number>) {
  const state = albums.get();
  if (!state.list.some((a) => a.items.some((id) => gone.has(id)))) return;
  const list = state.list.map((a) => ({ ...a, items: a.items.filter((id) => !gone.has(id)) }));
  albums.set({ ...state, list });
  void saveAlbumCache(list);
}
