import { z } from "zod";

/** Portable BlockNote-compatible block (subset used across platforms). */
export type NoteBlock = {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: NoteBlock[];
  [key: string]: unknown;
};

export const NoteBlockSchema: z.ZodType<NoteBlock> = z
  .object({
    id: z.string().optional(),
    type: z.string(),
    props: z.record(z.unknown()).optional(),
    content: z.unknown().optional(),
    children: z.array(z.lazy(() => NoteBlockSchema)).optional(),
  })
  .passthrough();

export const NoteContentSchema = z.array(NoteBlockSchema);

export type NoteContent = z.infer<typeof NoteContentSchema>;

export const ThemeSchema = z.enum(["light", "dark", "system"]);
export type Theme = z.infer<typeof ThemeSchema>;

/** PARA: which kind of space a top-level folder is. Archive is a state, not a kind. */
export const ParaSchema = z.enum(["project", "area", "resource"]);
export type Para = z.infer<typeof ParaSchema>;

export const FolderSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  parentId: z.string().nullable(),
  createdAt: z.union([z.string(), z.date(), z.number()]),
  updatedAt: z.union([z.string(), z.date(), z.number()]),
  isDeleted: z.boolean().default(false),
  /** Set on top-level folders; nested folders inherit it from their root. */
  para: ParaSchema.nullish(),
  icon: z.string().nullish(),
  /** What "done" looks like for a project, or the standard to keep for an area. */
  goal: z.string().nullish(),
  /** Local calendar day YYYY-MM-DD */
  dueDate: z.string().nullish(),
  /** ISO timestamp; null/missing = active. `para` is kept so restoring is lossless. */
  archivedAt: z.string().nullish(),
});

export type Folder = z.infer<typeof FolderSchema>;

export const NoteSchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string(),
  content: NoteContentSchema,
  folderId: z.string().nullable().default(null),
  /** Manual order within a folder (lower = higher in the list). */
  sortOrder: z.number().optional(),
  createdAt: z.union([z.string(), z.date(), z.number()]),
  updatedAt: z.union([z.string(), z.date(), z.number()]),
  isDeleted: z.boolean().default(false),
  pinned: z.boolean().nullish(),
  /** ISO timestamp; null/missing = active. */
  archivedAt: z.string().nullish(),
  /** The note's gist in the author's own words (last layer of distilling). */
  summary: z.string().nullish(),
  /** Set on daily notes: local calendar day YYYY-MM-DD */
  dailyDate: z.string().nullish(),
});

/** Optional metadata that can be created or patched alongside the core fields. */
export type NoteMeta = Partial<
  Pick<z.infer<typeof NoteSchema>, "pinned" | "archivedAt" | "summary" | "dailyDate">
>;
export type FolderMeta = Partial<
  Pick<Folder, "para" | "icon" | "goal" | "dueDate" | "archivedAt">
>;

export type Note = z.infer<typeof NoteSchema>;

function noteUpdatedMs(value: Note["updatedAt"]): number {
  return new Date(value).getTime();
}

/** Stable folder list order: explicit sortOrder, then recently updated. */
export function compareNotes(a: Note, b: Note): number {
  const aHas = typeof a.sortOrder === "number";
  const bHas = typeof b.sortOrder === "number";
  if (aHas && bHas && a.sortOrder !== b.sortOrder) {
    return (a.sortOrder as number) - (b.sortOrder as number);
  }
  if (aHas !== bHas) return aHas ? -1 : 1;
  return noteUpdatedMs(b.updatedAt) - noteUpdatedMs(a.updatedAt);
}

export function nextNoteSortOrder(notes: Note[], folderId: string | null): number {
  let max = 0;
  for (const n of notes) {
    if ((n.folderId ?? null) !== (folderId ?? null)) continue;
    if (typeof n.sortOrder === "number" && n.sortOrder > max) max = n.sortOrder;
  }
  return max + 1000;
}

export const UserSettingsSchema = z.object({
  theme: ThemeSchema.default("dark"),
  defaultSttModel: z.string().optional(),
  defaultLlmModel: z.string().optional(),
});

export type UserSettings = z.infer<typeof UserSettingsSchema>;

export const StructuredNoteSchema = z.object({
  title: z.string(),
  blocks: NoteContentSchema,
});

export type StructuredNote = z.infer<typeof StructuredNoteSchema>;

export type FolderTreeNode = Folder & {
  children: FolderTreeNode[];
};

/** Safe across browsers, Node, and React Native Hermes (no global `crypto`). */
export function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 11)}`;
}

export function emptyNoteContent(): NoteContent {
  return [
    {
      id: newId(),
      type: "paragraph",
      props: {
        textColor: "default",
        backgroundColor: "default",
        textAlignment: "left",
      },
      content: [],
      children: [],
    },
  ];
}

export function notePreviewText(content: NoteContent, maxLen = 120): string {
  const parts: string[] = [];

  const walk = (blocks: NoteContent) => {
    for (const block of blocks) {
      if (Array.isArray(block.content)) {
        for (const inline of block.content as Array<{
          text?: string;
          content?: Array<{ text?: string }>;
        }>) {
          if (typeof inline?.text === "string") parts.push(inline.text);
          // Links nest their text one level down.
          else if (Array.isArray(inline?.content)) {
            for (const t of inline.content) if (typeof t?.text === "string") parts.push(t.text);
          }
        }
      }
      if (block.children?.length) walk(block.children as NoteContent);
    }
  };

  walk(content);
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen).trim()}…`;
}

export function noteFullText(content: NoteContent): string {
  return notePreviewText(content, Number.MAX_SAFE_INTEGER);
}

/** Build a nested folder tree from a flat list. */
export function buildFolderTree(folders: Folder[]): FolderTreeNode[] {
  const map = new Map<string, FolderTreeNode>();
  for (const f of folders) {
    map.set(f.id, { ...f, children: [] });
  }

  const roots: FolderTreeNode[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursive = (nodes: FolderTreeNode[]) => {
    nodes.sort((a, b) => a.name.localeCompare(b.name));
    for (const n of nodes) sortRecursive(n.children);
  };
  sortRecursive(roots);
  return roots;
}

/** Collect ancestor folder names for breadcrumb / search path. */
export function folderPath(
  folderId: string | null | undefined,
  folders: Folder[],
): string[] {
  if (!folderId) return [];
  const byId = new Map<string, Folder>(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  let current: string | null = folderId;
  const seen = new Set<string>();
  while (current && byId.has(current) && !seen.has(current)) {
    seen.add(current);
    const folder: Folder = byId.get(current)!;
    parts.unshift(folder.name);
    current = folder.parentId;
  }
  return parts;
}

/** All descendant folder ids including the root itself. */
export function collectDescendantFolderIds(
  folderId: string,
  folders: Folder[],
): string[] {
  const children = new Map<string | null, string[]>();
  for (const f of folders) {
    const key = f.parentId;
    const list = children.get(key) ?? [];
    list.push(f.id);
    children.set(key, list);
  }

  const result: string[] = [];
  const stack = [folderId];
  while (stack.length) {
    const id = stack.pop()!;
    result.push(id);
    for (const child of children.get(id) ?? []) stack.push(child);
  }
  return result;
}
