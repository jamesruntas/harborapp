import { Tabs } from "expo-router";
import { Text } from "react-native";

function Icon({ emoji }: { emoji: string }) {
  return <Text style={{ fontSize: 22 }}>{emoji}</Text>;
}

export default function TabLayout() {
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
          tabBarIcon: () => <Icon emoji="⬆️" />,
        }}
      />
    </Tabs>
  );
}
