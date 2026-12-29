# Harbor for iPhone

The iPhone app for [Harbor](https://github.com/jamesruntas/harbor), a media server that runs on your own Windows PC. Made with Expo (React Native), so it can be built on Windows and runs in Expo Go without a Mac or an Apple Developer account.

## What it does

- **Photos:** the whole library in one grid. Pinch from 2 to 8 columns, grouped by day, month or year.
- **Viewer:** swipe between photos and videos, zoom, and pull down to close.
- **Select:** hold a photo or tap Select, then save to the iPhone, mark as favorites, add to an album or delete. Deleted files go to the PC's Recycle Bin.
- **Albums:** favorites and albums, shared with Harbor on the PC.
- **Upload:** sends new photos and videos to the PC while the app is open, on home Wi-Fi only. It never changes or deletes anything on the phone.
- **Movies & TV:** shows by season, with extras and covers. Harbor makes MKV and AVI files playable on the iPhone.

## Run it

Harbor must be open on the PC, with the iPhone on the same Wi-Fi.

```powershell
npm install
npx expo start
```

Scan the QR code to open the app in Expo Go. The first time, pair it with the code shown in Harbor's Settings on the PC.

After changing packages, stop Expo and start it with `npx expo start --clear`. Otherwise it keeps using the old ones.

## Use it away from home

1. Install Tailscale on the PC and sign in. Restart Harbor.
2. Install Tailscale on the iPhone from the App Store, sign in with the same account, and turn it on.
3. In Harbor's Settings on the PC, scan the **Anywhere** code under Open iPhone App. Expo Go remembers it.

The app uses the home network when it can and Tailscale otherwise. Photos and videos are uploaded only on home Wi-Fi.

## Where things are

| Path | What it is |
|---|---|
| `app/` | The screens: photos, albums, movies, upload and pairing |
| `components/PhotoGrid.tsx` | The grid: scrolling, pinching and selecting |
| `components/Viewer.tsx` | Full-screen photos and videos |
| `app/title/[key].tsx` | A show with its seasons, or a movie |
| `components/MoviePlayer.tsx` | Plays movies and episodes |
| `services/HarborClient.ts` | Every call to the server, described in [API.md](API.md) |
| `services/library.ts` | The list of photos, kept on the phone for when the PC is off |
| `services/albums.ts` | The albums, also kept on the phone |
| `services/uploader.ts` | The upload |
| `services/saveToPhone.ts` | Saving to the iPhone |

## Good to know when changing the code

- **Expo Go** opens only its own SDK version (58 in December 2026) and has a fixed set of native packages. Add packages with `npx expo install`, and check with `npx expo-doctor`.
- **No upload loop:** a photo saved to the iPhone must be recorded as uploaded in the same locked step (`withPhoneLibrary`). Otherwise the app would send it back to the PC.
- **`API.md`** is a copy of the one in the harbor repository. Change both.

## Not done yet

- Uploading in the background, which needs an Apple Developer account
- Continuing a movie or episode where you stopped

## License

[MIT](LICENSE)
