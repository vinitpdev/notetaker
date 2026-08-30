import { useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Link, useRouter } from "expo-router";
import {
  buildFolderTree,
  notePreviewText,
  type FolderTreeNode,
  type Note,
} from "@notetaker/shared";
import { useApp } from "@/context/AppContext";
import { colors } from "@/theme/colors";

export default function HomeScreen() {
  const { notes } = useApp();
  const router = useRouter();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const tree = useMemo(() => buildFolderTree(notes.folders), [notes.folders]);
  const rootNotes = useMemo(
    () => notes.notes.filter((n) => !n.folderId),
    [notes.notes],
  );

  const items = useMemo(() => {
    const rows: Array<
      | { kind: "folder"; folder: FolderTreeNode }
      | { kind: "note"; note: Note }
    > = [];
    for (const folder of tree) rows.push({ kind: "folder", folder });
    for (const note of rootNotes) rows.push({ kind: "note", note });
    return rows;
  }, [tree, rootNotes]);

  const createNote = async () => {
    try {
      const id = await notes.create({ folderId: null });
      router.push(`/(app)/note/${id}`);
    } catch (e) {
      Alert.alert(
        "Could not create note",
        e instanceof Error ? e.message : "Try again.",
      );
    }
  };

  const createFolder = async () => {
    await notes.createFolderItem({ name: "New folder", parentId: null });
  };

  const beginRenameFolder = (id: string, name: string) => {
    setRenamingId(id);
    setRenameDraft(name);
  };

  const commitRenameFolder = async () => {
    if (!renamingId) return;
    const next = renameDraft.trim();
    if (next) await notes.renameFolderItem(renamingId, next);
    setRenamingId(null);
  };

  const confirmDeleteFolder = (id: string, name: string) => {
    Alert.alert(
      "Delete folder?",
      `Delete “${name}”? Notes inside will move up to the parent.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void notes.removeFolderItem(id),
        },
      ],
    );
  };

  const confirmDeleteNote = (id: string, title: string) => {
    Alert.alert("Delete note?", `Delete “${title || "Untitled"}”? This cannot be undone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => void notes.remove(id),
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <View style={styles.toolbar}>
        <Pressable style={styles.toolBtn} onPress={() => void createNote()}>
          <Text style={styles.toolBtnText}>New note</Text>
        </Pressable>
        <Pressable style={styles.toolBtnGhost} onPress={() => void createFolder()}>
          <Text style={styles.toolBtnGhostText}>Folder</Text>
        </Pressable>
        <Link href="/(app)/voice" asChild>
          <Pressable style={styles.toolBtnGhost}>
            <Text style={styles.toolBtnGhostText}>Voice</Text>
          </Pressable>
        </Link>
        <Link href="/(app)/habits" asChild>
          <Pressable style={styles.toolBtnGhost}>
            <Text style={styles.toolBtnGhostText}>Habits</Text>
          </Pressable>
        </Link>
        <Link href="/(app)/search" asChild>
          <Pressable style={styles.toolBtnGhost}>
            <Text style={styles.toolBtnGhostText}>Search</Text>
          </Pressable>
        </Link>
        <Link href="/(app)/settings" asChild>
          <Pressable style={styles.toolBtnGhost}>
            <Text style={styles.toolBtnGhostText}>Settings</Text>
          </Pressable>
        </Link>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) =>
          item.kind === "folder" ? `f-${item.folder.id}` : `n-${item.note.id}`
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>
            No notes yet. Create a note or folder to get started.
          </Text>
        }
        renderItem={({ item }) => {
          if (item.kind === "folder") {
            const childCount =
              item.folder.children.length +
              notes.notes.filter((n) => n.folderId === item.folder.id).length;
            const renaming = renamingId === item.folder.id;
            return (
              <Pressable
                style={styles.row}
                onPress={() => router.push(`/(app)/folder/${item.folder.id}`)}
                onLongPress={() =>
                  beginRenameFolder(item.folder.id, item.folder.name)
                }
              >
                <Text style={styles.icon}>F</Text>
                <View style={styles.rowBody}>
                  {renaming ? (
                    <TextInput
                      autoFocus
                      value={renameDraft}
                      onChangeText={setRenameDraft}
                      onBlur={() => void commitRenameFolder()}
                      onSubmitEditing={() => void commitRenameFolder()}
                      style={styles.renameInput}
                    />
                  ) : (
                    <Text style={styles.rowTitle}>{item.folder.name}</Text>
                  )}
                  <Text style={styles.rowMeta}>{childCount} items</Text>
                </View>
                <Pressable
                  onPress={() =>
                    confirmDeleteFolder(item.folder.id, item.folder.name)
                  }
                  hitSlop={8}
                >
                  <Text style={styles.delete}>Delete</Text>
                </Pressable>
              </Pressable>
            );
          }

          const title = item.note.title || "Untitled";
          return (
            <Pressable
              style={styles.row}
              onPress={() => router.push(`/(app)/note/${item.note.id}`)}
              onLongPress={() => confirmDeleteNote(item.note.id, title)}
            >
              <Text style={styles.icon}>N</Text>
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>{title}</Text>
                <Text style={styles.rowMeta} numberOfLines={2}>
                  {notePreviewText(item.note.content) || "Empty note"}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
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
    lineHeight: 22,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: colors.surface,
  },
  icon: {
    fontSize: 12,
    width: 22,
    textAlign: "center",
    color: colors.accent,
    fontWeight: "700",
  },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { color: colors.ink, fontSize: 16, fontWeight: "600" },
  rowMeta: { color: colors.inkMuted, fontSize: 13, lineHeight: 18 },
  delete: { color: colors.danger, fontSize: 12, fontWeight: "500" },
  renameInput: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "600",
    borderBottomWidth: 1,
    borderBottomColor: colors.accent,
    paddingVertical: 2,
  },
});
