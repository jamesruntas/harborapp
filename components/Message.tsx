import { StyleSheet, Text, View } from "react-native";
import Icon, { type IconName } from "@/components/Icon";
import { PrimaryButton } from "@/components/Button";
import { colors } from "@/services/theme";

// Fills a screen that has nothing else to show.
export default function Message({
  icon,
  title,
  detail,
  action,
  onAction,
}: {
  icon: IconName;
  title: string;
  detail?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.container}>
      <Icon name={icon} size={52} color={colors.tertiary} />
      <Text style={styles.title}>{title}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      {action && onAction ? (
        <PrimaryButton onPress={onAction} style={styles.action}>
          {action}
        </PrimaryButton>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40, gap: 8 },
  title: { color: colors.text, fontSize: 21, fontWeight: "700", textAlign: "center", marginTop: 12 },
  detail: { color: colors.secondary, fontSize: 15, lineHeight: 21, textAlign: "center" },
  action: { marginTop: 18, minWidth: 180 },
});
