import type { Folder, Habit, HabitCheckIn, Note } from "@notetaker/shared";

export type Items = {
  notes: Note;
  folders: Folder;
  habits: Habit;
  checkins: HabitCheckIn;
};
export type Kind = keyof Items;
export const KINDS: Kind[] = ["notes", "folders", "habits", "checkins"];

export type Patch = Record<string, unknown>;
export type Write = { kind: Kind; id: string; patch: Patch; isNew?: boolean; writeId?: string };

export type BackendEvents = {
  /** Full current contents of one kind. */
  onItems: <K extends Kind>(kind: K, items: Items[K][]) => void;
  onError: (message: string) => void;
  onSignedOut: () => void;
};

export interface Backend {
  start(events: BackendEvents): () => void;
  /** Rejects when the write should be retried later. */
  write(write: Write): Promise<void>;
  upload(file: File, noteId: string): Promise<string>;
  signOut(): Promise<void>;
  accountLabel: string | null;
}

/** Thrown when a queued edit lost to a newer version made elsewhere. */
export class StaleWriteError extends Error {}

export type RuntimeConfig =
  | { mode: "firebase"; firebase: import("@notetaker/firebase").FirebaseConfig }
  | { mode: "server"; needsPassword: boolean; signedIn: boolean };
