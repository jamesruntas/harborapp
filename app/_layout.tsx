import { useEffect, useState } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { loadCredentials } from "@/services/HarborClient";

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
    if (paired && inPairing) router.replace("/(tabs)");
    if (!paired && !inPairing) {
      // The pairing screen may have just saved credentials, so check again.
      loadCredentials().then((creds) => {
        if (creds) setPaired(true);
        else router.replace("/pairing");
      });
    }
  }, [ready, paired, segments]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="pairing" />
    </Stack>
  );
}
