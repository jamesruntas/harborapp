import * as FileSystem from "expo-file-system/legacy";

// What this phone has already dealt with: photo id → its modification time then.
// Without it, a photo deleted on the PC would be uploaded again at the next start, and
// one saved from Harbor would be sent straight back.
export type UploadMemory = Record<string, number>;

const PATH = `${FileSystem.documentDirectory}harbor-uploads.json`;

// Uploading and saving to the phone both change it, so they share one copy.
let memory: Promise<UploadMemory> | null = null;

export function loadUploadMemory(): Promise<UploadMemory> {
  memory ??= FileSystem.readAsStringAsync(PATH)
    .then((text) => JSON.parse(text) as UploadMemory)
    // Nothing saved yet. If the file was damaged, Harbor still recognises what it has.
    .catch(() => ({}));
  return memory;
}

let writing: Promise<unknown> = Promise.resolve();

// Writes one at a time, each to a temporary file first, so it is never half written.
export function saveUploadMemory(): Promise<void> {
  const write = async () => {
    const tmp = `${PATH}.tmp`;
    await FileSystem.writeAsStringAsync(tmp, JSON.stringify(await loadUploadMemory()));
    await FileSystem.moveAsync({ from: tmp, to: PATH });
  };
  const result = writing.then(write, write);
  writing = result.catch(() => {});
  return result;
}

export async function clearUploadMemory(): Promise<void> {
  const current = await loadUploadMemory();
  for (const id of Object.keys(current)) delete current[id];
  await saveUploadMemory();
}

// ── Access to the phone's photo library, one at a time ──────────────────────

let library: Promise<unknown> = Promise.resolve();

// Adding a photo and remembering it must happen together: if the uploader listed the
// photo library in between, it would take a photo saved from Harbor for a new one.
export function withPhoneLibrary<T>(work: () => Promise<T>): Promise<T> {
  const result = library.then(work, work);
  library = result.catch(() => {});
  return result;
}
