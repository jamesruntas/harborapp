import * as SecureStore from "expo-secure-store";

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
  await SecureStore.setItemAsync(LAN_URL_KEY, data.lan_url);
  await SecureStore.setItemAsync(TAILSCALE_URL_KEY, data.tailscale_url);
  await SecureStore.setItemAsync(TOKEN_KEY, data.token);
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

export async function clearCredentials(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(LAN_URL_KEY),
    SecureStore.deleteItemAsync(TAILSCALE_URL_KEY),
    SecureStore.deleteItemAsync(TOKEN_KEY),
  ]);
}

// ── Core fetch with LAN-first, Tailscale fallback ───────────────────────────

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

async function harborFetch(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const creds = await loadCredentials();
  if (!creds) throw new Error("Not paired");

  const headers = {
    ...options.headers,
    Authorization: `Bearer ${creds.token}`,
  };

  // Try LAN first
  try {
    const res = await fetchWithTimeout(
      `${creds.lan_url}${path}`,
      { ...options, headers },
      REQUEST_TIMEOUT_MS
    );
    return res;
  } catch {
    // LAN unreachable — fall back to Tailscale
  }

  if (!creds.tailscale_url) throw new Error("Server unreachable");
  return fetch(`${creds.tailscale_url}${path}`, { ...options, headers });
}

// ── API methods ──────────────────────────────────────────────────────────────

export async function getMedia(
  year = 0,
  month = 0,
  offset = 0
): Promise<MediaResponse> {
  const res = await harborFetch(
    `/api/media?year=${year}&month=${month}&offset=${offset}`
  );
  if (!res.ok) throw new Error(`getMedia failed: ${res.status}`);
  return res.json();
}

export async function getMonths(): Promise<MonthBucket[]> {
  const res = await harborFetch("/api/months");
  if (!res.ok) throw new Error(`getMonths failed: ${res.status}`);
  return res.json();
}

export async function getMovies(offset = 0): Promise<MovieResponse> {
  const res = await harborFetch(`/api/movies?offset=${offset}`);
  if (!res.ok) throw new Error(`getMovies failed: ${res.status}`);
  return res.json();
}

export async function uploadFile(
  uri: string,
  filename: string,
  mimeType: string
): Promise<{ id: number; filename: string }> {
  const body = new FormData();
  body.append("file", { uri, name: filename, type: mimeType } as any);
  const res = await harborFetch("/api/upload", { method: "POST", body });
  if (!res.ok) throw new Error(`upload failed: ${res.status}`);
  return res.json();
}

// Returns a fully-qualified URL for use directly in <Image> or Video sources.
// These bypass harborFetch because React Native image/video components
// handle the HTTP request themselves.
export async function thumbnailUrl(id: number): Promise<string> {
  const creds = await loadCredentials();
  if (!creds) throw new Error("Not paired");
  return `${creds.lan_url}/api/thumbnail/${id}?token=${creds.token}`;
}

export async function streamUrl(id: number): Promise<string> {
  const creds = await loadCredentials();
  if (!creds) throw new Error("Not paired");
  return `${creds.lan_url}/api/stream/${id}?token=${creds.token}`;
}

export async function movieThumbnailUrl(id: number): Promise<string> {
  const creds = await loadCredentials();
  if (!creds) throw new Error("Not paired");
  return `${creds.lan_url}/api/movies/thumbnail/${id}?token=${creds.token}`;
}

export async function movieStreamUrl(id: number): Promise<string> {
  const creds = await loadCredentials();
  if (!creds) throw new Error("Not paired");
  return `${creds.lan_url}/api/movies/stream/${id}?token=${creds.token}`;
}
