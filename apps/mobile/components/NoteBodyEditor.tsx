import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { NoteBlock, NoteContent } from "@notetaker/shared";
import { colors } from "@/theme/colors";
import {
  blockPlainText,
  createBullet,
  createHeading,
  createNumbered,
  createParagraph,
  isEditableBlockType,
  normalizeEditableContent,
  setBlockPlainText,
} from "@/lib/blocks";

type Props = {
  content: NoteContent;
  onChange: (content: NoteContent) => void;
};

export function NoteBodyEditor({ content, onChange }: Props) {
  const [blocks, setBlocks] = useState<NoteBlock[]>(() =>
    normalizeEditableContent(content),
  );

  useEffect(() => {
    setBlocks(normalizeEditableContent(content));
  }, [content]);

  const commit = (next: NoteBlock[]) => {
    setBlocks(next);
    onChange(next as NoteContent);
  };

  const updateText = (index: number, text: string) => {
    const next = [...blocks];
    next[index] = setBlockPlainText(next[index]!, text);
    commit(next);
  };

  const addBlock = (factory: () => NoteBlock) => {
    commit([...blocks, factory()]);
  };

  return (
    <View style={styles.wrap}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.scroll}
      >
        {blocks.map((block, index) => {
          const editable = isEditableBlockType(block.type);
          const text = blockPlainText(block);
          const level =
            block.type === "heading"
              ? Number((block.props as { level?: number } | undefined)?.level ?? 2)
              : 0;

          if (!editable) {
            return (
              <View key={block.id ?? index} style={styles.fallback}>
                <Text style={styles.fallbackLabel}>{block.type}</Text>
                <Text style={styles.fallbackText}>
                  {text || "(unsupported block — edit on desktop)"}
                </Text>
              </View>
            );
          }

          return (
            <View key={block.id ?? index} style={styles.row}>
              {block.type === "bulletListItem" && (
                <Text style={styles.bullet}>•</Text>
              )}
              {block.type === "numberedListItem" && (
                <Text style={styles.bullet}>{index + 1}.</Text>
              )}
              {block.type === "checkListItem" && (
                <Text style={styles.bullet}>
                  {(block.props as { checked?: boolean } | undefined)?.checked
                    ? "☑"
                    : "☐"}
                </Text>
              )}
              <TextInput
                value={text}
                onChangeText={(value) => updateText(index, value)}
                placeholder={
                  block.type === "heading"
                    ? "Heading"
                    : block.type === "checkListItem"
                      ? "Checklist item"
                      : "Start writing…"
                }
                placeholderTextColor={colors.inkMuted}
                multiline
                style={[
                  styles.input,
                  block.type === "heading" && level <= 1 && styles.h1,
                  block.type === "heading" && level === 2 && styles.h2,
                  block.type === "heading" && level >= 3 && styles.h3,
                ]}
              />
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.toolbar}>
        <Tool label="P" onPress={() => addBlock(() => createParagraph())} />
        <Tool label="H1" onPress={() => addBlock(() => createHeading(1))} />
        <Tool label="H2" onPress={() => addBlock(() => createHeading(2))} />
        <Tool label="•" onPress={() => addBlock(() => createBullet())} />
        <Tool label="1." onPress={() => addBlock(() => createNumbered())} />
      </View>
    </View>
  );
}

function Tool({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.tool}>
      <Text style={styles.toolText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  scroll: { paddingBottom: 24, gap: 6 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  bullet: {
    width: 22,
    marginTop: 10,
    color: colors.accent,
    fontSize: 16,
    textAlign: "center",
  },
  input: {
    flex: 1,
    minHeight: 40,
    color: colors.ink,
    fontSize: 17,
    lineHeight: 26,
    paddingVertical: 8,
  },
  h1: { fontSize: 28, fontWeight: "700", lineHeight: 34 },
  h2: { fontSize: 22, fontWeight: "600", lineHeight: 28 },
  h3: { fontSize: 18, fontWeight: "600", lineHeight: 24 },
  fallback: {
    borderRadius: 12,
    padding: 12,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  fallbackLabel: {
    color: colors.inkMuted,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  fallbackText: { color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  toolbar: {
    flexDirection: "row",
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  tool: {
    minWidth: 40,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  toolText: { color: colors.inkSoft, fontWeight: "600", fontSize: 13 },
});
