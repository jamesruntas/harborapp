import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useEvent } from "expo";
import type { VideoPlayer } from "expo-video";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { BarButton } from "@/components/Button";
import { sound } from "@/services/sound";
import { colors } from "@/services/theme";

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(s / 60);
  const rest = String(s % 60).padStart(2, "0");
  return minutes < 60 ? `${minutes}:${rest}` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${rest}`;
};

export default function VideoControls({ player }: { player: VideoPlayer }) {
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  const time = useEvent(player, "timeUpdate");
  const withSound = sound.use((s) => s);
  const [width, setWidth] = useState(1);
  const [seeking, setSeeking] = useState<number | null>(null); // 0 to 1

  useEffect(() => {
    player.muted = !withSound;
  }, [player, withSound]);

  const duration = player.duration || 0;
  const now = seeking !== null ? seeking * duration : (time?.currentTime ?? player.currentTime);
  const fraction = duration > 0 ? Math.min(1, now / duration) : 0;

  function togglePlaying() {
    if (isPlaying) return player.pause();
    if (duration > 0 && player.currentTime >= duration - 0.2) player.currentTime = 0;
    player.play();
  }

  const seek = useMemo(() => {
    const at = (x: number) => Math.max(0, Math.min(1, x / width));
    const move = (x: number) => {
      setSeeking(at(x));
      if (player.duration > 0) player.currentTime = at(x) * player.duration;
    };
    const stop = () => setSeeking(null);
    return Gesture.Pan()
      .minDistance(0)
      .onStart((e) => runOnJS(move)(e.x))
      .onUpdate((e) => runOnJS(move)(e.x))
      .onFinalize(() => runOnJS(stop)());
  }, [player, width]);

  return (
    <View style={styles.row}>
      <BarButton icon={isPlaying ? "pause" : "play"} label={isPlaying ? "Pause" : "Play"} onPress={togglePlaying} />
      <Text style={styles.time}>{clock(now)}</Text>
      <GestureDetector gesture={seek}>
        <View
          style={styles.touch}
          onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Position"
          accessibilityValue={{ text: `${clock(now)} of ${clock(duration)}` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => player.seekBy(e.nativeEvent.actionName === "increment" ? 10 : -10)}
        >
          <View style={[styles.track, seeking !== null && styles.thick]}>
            <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
          </View>
        </View>
      </GestureDetector>
      <Text style={styles.time}>{clock(duration)}</Text>
      <BarButton icon={withSound ? "sound" : "muted"} label={withSound ? "Turn sound off" : "Turn sound on"} onPress={() => sound.set(!withSound)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14 },
  time: { color: colors.text, fontSize: 12, fontVariant: ["tabular-nums"], minWidth: 34, textAlign: "center" },
  touch: { flex: 1, height: 44, justifyContent: "center", marginHorizontal: 8 },
  track: { height: 4, borderRadius: 4, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.3)" },
  thick: { height: 8 },
  fill: { height: "100%", backgroundColor: colors.text },
});
