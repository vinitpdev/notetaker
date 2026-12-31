import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
  type Timestamp,
} from "firebase/firestore";
import type { Note, NoteContent, NoteMeta } from "@notetaker/shared";
import { compareNotes, emptyNoteContent, newId } from "@notetaker/shared";
import { getFirebaseDb } from "./config.js";

export type SnapshotMeta = {
  fromCache: boolean;
  hasPendingWrites: boolean;
};

function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const NOTES = "notes";

function toDate(value: unknown): Date {
  if (value && typeof value === "object" && "toDate" in value) {
    return (value as Timestamp).toDate();
  }
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") return new Date(value);
  return new Date();
}

function mapNote(id: string, data: Record<string, unknown>): Note {
  return {
    id,
    userId: String(data.userId ?? ""),
    title: String(data.title ?? "Untitled"),
    content: (Array.isArray(data.content) ? data.content : emptyNoteContent()) as NoteContent,
    // Normalize missing/undefined folderId so folder grouping stays stable.
    folderId:
      data.folderId === undefined || data.folderId === null
        ? null
        : String(data.folderId),
    sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
    isDeleted: Boolean(data.isDeleted),
    pinned: Boolean(data.pinned),
    archivedAt: typeof data.archivedAt === "string" ? data.archivedAt : null,
    summary: typeof data.summary === "string" ? data.summary : null,
    dailyDate: typeof data.dailyDate === "string" ? data.dailyDate : null,
  };
}

function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort(compareNotes);
}

function notesFromDocs(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>,
): Note[] {
  return sortNotes(
    docs
      .map((d) => mapNote(d.id, d.data()))
      .filter((n) => !n.isDeleted),
  );
}

/** Single-field query — no composite index required; filter deleted client-side. */
function notesQuery(userId: string) {
  return query(collection(getFirebaseDb(), NOTES), where("userId", "==", userId));
}

export async function createNote(
  userId: string,
  opts?: {
    title?: string;
    content?: NoteContent;
    folderId?: string | null;
    id?: string;
    sortOrder?: number;
    meta?: NoteMeta;
  },
): Promise<string> {
  const id = opts?.id ?? newId();
  await setDoc(doc(getFirebaseDb(), NOTES, id), {
    ...jsonClone(opts?.meta ?? {}),
    userId,
    title: opts?.title ?? "Untitled",
    content: jsonClone(opts?.content ?? emptyNoteContent()),
    folderId: opts?.folderId ?? null,
    ...(typeof opts?.sortOrder === "number" ? { sortOrder: opts.sortOrder } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    isDeleted: false,
  });
  return id;
}

export async function updateNote(
  noteId: string,
  patch: {
    title?: string;
    content?: NoteContent;
    folderId?: string | null;
    sortOrder?: number;
    isDeleted?: boolean;
  } & NoteMeta,
): Promise<void> {
  const cleanPatch = jsonClone(patch);
  await updateDoc(doc(getFirebaseDb(), NOTES, noteId), {
    ...cleanPatch,
    updatedAt: serverTimestamp(),
  });
}

export async function updateNoteSortOrder(
  noteId: string,
  sortOrder: number,
): Promise<void> {
  await updateDoc(doc(getFirebaseDb(), NOTES, noteId), {
    sortOrder,
  });
}

export async function softDeleteNote(noteId: string): Promise<void> {
  await updateNote(noteId, { isDeleted: true });
}

/** One-shot fetch used as a safety net when live snapshots look empty. */
export async function fetchNotesOnce(userId: string): Promise<Note[]> {
  const snap = await getDocs(notesQuery(userId));
  return notesFromDocs(
    snap.docs.map((d) => ({
      id: d.id,
      data: () => d.data() as Record<string, unknown>,
    })),
  );
}

export function subscribeToNotes(
  userId: string,
  callback: (notes: Note[], meta?: SnapshotMeta) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    notesQuery(userId),
    (snapshot) => {
      const notes = notesFromDocs(
        snapshot.docs.map((d) => ({
          id: d.id,
          data: () => d.data() as Record<string, unknown>,
        })),
      );
      callback(notes, {
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
    },
    (error) => onError?.(error),
  );
}
