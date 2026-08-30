import {
  compareNotes,
  emptyNoteContent,
  newId,
  nextNoteSortOrder,
  type Note,
  type NoteContent,
} from "@notetaker/shared";

const STORAGE_KEY = "notetaker.local.notes";

function load(): Note[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Note[];
    return parsed.map((n) => ({
      ...n,
      folderId: n.folderId ?? null,
      sortOrder: typeof n.sortOrder === "number" ? n.sortOrder : undefined,
      createdAt: new Date(n.createdAt),
      updatedAt: new Date(n.updatedAt),
    }));
  } catch {
    return [];
  }
}

function save(notes: Note[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
}

export function listLocalNotes(): Note[] {
  return load().filter((n) => !n.isDeleted).sort(compareNotes);
}

export function createLocalNote(opts?: {
  title?: string;
  content?: NoteContent;
  userId?: string;
  folderId?: string | null;
  sortOrder?: number;
}): Note {
  const now = new Date();
  const existing = load().filter((n) => !n.isDeleted);
  const folderId = opts?.folderId ?? null;
  const note: Note = {
    id: newId(),
    userId: opts?.userId ?? "local",
    title: opts?.title ?? "Untitled",
    content: opts?.content ?? emptyNoteContent(),
    folderId,
    sortOrder:
      typeof opts?.sortOrder === "number"
        ? opts.sortOrder
        : nextNoteSortOrder(existing, folderId),
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
  };
  const notes = load();
  notes.unshift(note);
  save(notes);
  return note;
}

export function updateLocalNote(
  id: string,
  patch: {
    title?: string;
    content?: NoteContent;
    folderId?: string | null;
    sortOrder?: number;
    isDeleted?: boolean;
  },
): void {
  const notes = load();
  const idx = notes.findIndex((n) => n.id === id);
  if (idx === -1) return;
  notes[idx] = {
    ...notes[idx]!,
    ...patch,
    updatedAt: new Date(),
  };
  save(notes);
}

export function deleteLocalNote(id: string): void {
  updateLocalNote(id, { isDeleted: true });
}
