import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import type { MediaSource } from "@/services/HarborClient";
import { sound } from "@/services/sound";
import { colors } from "@/services/theme";

// The video on the page in view. It starts by itself, silent until sound is turned on,
// as in Apple's Photos.
export default function VideoPage({ source, onPlayer }: { source: MediaSource; onPlayer: (player: VideoPlayer | null) => void }) {
  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
    p.muted = !sound.get();
    p.timeUpdateEventInterval = 0.2;
    p.play();
  });
  useEffect(() => {
    onPlayer(player);
    return () => onPlayer(null);
  }, [player]);
  const { status } = useEvent(player, "statusChange", { status: player.status });

  if (status === "error") {
    return (
      <View style={styles.error}>
        <Text style={styles.errorText}>iPhone can't play this video. Some formats, such as MKV, are not supported.</Text>
      </View>
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  error: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", padding: 40, backgroundColor: "rgba(0,0,0,0.6)" },
  errorText: { color: colors.secondary, textAlign: "center", fontSize: 15, lineHeight: 21 },
});
