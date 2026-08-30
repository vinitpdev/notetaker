import type { Folder, Note } from "@notetaker/shared";

const LAST_USER_KEY = "mynotes.lastUserId";

function notesKey(userId: string) {
  return `mynotes.cache.notes.${userId}`;
}

function foldersKey(userId: string) {
  return `mynotes.cache.folders.${userId}`;
}

function pendingKey(userId: string) {
  return `mynotes.pending.notes.${userId}`;
}

function reviveNotes(raw: unknown): Note[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Note[]).map((n) => ({
    ...n,
    folderId: n.folderId ?? null,
    sortOrder: typeof n.sortOrder === "number" ? n.sortOrder : undefined,
    createdAt: new Date(n.createdAt),
    updatedAt: new Date(n.updatedAt),
    isDeleted: Boolean(n.isDeleted),
  }));
}

function reviveFolders(raw: unknown): Folder[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Folder[]).map((f) => ({
    ...f,
    parentId: f.parentId ?? null,
    createdAt: new Date(f.createdAt),
    updatedAt: new Date(f.updatedAt),
    isDeleted: Boolean(f.isDeleted),
  }));
}

export function rememberUserId(userId: string): void {
  try {
    localStorage.setItem(LAST_USER_KEY, userId);
  } catch {
    // ignore
  }
}

export function getLastUserId(): string | null {
  try {
    return localStorage.getItem(LAST_USER_KEY);
  } catch {
    return null;
  }
}

export function loadCachedNotes(userId: string): Note[] {
  try {
    const raw = localStorage.getItem(notesKey(userId));
    if (!raw) return [];
    return reviveNotes(JSON.parse(raw)).filter((n) => !n.isDeleted);
  } catch {
    return [];
  }
}

/**
 * Never overwrite a non-empty cache with an empty list — that was wiping folder notes.
 */
export function saveCachedNotes(userId: string, notes: Note[]): void {
  try {
    const live = notes.filter((n) => !n.isDeleted);
    if (live.length === 0) {
      const existing = loadCachedNotes(userId);
      if (existing.length > 0) return;
    }
    localStorage.setItem(notesKey(userId), JSON.stringify(live));
  } catch {
    // quota / private mode — keep in-memory notes
  }
}

export function loadCachedFolders(userId: string): Folder[] {
  try {
    const raw = localStorage.getItem(foldersKey(userId));
    if (!raw) return [];
    return reviveFolders(JSON.parse(raw)).filter((f) => !f.isDeleted);
  } catch {
    return [];
  }
}

export function saveCachedFolders(userId: string, folders: Folder[]): void {
  try {
    const live = folders.filter((f) => !f.isDeleted);
    if (live.length === 0) {
      const existing = loadCachedFolders(userId);
      if (existing.length > 0) return;
    }
    localStorage.setItem(foldersKey(userId), JSON.stringify(live));
  } catch {
    // ignore
  }
}

export function loadPendingNotes(userId: string): Note[] {
  try {
    const raw = localStorage.getItem(pendingKey(userId));
    if (!raw) return [];
    return reviveNotes(JSON.parse(raw)).filter((n) => !n.isDeleted);
  } catch {
    return [];
  }
}

export function savePendingNotes(userId: string, notes: Note[]): void {
  try {
    localStorage.setItem(pendingKey(userId), JSON.stringify(notes.filter((n) => !n.isDeleted)));
  } catch {
    // ignore
  }
}

export function upsertPendingNote(userId: string, note: Note): void {
  const pending = loadPendingNotes(userId).filter((n) => n.id !== note.id);
  pending.unshift(note);
  savePendingNotes(userId, pending);
}

export function removePendingNote(userId: string, noteId: string): void {
  savePendingNotes(
    userId,
    loadPendingNotes(userId).filter((n) => n.id !== noteId),
  );
}
