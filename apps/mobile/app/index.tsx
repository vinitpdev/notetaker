import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useApp } from "@/context/AppContext";
import { colors } from "@/theme/colors";

export default function Index() {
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

  if (!auth.firebaseReady || !auth.user) {
    return <Redirect href="/login" />;
  }

  return <Redirect href="/(app)" />;
}
