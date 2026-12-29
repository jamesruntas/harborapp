import { getTitles, scanMovies, type Title, type Video } from "@/services/HarborClient";
import { refreshLibrary } from "@/services/library";
import { createStore } from "@/services/store";

// Every show and movie Harbor has.
export type TitlesState = {
  titles: Title[];
  loaded: boolean;
  folderSet: boolean; // a movies folder is chosen on the PC
  error: string;
};

export const titles = createStore<TitlesState>({ titles: [], loaded: false, folderSet: true, error: "" });

// With scan, Harbor looks for new files first.
export async function loadTitles(scan = false): Promise<void> {
  try {
    if (scan) await scanMovies();
    const answer = await getTitles();
    titles.set({ titles: answer.titles ?? [], loaded: true, folderSet: answer.folder_set, error: "" });
    void refreshLibrary(); // knows the address that pictures come from
  } catch (e: any) {
    const message = e?.message ?? String(e);
    titles.set({
      ...titles.get(),
      error: message === "Server unreachable" ? "Can't reach Harbor. Is it open on your PC?" : message,
    });
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const seasonName = (n: number) => (n === 0 ? "Specials" : `Season ${n}`);

export function summary(t: Title): string {
  if (t.kind === "movie") return [t.year, duration(t.movie?.seconds)].filter(Boolean).join(" · ");
  const seasons = (t.seasons ?? []).filter((s) => s.number > 0);
  const episodes = seasons.reduce((n, s) => n + s.episodes.length, 0);
  return `${plural(seasons.length, "season")} · ${plural(episodes, "episode")}`;
}

export function duration(seconds?: number): string {
  if (!seconds) return "";
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}

const numbers = (v: Video) => (v.last ? `${v.number ?? 0}–${v.last}` : String(v.number ?? 0));

// How an episode is called in its season's list.
export function episodeName(v: Video, season: number): string {
  if (season === 0) return v.title || `Special ${numbers(v)}`;
  return v.title ? `${numbers(v)}. ${v.title}` : `Episode ${numbers(v)}`;
}
