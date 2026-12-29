import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import { watchSource, type Access, type MediaSource } from "@/services/HarborClient";
import { sound } from "@/services/sound";
import { colors } from "@/services/theme";

// The video on the page in view, once Harbor says where to watch it from. Its picture shows
// underneath until then.
export default function VideoPage({ id, access, onPlayer }: { id: number; access: Access; onPlayer: (player: VideoPlayer | null) => void }) {
  const [source, setSource] = useState<MediaSource | null>(null);
  const latest = useRef(access);
  latest.current = access;
  // Not again when only the access is renewed, or the video would start over.
  useEffect(() => {
    let left = false;
    void watchSource(latest.current, id).then((found) => {
      if (!left) setSource(found);
    });
    return () => {
      left = true;
    };
  }, [id, access.baseUrl]);
  return source ? <Playing key={source.uri} source={source} onPlayer={onPlayer} /> : <Loading />;
}

// Only after a moment, so that it doesn't flash by when a video starts at once.
function Loading() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 400);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <View style={styles.loading} pointerEvents="none">
      <ActivityIndicator size="large" color={colors.text} />
    </View>
  );
}

// It starts by itself, silent until sound is turned on, as in Apple's Photos.
function Playing({ source, onPlayer }: { source: MediaSource; onPlayer: (player: VideoPlayer | null) => void }) {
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
      {status === "loading" && <Loading />}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  error: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", padding: 40, backgroundColor: "rgba(0,0,0,0.6)" },
  errorText: { color: colors.secondary, textAlign: "center", fontSize: 15, lineHeight: 21 },
});
