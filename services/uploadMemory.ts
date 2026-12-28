import * as FileSystem from "expo-file-system/legacy";

// What this phone has already dealt with: photo id → its modification time then.
// Without it, a photo deleted on the PC would be uploaded again at the next start.
export type UploadMemory = Record<string, number>;

const PATH = `${FileSystem.documentDirectory}harbor-uploads.json`;

export async function loadUploadMemory(): Promise<UploadMemory> {
  try {
    return JSON.parse(await FileSystem.readAsStringAsync(PATH));
  } catch {
    // Nothing saved yet. If the file was damaged, Harbor still recognises what it has.
    return {};
  }
}

export async function saveUploadMemory(memory: UploadMemory): Promise<void> {
  const tmp = `${PATH}.tmp`;
  await FileSystem.writeAsStringAsync(tmp, JSON.stringify(memory));
  await FileSystem.moveAsync({ from: tmp, to: PATH });
}

export async function clearUploadMemory(): Promise<void> {
  await FileSystem.deleteAsync(PATH, { idempotent: true });
}
