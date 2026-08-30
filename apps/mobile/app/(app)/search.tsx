import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
} from "react-native";
import { useRouter } from "expo-router";
import { folderPath } from "@notetaker/shared";
import { useApp } from "@/context/AppContext";
import { colors } from "@/theme/colors";

export default function SearchScreen() {
  const { notes } = useApp();
  const router = useRouter();

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <TextInput
        autoFocus
        value={notes.search}
        onChangeText={notes.setSearch}
        placeholder="Search all notes…"
        placeholderTextColor={colors.inkMuted}
        style={styles.input}
      />
      <FlatList
        data={notes.searchHits}
        keyExtractor={(item) => item.note.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {notes.search.trim()
              ? `No notes match “${notes.search.trim()}”`
              : "Type to search titles and content."}
          </Text>
        }
        renderItem={({ item }) => {
          const path = folderPath(item.note.folderId, notes.folders);
          return (
            <Pressable
              style={styles.row}
              onPress={() => router.push(`/(app)/note/${item.note.id}`)}
            >
              <Text style={styles.title}>{item.note.title || "Untitled"}</Text>
              {path.length > 0 && (
                <Text style={styles.path}>{path.join(" / ")}</Text>
              )}
              <Text style={styles.snippet} numberOfLines={3}>
                {item.snippet || "Empty note"}
              </Text>
            </Pressable>
          );
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingTop: 8 },
  input: {
    marginHorizontal: 16,
    height: 46,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: "rgba(0,0,0,0.28)",
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    fontSize: 16,
    marginBottom: 8,
  },
  list: { paddingHorizontal: 12, paddingBottom: 32, gap: 6 },
  empty: {
    color: colors.inkMuted,
    textAlign: "center",
    marginTop: 40,
    paddingHorizontal: 24,
  },
  row: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: colors.surface,
    gap: 4,
  },
  title: { color: colors.ink, fontSize: 16, fontWeight: "600" },
  path: { color: colors.inkMuted, fontSize: 12 },
  snippet: { color: colors.inkSoft, fontSize: 13, lineHeight: 19 },
});
