import { library } from "@/services/library";
import { createStore } from "@/services/store";

// Which photos are selected, or null when not selecting.
const selection = createStore<ReadonlySet<number> | null>(null);

export const useSelecting = () => selection.use((s) => s !== null);
export const useSelected = (id: number) => selection.use((s) => s?.has(id) ?? false);
export const useSelectionCount = () => selection.use((s) => s?.size ?? 0);

export const isSelecting = () => selection.get() !== null;
export const selectedIds = (): ReadonlySet<number> => selection.get() ?? new Set();
export const setSelection = (ids: Iterable<number>) => selection.set(new Set(ids));
export const startSelecting = () => selection.set(new Set());
export const stopSelecting = () => selection.set(null);

export function toggle(id: number) {
  const next = new Set(selectedIds());
  if (!next.delete(id)) next.add(id);
  selection.set(next);
}

// Selects all of these, or none if they all are already.
export function toggleGroup(ids: number[]) {
  const next = new Set(selectedIds());
  const all = ids.every((id) => next.has(id));
  for (const id of ids) all ? next.delete(id) : next.add(id);
  selection.set(next);
}

export const useAllSelected = (ids: number[]) =>
  selection.use((s) => s !== null && ids.length > 0 && ids.every((id) => s.has(id)));

export const useAllFavorites = () => {
  const favorites = library.use((l) => l.favorites);
  return selection.use((s) => s !== null && s.size > 0 && [...s].every((id) => favorites.has(id)));
};
