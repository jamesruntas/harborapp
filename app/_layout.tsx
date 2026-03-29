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
    if (!paired && !inPairing) router.replace("/pairing");
    if (paired && inPairing) router.replace("/(tabs)/");
  }, [ready, paired, segments]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="pairing" />
    </Stack>
  );
}
