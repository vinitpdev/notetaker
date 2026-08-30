import { useEffect, useState } from "react";
import {
  Alert,
  Keyboard,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { Redirect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "@/context/AppContext";
import { Field, GhostButton, Muted, PrimaryButton, Screen, Title } from "@/components/ui";

export default function LoginScreen() {
  const { auth } = useApp();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (auth.user) {
    return <Redirect href="/(app)" />;
  }

  const submit = async () => {
    if (!email.trim() || !password) {
      Alert.alert("Missing fields", "Enter email and password.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") await auth.login(email.trim(), password);
      else await auth.register(email.trim(), password);
      router.replace("/(app)");
    } catch {
      // error already stored on auth
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      scroll
      keyboardOffset={Platform.OS === "ios" ? 64 : 0}
      style={{
        paddingTop: keyboardOpen ? 16 : insets.top + 24,
        paddingHorizontal: 24,
        paddingBottom: 32,
        justifyContent: keyboardOpen ? "flex-start" : "center",
        gap: 28,
      }}
    >
      <View style={styles.hero}>
        <Title>My Notes</Title>
        <Muted>
          {auth.firebaseReady
            ? "Sign in with the same account you use on desktop."
            : "Firebase is not configured. Add EXPO_PUBLIC_FIREBASE_* keys to apps/mobile/.env."}
        </Muted>
      </View>

      {auth.firebaseReady && (
        <View style={styles.form}>
          <Field
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder="Email"
            value={email}
            onChangeText={setEmail}
            returnKeyType="next"
            textContentType="emailAddress"
            autoComplete="email"
          />
          <Field
            secureTextEntry
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            returnKeyType="done"
            textContentType={mode === "login" ? "password" : "newPassword"}
            autoComplete={mode === "login" ? "password" : "password-new"}
            onSubmitEditing={() => void submit()}
          />
          {auth.error ? <Muted>{auth.error}</Muted> : null}
          <PrimaryButton
            label={mode === "login" ? "Sign in" : "Create account"}
            onPress={() => void submit()}
            loading={busy}
            disabled={!auth.firebaseReady}
          />
          <GhostButton
            label={
              mode === "login"
                ? "Need an account? Register"
                : "Have an account? Sign in"
            }
            onPress={() => {
              auth.setError(null);
              setMode((m) => (m === "login" ? "register" : "login"));
            }}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 10 },
  form: { gap: 12 },
});
