import type { NoteBlock, NoteContent } from "@notetaker/shared";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function blockPlainText(block: NoteBlock): string {
  if (!Array.isArray(block.content)) return "";
  return (block.content as Array<{ text?: string }>)
    .map((inline) => (typeof inline?.text === "string" ? inline.text : ""))
    .join("");
}

export function setBlockPlainText(block: NoteBlock, text: string): NoteBlock {
  return {
    ...block,
    content: text
      ? [
          {
            type: "text",
            text,
            styles: {},
          },
        ]
      : [],
  };
}

export function createParagraph(text = ""): NoteBlock {
  return {
    id: newId(),
    type: "paragraph",
    props: {
      textColor: "default",
      backgroundColor: "default",
      textAlignment: "left",
    },
    content: text
      ? [{ type: "text", text, styles: {} }]
      : [],
    children: [],
  };
}

export function createHeading(level: 1 | 2 | 3, text = ""): NoteBlock {
  return {
    id: newId(),
    type: "heading",
    props: {
      level,
      textColor: "default",
      backgroundColor: "default",
      textAlignment: "left",
    },
    content: text
      ? [{ type: "text", text, styles: {} }]
      : [],
    children: [],
  };
}

export function createBullet(text = ""): NoteBlock {
  return {
    id: newId(),
    type: "bulletListItem",
    props: {
      textColor: "default",
      backgroundColor: "default",
      textAlignment: "left",
    },
    content: text
      ? [{ type: "text", text, styles: {} }]
      : [],
    children: [],
  };
}

export function createNumbered(text = ""): NoteBlock {
  return {
    id: newId(),
    type: "numberedListItem",
    props: {
      textColor: "default",
      backgroundColor: "default",
      textAlignment: "left",
    },
    content: text
      ? [{ type: "text", text, styles: {} }]
      : [],
    children: [],
  };
}

export function normalizeEditableContent(content: NoteContent | undefined): NoteBlock[] {
  if (!content?.length) return [createParagraph()];
  return content.map((block) => ({
    ...block,
    id: block.id ?? newId(),
  }));
}

export function isEditableBlockType(type: string): boolean {
  return (
    type === "paragraph" ||
    type === "heading" ||
    type === "bulletListItem" ||
    type === "numberedListItem" ||
    type === "checkListItem"
  );
}
