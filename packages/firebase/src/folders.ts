import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
  type Timestamp,
} from "firebase/firestore";
import type { Folder } from "@notetaker/shared";
import { newId } from "@notetaker/shared";
import { getFirebaseDb } from "./config.js";

const FOLDERS = "folders";

function toDate(value: unknown): Date {
  if (value && typeof value === "object" && "toDate" in value) {
    return (value as Timestamp).toDate();
  }
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") return new Date(value);
  return new Date();
}

function mapFolder(id: string, data: Record<string, unknown>): Folder {
  return {
    id,
    userId: String(data.userId ?? ""),
    name: String(data.name ?? "Untitled folder"),
    parentId: (data.parentId as string | null | undefined) ?? null,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
    isDeleted: Boolean(data.isDeleted),
  };
}

export async function createFolder(
  userId: string,
  opts?: { name?: string; parentId?: string | null; id?: string },
): Promise<string> {
  const id = opts?.id ?? newId();
  await setDoc(doc(getFirebaseDb(), FOLDERS, id), {
    userId,
    name: opts?.name ?? "New folder",
    parentId: opts?.parentId ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    isDeleted: false,
  });
  return id;
}

export async function updateFolder(
  folderId: string,
  patch: { name?: string; parentId?: string | null; isDeleted?: boolean },
): Promise<void> {
  await updateDoc(doc(getFirebaseDb(), FOLDERS, folderId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function softDeleteFolder(folderId: string): Promise<void> {
  await updateFolder(folderId, { isDeleted: true });
}

export function subscribeToFolders(
  userId: string,
  callback: (folders: Folder[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  // Single-field query — filter deleted + sort client-side (no composite index needed).
  const q = query(collection(getFirebaseDb(), FOLDERS), where("userId", "==", userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const folders = snapshot.docs
        .map((d) => mapFolder(d.id, d.data() as Record<string, unknown>))
        .filter((f) => !f.isDeleted)
        .sort((a, b) => a.name.localeCompare(b.name));
      callback(folders);
    },
    (error) => onError?.(error),
  );
}
