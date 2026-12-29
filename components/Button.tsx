import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import Icon, { type IconName } from "@/components/Icon";
import { colors } from "@/services/theme";

// A round or pill-shaped glass button that floats over photos.
export function GlassButton({
  icon,
  label,
  accessibilityLabel,
  onPress,
}: {
  icon?: IconName;
  label?: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [styles.glass, label ? styles.pill : styles.round, pressed && styles.pressed]}
    >
      <BlurView intensity={50} tint="systemThinMaterialDark" style={StyleSheet.absoluteFill} />
      {icon && <Icon name={icon} size={17} weight="semibold" />}
      {label && <Text style={styles.glassLabel}>{label}</Text>}
    </Pressable>
  );
}

// An icon in a toolbar.
export function BarButton({
  icon,
  label,
  color = colors.text,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  color?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.bar, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Icon name={icon} size={23} color={color} />
    </Pressable>
  );
}

// The main action on a screen.
export function PrimaryButton({
  children,
  onPress,
  style,
}: {
  children: ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.primary, pressed && styles.pressed, style]}
    >
      <Text style={styles.primaryLabel}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  glass: {
    height: 36,
    borderRadius: 18,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.separator,
  },
  round: { width: 36 },
  pill: { paddingHorizontal: 15 },
  glassLabel: { color: colors.text, fontSize: 15, fontWeight: "600" },
  bar: { width: 48, height: 44, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 15, paddingHorizontal: 24, alignItems: "center" },
  primaryLabel: { color: colors.text, fontWeight: "600", fontSize: 17 },
  pressed: { opacity: 0.55 },
  disabled: { opacity: 0.3 },
});
