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
  items?: [id: number, date: string, kind: number][];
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

// ── Connection: LAN first, Tailscale fallback ───────────────────────────────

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

// Tries each address with a small request and returns the first that answers.
export async function findServer(creds: PairingData): Promise<Access> {
  const headers = { Authorization: `Bearer ${creds.token}` };
  let unauthorized = false;
  for (const baseUrl of [creds.lan_url, creds.tailscale_url]) {
    if (!baseUrl) continue;
    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/api/index/status`,
        { headers },
        REQUEST_TIMEOUT_MS
      );
      if (res.ok) return { baseUrl, headers, onLan: baseUrl === creds.lan_url };
      if (res.status === 401) unauthorized = true;
    } catch {
      // Unreachable — try the next address
    }
  }
  if (unauthorized) throw new UnauthorizedError();
  throw new Error("Server unreachable");
}

export async function getAccess(): Promise<Access> {
  if (cached && Date.now() - cached.checkedAt < ACCESS_TTL_MS) return cached.access;
  if (!pending) {
    const lookup: Promise<Access> = (async () => {
      const creds = await loadCredentials();
      if (!creds) throw new Error("Not paired");
      return findServer(creds);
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

// A picture from within a movie or episode.
export const stillSource = (access: Access, id: number) =>
  source(access, `/api/movies/thumbnail/${id}`, `still-${id}`);

export const coverSource = (access: Access, key: string, which: "poster" | "backdrop" | number, version: string) =>
  source(
    access,
    `/api/movies/cover/${encodeURIComponent(key)}?${typeof which === "number" ? `season=${which}` : `kind=${which}`}`,
    `cover-${key}-${which}-${version}`
  );
