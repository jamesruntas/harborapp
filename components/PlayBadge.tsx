import { StyleSheet, View } from "react-native";
import Icon from "@/components/Icon";

// The play button in the middle of a video's picture. It fills a positioned parent.
export default function PlayBadge({ size }: { size: number }) {
  return (
    <View style={styles.middle} pointerEvents="none">
      <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]}>
        {/* A triangle looks centered when it is a little to the right. */}
        <Icon name="play" size={size * 0.46} style={{ marginLeft: size * 0.06 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  circle: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.5)",
  },
});
