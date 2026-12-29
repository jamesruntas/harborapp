import { StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/services/theme";

export default function ScreenTitle({ children }: { children: string }) {
  const insets = useSafeAreaInsets();
  return (
    <Text accessibilityRole="header" style={[styles.title, { marginTop: insets.top + 6 }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 34, fontWeight: "700", letterSpacing: 0.3, paddingHorizontal: 16, paddingBottom: 12 },
});
