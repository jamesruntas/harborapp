import { useState } from "react";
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
import {
  findServer,
  saveCredentials,
  PairingData,
  UnauthorizedError,
} from "@/services/HarborClient";

type Mode = "qr" | "manual";

export default function PairingScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<Mode>("qr");
  const [scanned, setScanned] = useState(false);
  const [loading, setLoading] = useState(false);

  // Manual entry fields
  const [lanUrl, setLanUrl] = useState("");
  const [tailscaleUrl, setTailscaleUrl] = useState("");
  const [token, setToken] = useState("");

  async function handlePairing(data: PairingData) {
    setLoading(true);
    try {
      await findServer(data);
      await saveCredentials(data);
      router.replace("/(tabs)");
    } catch (e) {
      if (e instanceof UnauthorizedError) {
        Alert.alert("Wrong token", "Harbor didn't accept that API token. Copy it again from Settings on your PC.");
      } else {
        Alert.alert(
          "Can't reach Harbor",
          "Check that Harbor is open on your PC and that both devices are on the same Wi-Fi."
        );
      }
      setScanned(false);
    } finally {
      setLoading(false);
    }
  }

  function handleQrScan({ data }: { data: string }) {
    if (scanned || loading) return;
    setScanned(true);
    try {
      const parsed: PairingData = JSON.parse(data);
      if (!parsed.lan_url || !parsed.token) throw new Error("Invalid QR");
      handlePairing(parsed);
    } catch {
      Alert.alert("Invalid QR code", "This doesn't look like a Harbor pairing code.", [
        { text: "Try again", onPress: () => setScanned(false) },
      ]);
    }
  }

  function handleManualSubmit() {
    if (!lanUrl.trim() || !token.trim()) {
      Alert.alert("Missing fields", "Server URL and token are required.");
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
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={styles.loadingText}>Connecting to Harbor...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Harbor</Text>
        <Text style={styles.subtitle}>Connect to your server</Text>
      </View>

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
              <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
                <Text style={styles.primaryBtnText}>Allow Camera</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={scanned ? undefined : handleQrScan}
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
          <Text style={styles.label}>Server URL (LAN)</Text>
          <TextInput
            style={styles.input}
            value={lanUrl}
            onChangeText={setLanUrl}
            placeholder="http://192.168.1.x:4242"
            autoCapitalize="none"
            keyboardType="url"
          />
          <Text style={styles.label}>Server URL (Tailscale) — optional</Text>
          <TextInput
            style={styles.input}
            value={tailscaleUrl}
            onChangeText={setTailscaleUrl}
            placeholder="http://harbor"
            autoCapitalize="none"
            keyboardType="url"
          />
          <Text style={styles.label}>API Token</Text>
          <TextInput
            style={styles.input}
            value={token}
            onChangeText={setToken}
            placeholder="Paste token from Harbor Settings"
            autoCapitalize="none"
            secureTextEntry
          />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleManualSubmit}>
            <Text style={styles.primaryBtnText}>Connect</Text>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  centered: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  header: { paddingTop: 80, paddingBottom: 24, alignItems: "center" },
  title: { fontSize: 32, fontWeight: "700", color: "#fff" },
  subtitle: { fontSize: 16, color: "#888", marginTop: 4 },
  modeToggle: {
    flexDirection: "row",
    marginHorizontal: 24,
    marginBottom: 24,
    backgroundColor: "#1c1c1e",
    borderRadius: 10,
    padding: 4,
  },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center" },
  modeBtnActive: { backgroundColor: "#2c2c2e" },
  modeBtnText: { color: "#888", fontWeight: "600" },
  modeBtnTextActive: { color: "#fff" },
  qrContainer: { flex: 1, paddingHorizontal: 24 },
  camera: { flex: 1, borderRadius: 16, overflow: "hidden" },
  hint: { color: "#888", textAlign: "center", marginTop: 16, marginBottom: 24, fontSize: 14 },
  permText: { color: "#fff", textAlign: "center", marginBottom: 16, fontSize: 15 },
  manualContainer: { flex: 1, paddingHorizontal: 24 },
  label: { color: "#888", fontSize: 13, marginBottom: 4, marginTop: 16 },
  input: {
    backgroundColor: "#1c1c1e",
    color: "#fff",
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
  },
  primaryBtn: {
    backgroundColor: "#007AFF",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
    marginTop: 24,
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  loadingText: { color: "#888", marginTop: 12 },
});
