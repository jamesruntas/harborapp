import type { ColorValue, StyleProp, ViewStyle } from "react-native";
import { SymbolView, type SymbolViewProps, type SymbolWeight } from "expo-symbols";
import { colors } from "@/services/theme";

// Apple's own icons, with the closest Material one elsewhere.
const NAMES = {
  photos: { ios: "photo.on.rectangle.angled", web: "photo_library" },
  movies: { ios: "film", web: "movie" },
  upload: { ios: "arrow.up.circle", web: "arrow_circle_up" },
  close: { ios: "xmark", web: "close" },
  back: { ios: "chevron.left", web: "chevron_left" },
  save: { ios: "square.and.arrow.down", web: "download" },
  trash: { ios: "trash", web: "delete" },
  play: { ios: "play.fill", web: "play_arrow" },
  pause: { ios: "pause.fill", web: "pause" },
  muted: { ios: "speaker.slash.fill", web: "volume_off" },
  sound: { ios: "speaker.wave.2.fill", web: "volume_up" },
  check: { ios: "checkmark", web: "check" },
  done: { ios: "checkmark.circle.fill", web: "check_circle" },
  problem: { ios: "exclamationmark.triangle.fill", web: "warning" },
  offline: { ios: "wifi.slash", web: "wifi_off" },
  scan: { ios: "qrcode.viewfinder", web: "qr_code_scanner" },
  handle: { ios: "chevron.up.chevron.down", web: "unfold_more" },
  albums: { ios: "rectangle.stack", web: "photo_album" },
  addToAlbum: { ios: "rectangle.stack.badge.plus", web: "add_to_photos" },
  takeOut: { ios: "rectangle.stack.badge.minus", web: "remove_circle" },
  favorite: { ios: "heart.fill", web: "favorite" },
  notFavorite: { ios: "heart", web: "favorite_border" },
  add: { ios: "plus", web: "add" },
  more: { ios: "ellipsis", web: "more_horiz" },
  locked: { ios: "lock.fill", web: "lock" },
} as const satisfies Record<string, Extract<SymbolViewProps["name"], object>>;

export type IconName = keyof typeof NAMES;

type Props = {
  name: IconName;
  size?: number;
  color?: ColorValue;
  weight?: SymbolWeight;
  style?: StyleProp<ViewStyle>;
};

export default function Icon({ name, size = 22, color = colors.text, weight, style }: Props) {
  return <SymbolView name={NAMES[name]} size={size} tintColor={color} weight={weight} style={[{ width: size, height: size }, style]} />;
}
