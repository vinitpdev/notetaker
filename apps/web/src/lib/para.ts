import type { Folder, Note, Para } from "@notetaker/shared";
import type { Shelf } from "./router";

export const SHELF: Record<
  Shelf,
  { label: string; one: string; color: string; what: string; example: string; ask: string }
> = {
  project: {
    label: "Projects",
    one: "project",
    color: "var(--c-project)",
    what: "Things you’re finishing. Each has an outcome and an end.",
    example: "Launch the new website",
    ask: "Helps finish something I’m working on now",
  },
  area: {
    label: "Areas",
    one: "area",
    color: "var(--c-area)",
    what: "Parts of life you look after, with a standard to keep and no finish line.",
    example: "Health",
    ask: "Belongs to something I look after",
  },
  resource: {
    label: "Resources",
    one: "resource",
    color: "var(--c-resource)",
    what: "Topics you’re curious about and might use one day.",
    example: "Interior design ideas",
    ask: "Interesting, might be useful later",
  },
  archive: {
    label: "Archive",
    one: "archived space",
    color: "var(--c-archive)",
    what: "Finished or paused. Out of the way, still searchable, one click to bring back.",
    example: "",
    ask: "Done with it, keep it out of the way",
  },
};
export const PARA: Para[] = ["project", "area", "resource"];

export type Library = {
  byId: Map<string, Folder>;
  root: (folder: Folder) => Folder;
  shelfOf: (folder: Folder) => Shelf | null;
  /** Top-level spaces on a shelf. `null` = folders from other apps with no PARA kind yet. */
  spaces: (shelf: Shelf | null) => Folder[];
  notesIn: (folderId: string) => Note[];
  /** Notes in a space and everything nested in it. */
  notesUnder: (folderId: string) => Note[];
  isArchived: (note: Note) => boolean;
  folderOf: (note: Note) => Folder | null;
  inbox: Note[];
  /** Everything not archived. */
  active: Note[];
};

export function buildLibrary(notes: Note[], folders: Folder[]): Library {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain = (folder: Folder): Folder[] => {
    const out = [folder];
    let next = folder.parentId ? byId.get(folder.parentId) : undefined;
    while (next && !out.includes(next)) {
      out.push(next);
      next = next.parentId ? byId.get(next.parentId) : undefined;
    }
    return out;
  };
  const root = (folder: Folder) => chain(folder).at(-1)!;
  const shelfOf = (folder: Folder): Shelf | null =>
    chain(folder).some((f) => f.archivedAt) ? "archive" : (root(folder).para ?? null);
  const folderOf = (note: Note) => (note.folderId ? (byId.get(note.folderId) ?? null) : null);

  const shelves = new Map(folders.map((f) => [f.id, shelfOf(f)]));
  const grouped = new Map<string, Note[]>();
  for (const n of notes) {
    if (!n.folderId) continue;
    grouped.set(n.folderId, [...(grouped.get(n.folderId) ?? []), n]);
  }
  const isArchived = (note: Note) => {
    const folder = folderOf(note);
    return Boolean(note.archivedAt || (folder && shelves.get(folder.id) === "archive"));
  };
  const notesIn = (id: string) => grouped.get(id) ?? [];
  const active = notes.filter((n) => !isArchived(n));

  return {
    byId,
    root,
    shelfOf,
    folderOf,
    isArchived,
    notesIn,
    notesUnder: (id) =>
      folders.filter((f) => chain(f).some((c) => c.id === id)).flatMap((f) => notesIn(f.id)),
    spaces: (shelf) =>
      folders.filter((f) => {
        const isTop = !f.parentId || !byId.has(f.parentId);
        // A nested folder archived on its own also shows on the archive shelf.
        return shelf === "archive"
          ? Boolean(f.archivedAt) || (isTop && shelves.get(f.id) === "archive")
          : isTop && shelves.get(f.id) === shelf;
      }),
    inbox: active
      .filter((n) => !folderOf(n) && !n.dailyDate)
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)),
    active,
  };
}

export const byRecent = (a: Note, b: Note) => +new Date(b.updatedAt) - +new Date(a.updatedAt);

/** Older apps store new notes with the literal title "Untitled". */
export const noteTitle = (note: Pick<Note, "title">) => {
  const title = note.title.trim();
  return title === "Untitled" ? "" : title;
};
