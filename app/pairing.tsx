import { useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassButton, PrimaryButton } from "@/components/Button";
import Icon from "@/components/Icon";
import {
  findServer,
  saveCredentials,
  PairingData,
  UnauthorizedError,
} from "@/services/HarborClient";
import { reloadLibrary } from "@/services/library";
import { colors } from "@/services/theme";
import { startUploads } from "@/services/uploader";

type Mode = "qr" | "manual";

export default function PairingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<Mode>("qr");
  // The camera reports the same code many times a second, also before the screen is drawn
  // again. It counts once, until the message about it is closed.
  const scanning = useRef(true);
  const [loading, setLoading] = useState(false);

  // Manual entry fields
  const [lanUrl, setLanUrl] = useState("");
  const [tailscaleUrl, setTailscaleUrl] = useState("");
  const [token, setToken] = useState("");

  const scanAgain = { text: "OK", onPress: () => { scanning.current = true; } };

  async function handlePairing(data: PairingData) {
    setLoading(true);
    try {
      const access = await findServer(data);
      const same = await saveCredentials(data, access);
      void reloadLibrary(same);
      void startUploads();
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)");
    } catch (e) {
      if (e instanceof UnauthorizedError) {
        Alert.alert("Wrong token", "Harbor didn't accept that API token. Copy it again from Settings on your PC.", [scanAgain]);
      } else {
        Alert.alert(
          "Can't reach Harbor",
          "Check that Harbor is open on your PC and that both devices are on the same Wi-Fi or both connected to Tailscale.",
          [scanAgain]
        );
      }
    } finally {
      setLoading(false);
    }
  }

  function handleQrScan({ data }: { data: string }) {
    if (!scanning.current) return;
    scanning.current = false;
    try {
      const parsed: PairingData = JSON.parse(data);
      if (!parsed.lan_url || !parsed.token) throw new Error("Invalid QR");
      handlePairing(parsed);
    } catch {
      Alert.alert("Invalid QR code", "This doesn't look like a Harbor pairing code.", [
        { ...scanAgain, text: "Try again" },
      ]);
    }
  }

  function handleManualSubmit() {
    if (!lanUrl.trim() || !token.trim()) {
      Alert.alert("Missing fields", "The address at home and the token are required.");
      return;
    }
    handlePairing({
      lan_url: lanUrl.trim().replace(/\/$/, ""),
      tailscale_url: tailscaleUrl.trim().replace(/\/$/, ""),
      token: token.trim(),
    });
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.loadingText}>Connecting to Harbor...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Icon name="photos" size={56} color={colors.accent} />
        <Text style={styles.title}>Harbor</Text>
        <Text style={styles.subtitle}>Your photos, on your own PC</Text>
      </View>
      {router.canGoBack() && (
        <View style={[styles.back, { top: insets.top + 8 }]}>
          <GlassButton icon="close" accessibilityLabel="Close" onPress={() => router.back()} />
        </View>
      )}

      <View style={styles.modeToggle}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === "qr" && styles.modeBtnActive]}
          onPress={() => setMode("qr")}
        >
          <Text style={[styles.modeBtnText, mode === "qr" && styles.modeBtnTextActive]}>
            Scan QR
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === "manual" && styles.modeBtnActive]}
          onPress={() => setMode("manual")}
        >
          <Text style={[styles.modeBtnText, mode === "manual" && styles.modeBtnTextActive]}>
            Manual
          </Text>
        </TouchableOpacity>
      </View>

      {mode === "qr" ? (
        <View style={styles.qrContainer}>
          {!permission?.granted ? (
            <View style={styles.centered}>
              <Text style={styles.permText}>Camera access is needed to scan the QR code.</Text>
              <PrimaryButton style={styles.primary} onPress={requestPermission}>Allow Camera</PrimaryButton>
            </View>
          ) : (
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={handleQrScan}
            />
          )}
          <Text style={styles.hint}>
            Open Harbor on your PC, go to Settings, and scan the QR code shown there.
          </Text>
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.manualContainer}
        >
          <Text style={styles.label}>Address at home</Text>
          <TextInput
            style={styles.input}
            value={lanUrl}
            onChangeText={setLanUrl}
            placeholder="http://192.168.1.x:4242"
            placeholderTextColor={colors.tertiary}
            autoCapitalize="none"
            keyboardType="url"
          />
          <Text style={styles.label}>Address through Tailscale (optional)</Text>
          <TextInput
            style={styles.input}
            value={tailscaleUrl}
            onChangeText={setTailscaleUrl}
            placeholder="http://100.x.x.x:4242"
            placeholderTextColor={colors.tertiary}
            autoCapitalize="none"
            keyboardType="url"
          />
          <Text style={styles.label}>API Token</Text>
          <TextInput
            style={styles.input}
            value={token}
            onChangeText={setToken}
            placeholder="Paste token from Harbor Settings"
            placeholderTextColor={colors.tertiary}
            autoCapitalize="none"
            secureTextEntry
          />
          <PrimaryButton style={styles.primary} onPress={handleManualSubmit}>Connect</PrimaryButton>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  header: { paddingTop: 84, gap: 4, paddingBottom: 24, alignItems: "center" },
  back: { position: "absolute", left: 16 },
  title: { fontSize: 34, fontWeight: "700", marginTop: 8, color: colors.text },
  subtitle: { fontSize: 16, color: colors.secondary, marginTop: 4 },
  modeToggle: {
    flexDirection: "row",
    marginHorizontal: 24,
    marginBottom: 24,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 4,
  },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center" },
  modeBtnActive: { backgroundColor: "#636366" },
  modeBtnText: { color: colors.secondary, fontWeight: "600" },
  modeBtnTextActive: { color: colors.text },
  qrContainer: { flex: 1, paddingHorizontal: 24 },
  camera: { flex: 1, borderRadius: 26, overflow: "hidden" },
  hint: { color: colors.secondary, textAlign: "center", marginTop: 16, marginBottom: 24, fontSize: 14 },
  permText: { color: colors.text, textAlign: "center", marginBottom: 16, fontSize: 15 },
  manualContainer: { flex: 1, paddingHorizontal: 24 },
  label: { color: colors.secondary, fontSize: 13, marginBottom: 4, marginTop: 16 },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
  },
  primary: { marginTop: 24 },
  loadingText: { color: colors.secondary, marginTop: 12 },
});
