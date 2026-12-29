import { Alert, Platform } from "react-native";

// Asks for a name, with the iPhone's own dialog. Returns null when cancelled.
export function askName(title: string, action: string, current = ""): Promise<string | null> {
  if (Platform.OS === "web") return Promise.resolve(window.prompt(title, current)); // for trying the app in a browser
  return new Promise((resolve) => {
    Alert.prompt(
      title,
      undefined,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
        { text: action, onPress: (name?: string) => resolve(name ?? "") },
      ],
      "plain-text",
      current
    );
  });
}
