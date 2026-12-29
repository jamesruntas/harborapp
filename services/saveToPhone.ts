import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as MediaLibrary from "expo-media-library/legacy";
import * as FileSystem from "expo-file-system/legacy";
import { getAccess, getDetails, streamSource, type MediaDetails } from "@/services/HarborClient";
import { loadUploadMemory, saveUploadMemory, withPhoneLibrary } from "@/services/uploadMemory";
import { modifiedAt } from "@/services/uploader";

export type SaveResult = {
  saved: number;
  already: number; // on this iPhone before
  failed: { name: string; reason: string }[];
  cancelled: boolean;
};

export class NoPhotoAccess extends Error {}

const FOLDER = `${FileSystem.cacheDirectory}harbor-save/`;
const KEEP_AWAKE_TAG = "harbor-save";
const VIDEO = /\.(mp4|mov|m4v|3gp|avi|mkv|mpg|mpeg|mts|wmv|webm)$/i;

// Saves originals to the iPhone's photo library. Each one is remembered as uploaded, so
// the automatic upload does not send it back. If that were ever lost, Harbor would still
// recognise the contents and not store them twice.
export async function saveToPhone(
  ids: number[],
  onProgress: (done: number, fraction: number) => void,
  cancelled: () => boolean
): Promise<SaveResult> {
  let permission = await MediaLibrary.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await MediaLibrary.requestPermissionsAsync();
  }
  if (!permission.granted) throw new NoPhotoAccess();

  const result: SaveResult = { saved: 0, already: 0, failed: [], cancelled: false };
  await FileSystem.deleteAsync(FOLDER, { idempotent: true }); // left by an interrupted run
  await FileSystem.makeDirectoryAsync(FOLDER, { intermediates: true });
  await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
  try {
    for (let i = 0; i < ids.length; i++) {
      if (cancelled()) {
        result.cancelled = true;
        break;
      }
      onProgress(i, 0);
      let name = "A photo";
      try {
        const details = await getDetails(ids[i]);
        name = phoneName(details.filename);
        if (await isOnPhone(details)) {
          result.already++;
          continue;
        }
        const outcome = await saveOne(details, name, (f) => onProgress(i, f), cancelled);
        if (outcome) result.saved++;
      } catch (e: any) {
        result.failed.push({ name, reason: e?.message ?? String(e) });
      }
    }
    if (cancelled()) result.cancelled = true;
  } finally {
    await deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    await FileSystem.deleteAsync(FOLDER, { idempotent: true }).catch(() => {});
  }
  return result;
}

async function saveOne(
  details: MediaDetails,
  name: string,
  onProgress: (fraction: number) => void,
  cancelled: () => boolean
): Promise<boolean> {
  const { uri, headers } = streamSource(await getAccess(), details.id);
  const path = FOLDER + encodeURIComponent(name);
  const download = FileSystem.createDownloadResumable(uri, path, { headers }, (p) => {
    onProgress(details.size > 0 ? p.totalBytesWritten / details.size : 0);
    if (cancelled()) void download.cancelAsync().catch(() => {});
  });
  const res = await download.downloadAsync();
  if (cancelled()) return false;
  if (!res || res.status !== 200) throw new Error(`Harbor answered with error ${res?.status ?? "none"}`);
  const file = await FileSystem.getInfoAsync(path);
  if (!file.exists || file.size !== details.size) throw new Error("The download was incomplete");

  await withPhoneLibrary(async () => {
    const asset = await MediaLibrary.createAssetAsync(path);
    const memory = await loadUploadMemory();
    memory[asset.id] = modifiedAt(asset);
    await saveUploadMemory();
  });
  await FileSystem.deleteAsync(path, { idempotent: true });
  return true;
}

// The library's own names start with the date: 2025-06-15T120000_IMG_1.heic.
export const phoneName = (filename: string) => filename.replace(/^\d{4}-\d\d-\d\dT\d{6}_(?=.)/, "");

const stem = (name: string) =>
  name
    .toLowerCase()
    .replace(/\.[^.]*$/, "")
    .replace(/_edit$/, "")
    .replace(/_original$/, "");

// Most of the library came from this phone. Saving those again would show them twice.
async function isOnPhone({ filename, taken }: MediaDetails): Promise<boolean> {
  const { assets } = await MediaLibrary.getAssetsAsync({
    mediaType: [VIDEO.test(filename) ? "video" : "photo"],
    createdAfter: taken - 2000,
    createdBefore: taken + 2000,
    first: 100,
  });
  const wanted = stem(phoneName(filename));
  return assets.some((a) => stem(a.filename) === wanted);
}
