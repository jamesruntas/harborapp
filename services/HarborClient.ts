import * as SecureStore from "expo-secure-store";
import * as FileSystem from "expo-file-system/legacy";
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

export type MediaItem = {
  id: number;
  filename: string;
  date_taken: string;
  latitude?: number;
  longitude?: number;
  make?: string;
  model?: string;
};

export type MediaResponse = {
  total: number;
  items: MediaItem[];
};

export type MonthBucket = {
  year: number;
  month: number;
  count: number;
};

export type MovieItem = {
  id: number;
  filename: string;
  size: number;
  modified_at: string;
};

export type MovieResponse = {
  total: number;
  items: MovieItem[];
};

// ── Credential storage ──────────────────────────────────────────────────────

export async function saveCredentials(data: PairingData): Promise<void> {
  const before = await SecureStore.getItemAsync(TOKEN_KEY);
  // Another Harbor has none of what was uploaded to the previous one.
  if (before !== data.token) await clearUploadMemory();
  await SecureStore.setItemAsync(LAN_URL_KEY, data.lan_url);
  await SecureStore.setItemAsync(TAILSCALE_URL_KEY, data.tailscale_url);
  await SecureStore.setItemAsync(TOKEN_KEY, data.token);
  forgetAccess();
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
    super("Harbor did not accept the API token");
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

async function harborGet(path: string): Promise<Response> {
  const get = async () => {
    const { baseUrl, headers } = await getAccess();
    return fetchWithTimeout(`${baseUrl}${path}`, { headers }, REQUEST_TIMEOUT_MS);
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

export async function getMedia(
  year = 0,
  month = 0,
  offset = 0
): Promise<MediaResponse> {
  const res = await harborGet(
    `/api/media?year=${year}&month=${month}&offset=${offset}`
  );
  if (!res.ok) throw new Error(`getMedia failed: ${res.status}`);
  return res.json();
}

export async function getMonths(): Promise<MonthBucket[]> {
  const res = await harborGet("/api/months");
  if (!res.ok) throw new Error(`getMonths failed: ${res.status}`);
  return res.json();
}

export async function getMovies(offset = 0): Promise<MovieResponse> {
  const res = await harborGet(`/api/movies?offset=${offset}`);
  if (!res.ok) throw new Error(`getMovies failed: ${res.status}`);
  return res.json();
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

// Sources for <Image> and <Video>, which make their own HTTP requests.
export type MediaSource = { uri: string; headers: { Authorization: string } };

function source({ baseUrl, headers }: Access, path: string): MediaSource {
  return { uri: `${baseUrl}${path}`, headers };
}

export const thumbnailSource = (access: Access, id: number) =>
  source(access, `/api/thumbnail/${id}`);

// Screen-sized JPEG of a photo — much smaller than the original.
export const previewSource = (access: Access, id: number) =>
  source(access, `/api/preview/${id}`);

export const streamSource = (access: Access, id: number) =>
  source(access, `/api/stream/${id}`);

export const movieThumbnailSource = (access: Access, id: number) =>
  source(access, `/api/movies/thumbnail/${id}`);

export const movieStreamSource = (access: Access, id: number) =>
  source(access, `/api/movies/stream/${id}`);
