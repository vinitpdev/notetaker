import {
  createFolder,
  createHabit,
  createNote,
  setHabitCheckIn,
  signOut,
  subscribeToFolders,
  subscribeToHabitCheckIns,
  subscribeToHabits,
  subscribeToNotes,
  updateFolder,
  updateHabit,
  updateNote,
  uploadNoteImage,
  type User,
} from "@notetaker/firebase";
import { addDays, formatHabitDate, type Folder, type Habit, type Note } from "@notetaker/shared";
import type { Backend, BackendEvents, Write } from "./backend";

/** The same Firestore data the desktop and mobile apps use. */
export class FirebaseBackend implements Backend {
  accountLabel: string | null;
  private events: BackendEvents | null = null;

  constructor(private user: User) {
    this.accountLabel = user.email;
  }

  start(events: BackendEvents) {
    this.events = events;
    const uid = this.user.uid;
    const fail = (what: string) => (error: Error) => {
      console.error(`${what} sync error:`, error);
      events.onError(`Couldn’t sync ${what}. ${error.message}`);
    };
    const stops = [
      subscribeToNotes(uid, (items) => events.onItems("notes", items), fail("notes")),
      subscribeToFolders(uid, (items) => events.onItems("folders", items), fail("spaces")),
      subscribeToHabits(uid, (items) => events.onItems("habits", items), fail("habits")),
      subscribeToHabitCheckIns(
        uid,
        (items) => events.onItems("checkins", items),
        fail("habit check-ins"),
        { fromDate: addDays(formatHabitDate(), -29) },
      ),
    ];
    return () => {
      stops.forEach((stop) => stop());
      this.events = null;
    };
  }

  /**
   * Resolves at once: Firestore queues writes in IndexedDB and retries on its own,
   * and its promises stay open for as long as the device is offline.
   */
  async write(write: Write) {
    this.send(write).catch((error: unknown) => {
      console.error("Firestore write failed:", error);
      this.events?.onError(
        `A change wasn’t saved. ${error instanceof Error ? error.message : ""}`.trim(),
      );
    });
  }

  private async send({ kind, id, patch, isNew }: Write) {
    const uid = this.user.uid;
    // Firestore stamps its own times.
    const { updatedAt: _u, createdAt: _c, userId: _o, id: _i, ...fields } = patch;
    // Firestore rejects undefined.
    const rest = JSON.parse(JSON.stringify(fields)) as typeof fields;
    if (kind === "notes") {
      if (!isNew) return updateNote(id, rest);
      const { title, content, folderId, sortOrder, isDeleted: _d, ...meta } = rest as Partial<Note>;
      return createNote(uid, { id, title, content, folderId, sortOrder, meta });
    }
    if (kind === "folders") {
      if (!isNew) return updateFolder(id, rest);
      const { name, parentId, isDeleted: _d, ...meta } = rest as Partial<Folder>;
      return createFolder(uid, { id, name, parentId, meta });
    }
    if (kind === "habits") {
      if (!isNew) return updateHabit(id, rest);
      const { name, cadence, weekdays } = rest as Pick<Habit, "name" | "cadence" | "weekdays">;
      return createHabit(uid, { id, name, cadence, weekdays });
    }
    const c = rest as { habitId: string; date: string; completed: boolean };
    return setHabitCheckIn(uid, c.habitId, c.date, c.completed);
  }

  upload(file: File, noteId: string) {
    return uploadNoteImage(this.user.uid, noteId, file, {
      fileName: file.name,
      contentType: file.type,
    });
  }

  signOut() {
    return signOut();
  }
}
