import { useEffect } from "react";
import { Tabs } from "expo-router";
import TabBar from "@/components/TabBar";
import { keepLibraryFresh } from "@/services/library";
import { colors } from "@/services/theme";
import { uploadWhileOpen, useUploadsLeft } from "@/services/uploader";

export default function TabLayout() {
  // The tabs only show once the phone is paired.
  useEffect(uploadWhileOpen, []);
  useEffect(keepLibraryFresh, []);
  const left = useUploadsLeft();

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
    >
      <Tabs.Screen name="index" options={{ title: "Photos" }} />
      <Tabs.Screen name="albums" options={{ title: "Albums" }} />
      <Tabs.Screen name="movies" options={{ title: "Movies & TV" }} />
      <Tabs.Screen name="upload" options={{ title: "Upload", tabBarBadge: left > 0 ? left : undefined }} />
    </Tabs>
  );
}
