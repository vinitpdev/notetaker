import { newId, type NoteBlock, type NoteContent, type StructuredNote } from "@notetaker/shared";

const ALLOWED_TYPES = new Set([
  "paragraph",
  "heading",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
]);

/** Native BlockNote blocks that are kept exactly as stored (media, tables, code…). */
const PASSTHROUGH_TYPES = new Set([
  "quote",
  "codeBlock",
  "table",
  "image",
  "video",
  "audio",
  "file",
]);

type LinkInline = { type: "link"; href: string; content: Inline[] };
type Inline = { type: "text"; text: string; styles: Record<string, unknown> };

/** Text nodes plus links; flattening links to text would lose them on the next save. */
function asInlineNodes(content: unknown): Array<Inline | LinkInline> {
  if (!Array.isArray(content)) return asTextNodes(content);
  return content.flatMap((item): Array<Inline | LinkInline> => {
    const link = item as { type?: unknown; href?: unknown; content?: unknown } | null;
    if (link && typeof link === "object" && link.type === "link" && typeof link.href === "string") {
      const inner = asTextNodes(link.content);
      return inner.length ? [{ type: "link", href: link.href, content: inner }] : [];
    }
    return asTextNodes([item]);
  });
}

function plainText(content: unknown): string {
  return asInlineNodes(content)
    .map((n) => (n.type === "link" ? n.content.map((t) => t.text).join("") : n.text))
    .join("");
}

function asTextNodes(content: unknown): Inline[] {
  if (typeof content === "string") {
    return [{ type: "text", text: content, styles: {} }];
  }
  if (!Array.isArray(content)) return [];

  const nodes: Inline[] = [];
  for (const item of content) {
    if (typeof item === "string") {
      nodes.push({ type: "text", text: item, styles: {} });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const text =
      typeof obj.text === "string"
        ? obj.text
        : typeof obj.content === "string"
          ? obj.content
          : "";
    if (!text) continue;
    nodes.push({
      type: "text",
      text,
      styles:
        obj.styles && typeof obj.styles === "object"
          ? (obj.styles as Record<string, unknown>)
          : {},
    });
  }
  return nodes;
}

function defaultProps(type: string, props?: Record<string, unknown>) {
  const base = {
    textColor: "default",
    backgroundColor: "default",
    textAlignment: "left",
    ...Object.fromEntries(
      ["textColor", "backgroundColor", "textAlignment"]
        .filter((key) => typeof props?.[key] === "string")
        .map((key) => [key, props![key]]),
    ),
  };

  if (type === "heading") {
    const level = Number(props?.level ?? 2);
    return { ...base, level: level >= 1 && level <= 3 ? level : 2 };
  }
  if (type === "checkListItem") {
    return { ...base, checked: Boolean(props?.checked) };
  }
  return base;
}

function normalizeBlock(raw: unknown): NoteBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  let type = typeof obj.type === "string" ? obj.type : "paragraph";
  // Common LLM aliases
  if (type === "bullet" || type === "bulleted_list_item" || type === "list_item") {
    type = "bulletListItem";
  }
  if (type === "numbered" || type === "numbered_list_item" || type === "orderedListItem") {
    type = "numberedListItem";
  }
  if (type === "todo" || type === "task" || type === "checkbox" || type === "toDoListItem") {
    type = "checkListItem";
  }
  if (type === "h1" || type === "h2" || type === "h3") {
    const level = Number(type[1]);
    return normalizeBlock({
      ...obj,
      type: "heading",
      props: { ...(obj.props as object), level },
    });
  }
  if (PASSTHROUGH_TYPES.has(type)) {
    return {
      ...(obj as NoteBlock),
      id: typeof obj.id === "string" && obj.id ? obj.id : newId(),
      type,
    };
  }
  if (!ALLOWED_TYPES.has(type)) type = "paragraph";

  const textNodes = asInlineNodes(obj.content);
  if (textNodes.length === 0 && type !== "paragraph") {
    // Skip empty non-paragraph blocks
    return null;
  }

  const childrenRaw = Array.isArray(obj.children) ? obj.children : [];
  const children = childrenRaw
    .map((c) => normalizeBlock(c))
    .filter((c): c is NoteBlock => c !== null);

  return {
    id: typeof obj.id === "string" && obj.id ? obj.id : newId(),
    type,
    props: defaultProps(type, (obj.props as Record<string, unknown>) ?? undefined),
    content: textNodes,
    children,
  };
}

/** Ensure LLM / partial blocks become valid BlockNote documents. */
export function normalizeNoteContent(blocks: unknown): NoteContent {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return [
      {
        id: newId(),
        type: "paragraph",
        props: defaultProps("paragraph"),
        content: [],
        children: [],
      },
    ];
  }

  const normalized = blocks
    .map((b) => normalizeBlock(b))
    .filter((b): b is NoteBlock => b !== null);

  if (normalized.length === 0) {
    return [
      {
        id: newId(),
        type: "paragraph",
        props: defaultProps("paragraph"),
        content: [],
        children: [],
      },
    ];
  }

  return normalized;
}

export function normalizeStructuredNote(note: StructuredNote): StructuredNote {
  return {
    title: (note.title || "Voice note").trim().slice(0, 80) || "Voice note",
    blocks: normalizeNoteContent(note.blocks),
  };
}

/** Convert structured note to markdown (useful fallback / preview). */
export function structuredNoteToMarkdown(note: StructuredNote): string {
  const lines: string[] = [];

  const walk = (blocks: NoteContent, depth = 0) => {
    for (const block of blocks) {
      const text = plainText(block.content);
      const indent = "  ".repeat(depth);

      switch (block.type) {
        case "heading": {
          const level = Number((block.props as { level?: number })?.level ?? 2);
          lines.push(`${"#".repeat(Math.min(3, Math.max(1, level)))} ${text}`);
          lines.push("");
          break;
        }
        case "bulletListItem":
          lines.push(`${indent}- ${text}`);
          break;
        case "numberedListItem":
          lines.push(`${indent}1. ${text}`);
          break;
        case "checkListItem": {
          const checked = Boolean((block.props as { checked?: boolean })?.checked);
          lines.push(`${indent}- [${checked ? "x" : " "}] ${text}`);
          break;
        }
        default:
          lines.push(text);
          lines.push("");
      }

      if (block.children?.length) walk(block.children as NoteContent, depth + 1);
    }
  };

  walk(note.blocks);
  return lines.join("\n").trim();
}
