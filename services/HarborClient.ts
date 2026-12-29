import * as SecureStore from "expo-secure-store";
import * as FileSystem from "expo-file-system/legacy";
import { clearLibraryCache, loadLibraryCache } from "@/services/libraryCache";
import { clearUploadMemory } from "@/services/uploadMemory";

const LAN_URL_KEY = "harbor_lan_url";
const TAILSCALE_URL_KEY = "harbor_tailscale_url";
const TOKEN_KEY = "harbor_token";

const REQUEST_TIMEOUT_MS = 5000;

export type PairingData = {
  lan_url: string;
  tailscale_url: string;
  token: string;
};

export type MediaDetails = {
  id: number;
  filename: string;
  date_taken: string;
  taken: number; // capture time, milliseconds since 1970
  size: number;
};

export type TimelineResponse = {
  version: string;
  unchanged?: boolean;
  items?: TimelineEntry[];
};

// Seconds is the length of a video, favorite is 0 or 1. An older Harbor leaves both out.
export type TimelineEntry = [id: number, date: string, kind: number, seconds?: number, favorite?: number];

export type Album = {
  id: number;
  name: string;
  items: number[]; // newest first
};

export type Video = {
  id: number;
  title: string; // empty for an episode without a name
  group?: string; // what several extras have in common
  number?: number; // the episode
  last?: number; // the last one, for a file with several episodes
  seconds?: number;
  broken?: boolean; // an unfinished or damaged file
};

export type Season = {
  number: number; // 0 for specials
  cover?: string;
  episodes: Video[];
};

// A show or a movie. poster (upright) and backdrop (wide) are versions of its pictures;
// still is a video to show a picture from instead.
export type Title = {
  key: string;
  kind: "show" | "movie";
  title: string;
  year?: number;
  poster?: string;
  backdrop?: string;
  still?: number;
  movie?: Video;
  seasons?: Season[];
  extras?: Video[];
};

// ── Credential storage ──────────────────────────────────────────────────────

// Returns whether this is the Harbor the phone knew before. Another one has none of what
// was uploaded to the previous one, so everything remembered about that is cleared.
export async function saveCredentials(data: PairingData, access: Access): Promise<boolean> {
  const before = await SecureStore.getItemAsync(TOKEN_KEY);
  const same = before === data.token || (await hasSameLibrary(access));
  if (!same) {
    await clearUploadMemory();
    await clearLibraryCache();
  }
  await SecureStore.setItemAsync(LAN_URL_KEY, data.lan_url);
  await SecureStore.setItemAsync(TAILSCALE_URL_KEY, data.tailscale_url);
  await SecureStore.setItemAsync(TOKEN_KEY, data.token);
  forgetAccess();
  return same;
}

// Harbor can get a new token or address and still be the same one: then it has the photos
// that this phone last saw, under the same numbers.
async function hasSameLibrary({ baseUrl, headers }: Access): Promise<boolean> {
  const known = await loadLibraryCache();
  if (!known || known.items.length === 0) return false;
  const res = await fetchWithTimeout(`${baseUrl}/api/timeline?have=${known.version}`, { headers }, LIST_TIMEOUT_MS);
  if (!res.ok) return false;
  const answer: TimelineResponse = await res.json();
  if (!answer.items) return true;
  const dates = new Map(answer.items.map(([id, date]) => [id, date]));
  return known.items.filter((i) => dates.get(i.id) === i.date).length > known.items.length / 2;
}

export async function loadCredentials(): Promise<PairingData | null> {
  const [lan_url, tailscale_url, token] = await Promise.all([
    SecureStore.getItemAsync(LAN_URL_KEY),
    SecureStore.getItemAsync(TAILSCALE_URL_KEY),
    SecureStore.getItemAsync(TOKEN_KEY),
  ]);
  if (!lan_url || !token) return null;
  return { lan_url, tailscale_url: tailscale_url ?? "", token };
}

// ── Connection: home network first, Tailscale from anywhere else ────────────

// Where to reach the server right now, and the headers every request needs.
// The server only accepts the token as a header, never in the URL.
export type Access = {
  baseUrl: string;
  headers: { Authorization: string };
  onLan: boolean; // the home network address, not Tailscale
};

export class UnauthorizedError extends Error {
  constructor() {
    super("This iPhone needs to be paired with Harbor again.");
  }
}

// How long a working address is trusted before checking again, so the app
// notices when the phone leaves or rejoins home Wi-Fi.
const ACCESS_TTL_MS = 30_000;

// How long the home network gets before Tailscale is tried as well. Away from home it
// never answers, so it gets less time when it didn't the last time either.
const HOME_HEAD_START_MS = 1000;
const AWAY_HEAD_START_MS = 300;

let away = false;
let cached: { access: Access; checkedAt: number } | null = null;
let pending: Promise<Access> | null = null;

export function forgetAccess() {
  cached = null;
  pending = null;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function probe(baseUrl: string, token: string, onLan: boolean): Promise<Access> {
  const headers = { Authorization: `Bearer ${token}` };
  // The first contact through Tailscale can take a few seconds.
  const res = await fetchWithTimeout(`${baseUrl}/api/index/status`, { headers }, onLan ? REQUEST_TIMEOUT_MS : 10_000);
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new HttpError(res.status, await res.text());
  return { baseUrl, headers, onLan };
}

// Returns the address that answers a small request: the home network's if it is quick.
export async function findServer({ lan_url, tailscale_url, token }: PairingData): Promise<Access> {
  let found = false;
  const home = probe(lan_url, token, true);
  const attempts = [home];
  if (tailscale_url) {
    attempts.push(
      (async () => {
        await Promise.race([home.catch(() => {}), delay(away ? AWAY_HEAD_START_MS : HOME_HEAD_START_MS)]);
        if (found) return home;
        return probe(tailscale_url, token, false);
      })()
    );
  }
  return new Promise((resolve, reject) => {
    const errors: unknown[] = [];
    for (const attempt of attempts) {
      attempt.then(
        (access) => {
          if (!found) away = !access.onLan;
          found = true;
          resolve(access);
        },
        (e) => {
          if (errors.push(e) < attempts.length) return;
          reject(
            errors.find((x) => x instanceof UnauthorizedError) ??
              new Error("Can't reach Harbor. Is it open on your PC? Away from home, Tailscale must be on too.")
          );
        }
      );
    }
  });
}

const ADDRESS_TTL_MS = 10 * 60_000;
let addressesAt = 0;

// Harbor knows its own addresses, so the phone need not be paired again when one changes
// or when Tailscale is added later.
async function updateAddresses({ baseUrl, headers }: Access, creds: PairingData): Promise<void> {
  if (Date.now() - addressesAt < ADDRESS_TTL_MS) return;
  addressesAt = Date.now();
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/pairing`, { headers }, REQUEST_TIMEOUT_MS);
    if (!res.ok) return;
    const { lan_url, tailscale_url }: PairingData = await res.json();
    if ((await SecureStore.getItemAsync(TOKEN_KEY)) !== creds.token) return; // paired with another one meanwhile
    // Tailscale or the network may just be off for a moment, so keep the last address then.
    if (lan_url && !lan_url.includes("localhost") && lan_url !== creds.lan_url) await SecureStore.setItemAsync(LAN_URL_KEY, lan_url);
    if (tailscale_url && tailscale_url !== creds.tailscale_url) await SecureStore.setItemAsync(TAILSCALE_URL_KEY, tailscale_url);
  } catch {
    // Next time
  }
}

export async function getAccess(): Promise<Access> {
  if (cached && Date.now() - cached.checkedAt < ACCESS_TTL_MS) return cached.access;
  if (!pending) {
    const lookup: Promise<Access> = (async () => {
      const creds = await loadCredentials();
      if (!creds) throw new Error("Not paired");
      const access = await findServer(creds);
      void updateAddresses(access, creds);
      return access;
    })();
    pending = lookup;
    lookup
      .then((access) => {
        if (pending === lookup) cached = { access, checkedAt: Date.now() };
      })
      .catch(() => {})
      .finally(() => {
        if (pending === lookup) pending = null;
      });
  }
  return pending;
}

async function harborGet(path: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const get = async () => {
    const { baseUrl, headers } = await getAccess();
    return fetchWithTimeout(`${baseUrl}${path}`, { headers }, timeoutMs);
  };
  try {
    return await get();
  } catch {
    // The network may have changed since the address was checked — look again once.
    forgetAccess();
    return get();
  }
}

// ── API methods ──────────────────────────────────────────────────────────────

const LIST_TIMEOUT_MS = 30_000;
const NEEDS_UPDATE = "Harbor on your PC needs an update. Close it there and open it again.";

// Every photo and video, newest first, unless nothing changed since that version.
export async function getTimeline(have: string): Promise<TimelineResponse> {
  const res = await harborGet(`/api/timeline?have=${have}`, LIST_TIMEOUT_MS);
  if (res.status === 404) {
    throw new Error(NEEDS_UPDATE);
  }
  if (!res.ok) throw new HttpError(res.status, await res.text());
  return res.json();
}

export async function getDetails(id: number): Promise<MediaDetails> {
  const res = await harborGet(`/api/media/${id}`);
  if (!res.ok) throw new HttpError(res.status, await res.text());
  return res.json();
}

const DELETE_TIMEOUT_MS = 120_000;

// Moves photos and videos to the PC's Recycle Bin. Returns the ids that are gone.
export async function deleteMedia(ids: number[]): Promise<{ deleted: number[]; failed: { id: number; error: string }[] }> {
  const { baseUrl, headers } = await getAccess();
  const res = await fetchWithTimeout(
    `${baseUrl}/api/media/delete`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    },
    DELETE_TIMEOUT_MS
  );
  if (!res.ok) throw new HttpError(res.status, await res.text());
  return res.json();
}

async function harborChange(method: "POST" | "DELETE", path: string, body?: object): Promise<any> {
  const { baseUrl, headers } = await getAccess();
  const res = await fetchWithTimeout(
    `${baseUrl}${path}`,
    { method, headers: { ...headers, "Content-Type": "application/json" }, body: body && JSON.stringify(body) },
    LIST_TIMEOUT_MS
  );
  if (!res.ok) {
    const text = await res.text();
    // What an older Harbor answers to a request that it does not know.
    throw text.startsWith("404 page not found") || res.status === 405 ? new Error(NEEDS_UPDATE) : new HttpError(res.status, text);
  }
  return res.json();
}

export const setFavorite = (ids: number[], favorite: boolean): Promise<void> =>
  harborChange("POST", "/api/media/favorite", { ids, favorite });

export async function getAlbums(): Promise<Album[]> {
  const res = await harborGet("/api/albums", LIST_TIMEOUT_MS);
  if (res.status === 404) throw new Error(NEEDS_UPDATE);
  if (!res.ok) throw new HttpError(res.status, await res.text());
  return (await res.json()).albums;
}

export const createAlbum = async (name: string, items: number[]): Promise<number> =>
  (await harborChange("POST", "/api/albums", { name, items })).id;

export const changeAlbum = (id: number, change: { name?: string; add?: number[]; remove?: number[] }): Promise<void> =>
  harborChange("POST", `/api/albums/${id}`, change);

// Its photos stay in the library.
export const deleteAlbum = (id: number): Promise<void> => harborChange("DELETE", `/api/albums/${id}`);

export async function getTitles(): Promise<{ titles: Title[]; folder_set: boolean }> {
  const res = await harborGet("/api/movies/library", LIST_TIMEOUT_MS);
  if (res.status === 404) throw new Error(NEEDS_UPDATE);
  if (!res.ok) throw new HttpError(res.status, await res.text());
  return res.json();
}

const SCAN_LIMIT_MS = 30_000;

// Has Harbor look for new videos in the movies folder, and waits for it.
export async function scanMovies(): Promise<void> {
  const { baseUrl, headers } = await getAccess();
  const res = await fetchWithTimeout(`${baseUrl}/api/movies/index`, { method: "POST", headers }, REQUEST_TIMEOUT_MS);
  if (!res.ok && res.status !== 409) return; // 409: it is looking already
  const start = Date.now();
  while (Date.now() - start < SCAN_LIMIT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const { status } = await (await harborGet("/api/movies/index/status")).json();
    if (status !== "running") return;
  }
}

const PREPARE_TIMEOUT_MS = 45_000;
const WATCH_TIMEOUT_MS = 15_000; // Harbor waits up to 8 s for a copy

// Returns an address the iPhone can play a movie or episode from, once Harbor has it in a
// form that iPhones play. Returns null when cancelled.
export async function prepareVideo(id: number, cancelled: () => boolean): Promise<string | null> {
  while (!cancelled()) {
    const { baseUrl, headers } = await getAccess();
    const res = await fetchWithTimeout(`${baseUrl}/api/movies/${id}/play`, { method: "POST", headers }, PREPARE_TIMEOUT_MS);
    if (res.status === 202) continue; // not ready yet; Harbor waited before answering
    if (!res.ok) throw new HttpError(res.status, await res.text());
    return baseUrl + (await res.json()).url;
  }
  return null;
}

// Harbor answered, but not with success. The message is Harbor's own.
export class HttpError extends Error {
  constructor(readonly status: number, body: string) {
    super(body.trim() || `Harbor answered with error ${status}`);
  }
}

const CHECK_TIMEOUT_MS = 60_000;

// Asks which photos the library still needs: "have", "send", or "skip" for kinds of
// files Harbor does not store.
export async function checkUploads(
  { baseUrl, headers }: Access,
  items: { name: string; taken: number }[]
): Promise<("have" | "send" | "skip")[]> {
  const res = await fetchWithTimeout(
    `${baseUrl}/api/upload/check`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    },
    CHECK_TIMEOUT_MS
  );
  if (!res.ok) throw new HttpError(res.status, await res.text());
  return (await res.json()).results;
}

// Whether the library has a file with exactly this content, so it need not be sent.
export async function hasContent({ baseUrl, headers }: Access, size: number, md5: string): Promise<boolean> {
  const res = await fetchWithTimeout(
    `${baseUrl}/api/upload/have`,
    { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ size, md5 }) },
    CHECK_TIMEOUT_MS
  );
  // An older Harbor does not know this question. Sending the file is always safe.
  return res.ok && (await res.json()).have === true;
}

// Streams a file from disk, so even a long video does not have to fit in memory.
// Sending one twice is harmless: Harbor compares the contents. Returns whether it was new.
export async function uploadFile(
  { baseUrl, headers }: Access,
  uri: string,
  name: string,
  taken: number,
  onProgress: (sent: number) => void
): Promise<boolean> {
  const task = FileSystem.createUploadTask(
    `${baseUrl}/api/upload`,
    uri,
    {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      // A background session retries forever when Harbor is off, without telling us.
      sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "X-Harbor-Filename": encodeURIComponent(name),
        "X-Harbor-Taken": String(taken),
      },
    },
    ({ totalBytesSent, totalBytesExpectedToSend }) => {
      if (totalBytesExpectedToSend > 0) onProgress(totalBytesSent / totalBytesExpectedToSend);
    }
  );
  const res = await task.uploadAsync();
  if (!res) throw new Error("The upload was cancelled");
  if (res.status !== 200) throw new HttpError(res.status, res.body);
  return JSON.parse(res.body).status !== "duplicate";
}

// Sources for <Image> and <VideoView>, which make their own HTTP requests.
export type MediaSource = {
  uri: string;
  headers: { Authorization: string };
  cacheKey?: string; // the same picture at home and through Tailscale
};

function source({ baseUrl, headers }: Access, path: string, cacheKey?: string): MediaSource {
  return { uri: `${baseUrl}${path}`, headers, cacheKey };
}

export const thumbnailSource = (access: Access, id: number) =>
  source(access, `/api/thumbnail/${id}`, `small-${id}`);

// Sharp enough for two to four columns.
export const largeThumbnailSource = (access: Access, id: number) =>
  source(access, `/api/thumbnail/${id}?size=large`, `large-${id}`);

// Screen-sized JPEG of a photo — much smaller than the original.
export const previewSource = (access: Access, id: number) =>
  source(access, `/api/preview/${id}`, `preview-${id}`);

export const streamSource = (access: Access, id: number) =>
  source(access, `/api/stream/${id}`);

// Where to watch a video from: a copy made for watching, which starts much sooner than the
// original. Saving a video to the phone still uses the original.
export async function watchSource(access: Access, id: number): Promise<MediaSource> {
  try {
    const res = await fetchWithTimeout(`${access.baseUrl}/api/media/${id}/play`, { method: "POST", headers: access.headers }, WATCH_TIMEOUT_MS);
    if (res.ok) return source(access, (await res.json()).url);
  } catch {
    // The original may still work, and otherwise the player says that it doesn't.
  }
  return streamSource(access, id); // also with a Harbor on the PC from before these copies
}

// A picture from within a movie or episode.
export const stillSource = (access: Access, id: number) =>
  source(access, `/api/movies/thumbnail/${id}`, `still-${id}`);

export const coverSource = (access: Access, key: string, which: "poster" | "backdrop" | number, version: string) =>
  source(
    access,
    `/api/movies/cover/${encodeURIComponent(key)}?${typeof which === "number" ? `season=${which}` : `kind=${which}`}`,
    `cover-${key}-${which}-${version}`
  );
