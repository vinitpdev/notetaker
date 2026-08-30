import { useLayoutEffect, useMemo } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { notePreviewText } from "@notetaker/shared";
import { useApp } from "@/context/AppContext";
import { colors } from "@/theme/colors";

export default function FolderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { notes } = useApp();
  const router = useRouter();
  const navigation = useNavigation();

  const folder = notes.folders.find((f) => f.id === id);

  useLayoutEffect(() => {
    navigation.setOptions({ title: folder?.name ?? "Folder" });
  }, [folder?.name, navigation]);
  const childFolders = useMemo(
    () => notes.folders.filter((f) => f.parentId === id),
    [notes.folders, id],
  );
  const childNotes = useMemo(
    () => notes.notes.filter((n) => n.folderId === id),
    [notes.notes, id],
  );

  const createNote = async () => {
    try {
      const noteId = await notes.create({ folderId: id });
      router.push(`/(app)/note/${noteId}`);
    } catch (e) {
      Alert.alert(
        "Could not create note",
        e instanceof Error ? e.message : "Try again.",
      );
    }
  };

  const createSubfolder = async () => {
    await notes.createFolderItem({ name: "New folder", parentId: id });
  };

  if (!folder) {
    return (
      <View style={styles.screen}>
        <Text style={styles.empty}>Folder not found.</Text>
      </View>
    );
  }

  type Row =
    | { kind: "folder"; id: string; name: string }
    | { kind: "note"; id: string; title: string; preview: string };

  const rows: Row[] = [
    ...childFolders.map((f) => ({
      kind: "folder" as const,
      id: f.id,
      name: f.name,
    })),
    ...childNotes.map((n) => ({
      kind: "note" as const,
      id: n.id,
      title: n.title || "Untitled",
      preview: notePreviewText(n.content) || "Empty note",
    })),
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <Pressable style={styles.toolBtn} onPress={() => void createNote()}>
          <Text style={styles.toolBtnText}>New note</Text>
        </Pressable>
        <Pressable style={styles.toolBtnGhost} onPress={() => void createSubfolder()}>
          <Text style={styles.toolBtnGhostText}>Subfolder</Text>
        </Pressable>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => `${item.kind}-${item.id}`}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>This folder is empty.</Text>
        }
        renderItem={({ item }) => {
          if (item.kind === "folder") {
            return (
              <Pressable
                style={styles.row}
                onPress={() => router.push(`/(app)/folder/${item.id}`)}
              >
                <Text style={styles.rowTitle}>{item.name}</Text>
                <Text style={styles.rowMeta}>Folder</Text>
              </Pressable>
            );
          }
          return (
            <Pressable
              style={styles.row}
              onPress={() => router.push(`/(app)/note/${item.id}`)}
              onLongPress={() =>
                Alert.alert("Delete note?", `Delete “${item.title}”?`, [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Delete",
                    style: "destructive",
                    onPress: () => void notes.remove(item.id),
                  },
                ])
              }
            >
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowMeta} numberOfLines={2}>
                {item.preview}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  toolbar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toolBtn: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  toolBtnText: { color: "#1a1820", fontWeight: "600", fontSize: 13 },
  toolBtnGhost: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  toolBtnGhostText: { color: colors.inkSoft, fontWeight: "500", fontSize: 13 },
  list: { paddingHorizontal: 12, paddingBottom: 32, gap: 4 },
  empty: {
    color: colors.inkMuted,
    textAlign: "center",
    marginTop: 48,
    paddingHorizontal: 24,
  },
  row: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    gap: 4,
  },
  rowTitle: { color: colors.ink, fontSize: 16, fontWeight: "600" },
  rowMeta: { color: colors.inkMuted, fontSize: 13, lineHeight: 18 },
});
