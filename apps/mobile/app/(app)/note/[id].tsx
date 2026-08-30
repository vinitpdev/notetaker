import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import type { NoteContent } from "@notetaker/shared";
import { useApp } from "@/context/AppContext";
import { NoteBodyEditor } from "@/components/NoteBodyEditor";
import { colors } from "@/theme/colors";

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { notes } = useApp();
  const router = useRouter();
  const navigation = useNavigation();

  const note = useMemo(
    () => notes.notes.find((n) => n.id === id) ?? null,
    [notes.notes, id],
  );
  const [title, setTitle] = useState(note?.title ?? "");

  useEffect(() => {
    setTitle(note?.title ?? "");
  }, [note?.id, note?.title]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: title.trim() || "Untitled",
      headerRight: () => (
        <Pressable
          onPress={() => {
            if (!note) return;
            Alert.alert(
              "Delete note?",
              `Delete “${note.title || "Untitled"}”? This cannot be undone.`,
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Delete",
                  style: "destructive",
                  onPress: () => {
                    void notes.remove(note.id).then(() => router.back());
                  },
                },
              ],
            );
          }}
        >
          <Text style={styles.delete}>Delete</Text>
        </Pressable>
      ),
    });
  }, [navigation, note, notes, router, title]);

  if (!note) {
    return (
      <View style={styles.screen}>
        <Text style={styles.missing}>Note not found.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <TextInput
        value={title}
        onChangeText={(value) => {
          setTitle(value);
          notes.persist(note.id, { title: value });
        }}
        placeholder="Untitled"
        placeholderTextColor={colors.inkMuted}
        style={styles.title}
      />
      <Text style={styles.saveHint}>
        {notes.saving ? "Saving…" : "Synced with desktop"}
      </Text>
      <NoteBodyEditor
        content={note.content}
        onChange={(content: NoteContent) => {
          notes.persist(note.id, { content });
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  title: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  saveHint: {
    color: colors.inkMuted,
    fontSize: 12,
    marginBottom: 12,
  },
  missing: {
    color: colors.inkMuted,
    textAlign: "center",
    marginTop: 48,
  },
  delete: {
    color: colors.danger,
    fontWeight: "600",
    fontSize: 15,
    paddingHorizontal: 4,
  },
});
