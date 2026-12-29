import { StyleSheet, StyleProp, Text, View, ViewStyle } from "react-native";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { MediaSource } from "@/services/HarborClient";
import { colors } from "@/services/theme";

type Props = {
  source: MediaSource;
  style?: StyleProp<ViewStyle>;
};

// Plays a video from the server as soon as it is shown.
export default function VideoPlayer({ source, style }: Props) {
  const player = useVideoPlayer(source, (p) => p.play());
  const { status } = useEvent(player, "statusChange", { status: player.status });

  if (status === "error") {
    return (
      <View style={[style, styles.error]}>
        <Text style={styles.errorText}>
          This video can't be played. iPhone doesn't support some formats, such as MKV.
        </Text>
      </View>
    );
  }
  return <VideoView player={player} style={style} nativeControls contentFit="contain" />;
}

const styles = StyleSheet.create({
  error: { justifyContent: "center", padding: 24 },
  errorText: { color: colors.secondary, textAlign: "center", fontSize: 15 },
});
