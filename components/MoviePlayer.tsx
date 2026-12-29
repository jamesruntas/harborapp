import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, StyleSheet, Text, View } from "react-native";
import { useEvent, useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassButton } from "@/components/Button";
import Message from "@/components/Message";
import { prepareVideo } from "@/services/HarborClient";
import { colors } from "@/services/theme";

export type Playing = { id: number; title: string; show: string };

// Plays a movie or episode over the whole screen, once Harbor has it ready for iPhone.
export default function MoviePlayer({ playing, onClose }: { playing: Playing; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setUri(null);
    setError("");
    prepareVideo(playing.id, () => cancelled)
      .then((address) => {
        if (!cancelled) setUri(address);
      })
      .catch((e: any) => {
        if (!cancelled) setError(e?.message === "Server unreachable" ? "Can't reach Harbor. Is it open on your PC?" : (e?.message ?? String(e)));
      });
    return () => {
      cancelled = true;
    };
  }, [playing.id, attempt]);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
          <GlassButton icon="close" accessibilityLabel="Close" onPress={onClose} />
          <View style={styles.titles}>
            <Text style={styles.title} numberOfLines={1}>
              {playing.title}
            </Text>
            {playing.show !== playing.title && (
              <Text style={styles.show} numberOfLines={1}>
                {playing.show}
              </Text>
            )}
          </View>
          <View style={styles.balance} />
        </View>
        {error ? (
          <Message icon="problem" title="Can't Play This" detail={error} action="Try Again" onAction={() => setAttempt(attempt + 1)} />
        ) : uri ? (
          <Player key={uri + attempt} uri={uri} onError={setError} />
        ) : (
          <View style={styles.waiting}>
            <ActivityIndicator size="large" color={colors.text} />
            <Text style={styles.show}>Getting it ready…</Text>
          </View>
        )}
      </View>
    </Modal>
  );
}

function Player({ uri, onError }: { uri: string; onError: (message: string) => void }) {
  const player = useVideoPlayer(uri, (p) => p.play());
  const { status, error } = useEvent(player, "statusChange", { status: player.status });
  // Subtitles are off until chosen in the player's own menu.
  useEventListener(player, "sourceLoad", () => {
    player.subtitleTrack = null;
  });
  useEffect(() => {
    if (status === "error") onError(error?.message || "The video stopped. Is Harbor still open on your PC?");
  }, [status]);
  return (
    <VideoView
      player={player}
      style={styles.container}
      nativeControls
      contentFit="contain"
      allowsPictureInPicture
      fullscreenOptions={{ enable: true, orientation: "landscape" }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 10, gap: 12 },
  titles: { flex: 1, alignItems: "center" },
  title: { color: colors.text, fontSize: 16, fontWeight: "600" },
  show: { color: colors.secondary, fontSize: 13 },
  balance: { width: 36 },
  waiting: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
});
