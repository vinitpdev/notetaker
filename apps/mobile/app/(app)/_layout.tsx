import { Redirect, Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useApp } from "@/context/AppContext";
import { colors } from "@/theme/colors";

export default function AppLayout() {
  const { auth } = useApp();

  if (auth.loading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.bg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!auth.user) {
    return <Redirect href="/login" />;
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontWeight: "600" },
        contentStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ title: "My Notes" }} />
      <Stack.Screen name="habits" options={{ title: "Habits" }} />
      <Stack.Screen name="voice" options={{ title: "Voice" }} />
      <Stack.Screen name="search" options={{ title: "Search" }} />
      <Stack.Screen name="settings" options={{ title: "Settings" }} />
      <Stack.Screen name="note/[id]" options={{ title: "Note" }} />
      <Stack.Screen name="folder/[id]" options={{ title: "Folder" }} />
    </Stack>
  );
}
