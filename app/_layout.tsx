import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import AlbumPicker from "@/components/AlbumPicker";
import ToastHost from "@/components/ToastHost";
import ViewerHost from "@/components/Viewer";
import { loadCredentials } from "@/services/HarborClient";
import { colors } from "@/services/theme";

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [paired, setPaired] = useState(false);
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    loadCredentials().then((creds) => {
      setPaired(!!creds);
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const inPairing = segments[0] === "pairing";
    if (!paired && !inPairing) {
      // The pairing screen may have just saved credentials, so check again.
      loadCredentials().then((creds) => {
        if (creds) setPaired(true);
        else router.replace("/pairing");
      });
    }
  }, [ready, paired, segments]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: styles.root }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="pairing" />
        <Stack.Screen name="title/[key]" />
        <Stack.Screen name="album/[key]" />
      </Stack>
      <ViewerHost />
      <AlbumPicker />
      <ToastHost />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
});
