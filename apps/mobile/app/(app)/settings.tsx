import { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useApp } from "@/context/AppContext";
import { Field, GhostButton, Muted, PrimaryButton, Screen } from "@/components/ui";
import { getOpenRouterKey, setOpenRouterKey } from "@/lib/openRouterKey";
import { colors } from "@/theme/colors";

export default function SettingsScreen() {
  const { auth, notes } = useApp();
  const router = useRouter();
  const [apiKey, setApiKey] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [hasKey, setHasKey] = useState(false);

  useEffect(() => {
    void getOpenRouterKey().then((key) => {
      setHasKey(Boolean(key));
      setApiKey(key ?? "");
    });
  }, []);

  const signOut = () => {
    Alert.alert("Sign out?", "You can sign back in anytime.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: () => {
          void auth.logout().then(() => router.replace("/login"));
        },
      },
    ]);
  };

  const saveKey = async () => {
    setSavingKey(true);
    try {
      await setOpenRouterKey(apiKey);
      setHasKey(Boolean(apiKey.trim()));
      Alert.alert("Saved", "OpenRouter API key updated on this device.");
    } finally {
      setSavingKey(false);
    }
  };

  return (
    <Screen scroll keyboardOffset={88} style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.label}>Account</Text>
        <Text style={styles.value}>{auth.user?.email ?? "Signed in"}</Text>
        <Muted>
          {notes.notes.length} notes · {notes.folders.length} folders synced with
          desktop
        </Muted>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>OpenRouter</Text>
        <Muted>
          Used for voice transcription and note structuring. Stored only on this
          device{hasKey ? " (key saved)." : "."}
        </Muted>
        <Field
          value={apiKey}
          onChangeText={setApiKey}
          placeholder="sk-or-…"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <PrimaryButton
          label={hasKey ? "Update API key" : "Save API key"}
          onPress={() => void saveKey()}
          loading={savingKey}
        />
        {hasKey ? (
          <GhostButton
            label="Clear API key"
            danger
            onPress={() => {
              setApiKey("");
              void setOpenRouterKey(null).then(() => setHasKey(false));
            }}
          />
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>About</Text>
        <Text style={styles.value}>My Notes</Text>
        <Muted>
          Mobile: notes, folders, search, habits, and voice transcripts synced with
          desktop.
        </Muted>
      </View>

      <PrimaryButton label="Sign out" onPress={signOut} />
      <GhostButton label="Back to notes" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    padding: 20,
    gap: 16,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  label: {
    color: colors.inkMuted,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.7,
    fontWeight: "600",
  },
  value: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: "600",
  },
});
