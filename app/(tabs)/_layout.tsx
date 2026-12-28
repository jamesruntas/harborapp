import { useEffect } from "react";
import { Tabs } from "expo-router";
import { Text } from "react-native";
import { uploadWhileOpen, useUploadsLeft } from "@/services/uploader";

function Icon({ emoji }: { emoji: string }) {
  return <Text style={{ fontSize: 22 }}>{emoji}</Text>;
}

export default function TabLayout() {
  // The tabs only show once the phone is paired.
  useEffect(uploadWhileOpen, []);
  const left = useUploadsLeft();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: "#000", borderTopColor: "#1c1c1e" },
        tabBarActiveTintColor: "#007AFF",
        tabBarInactiveTintColor: "#555",
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Photos",
          tabBarIcon: ({ focused }) => <Icon emoji={focused ? "🖼️" : "🖼️"} />,
        }}
      />
      <Tabs.Screen
        name="movies"
        options={{
          title: "Movies",
          tabBarIcon: () => <Icon emoji="🎬" />,
        }}
      />
      <Tabs.Screen
        name="upload"
        options={{
          title: "Upload",
          tabBarBadge: left > 0 ? left : undefined,
          tabBarIcon: () => <Icon emoji="⬆️" />,
        }}
      />
    </Tabs>
  );
}
