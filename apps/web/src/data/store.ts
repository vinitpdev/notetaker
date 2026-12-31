import { useSyncExternalStore } from "react";
import {
  compareNotes,
  emptyNoteContent,
  newId,
  type Folder,
  type FolderMeta,
  type Habit,
  type HabitCheckIn,
  type Note,
  type NoteContent,
  type NoteMeta,
} from "@notetaker/shared";
import {
  StaleWriteError,
  type Backend,
  type Items,
  type Kind,
  type Patch,
  type Write,
} from "./backend";

export type SyncState = "saved" | "saving" | "offline";

export type Snapshot = {
  ready: boolean;
  sync: SyncState;
  notes: Note[];
  folders: Folder[];
  habits: Habit[];
  checkins: HabitCheckIn[];
};

export type NotePatch = Partial<
  Pick<Note, "title" | "content" | "folderId" | "sortOrder" | "isDeleted">
> &
  NoteMeta;
export type FolderPatch = Partial<Pick<Folder, "name" | "parentId" | "isDeleted">> & FolderMeta;

const EMPTY: Snapshot = {
  ready: false,
  sync: "saved",
  notes: [],
  folders: [],
  habits: [],
  checkins: [],
};
const OUTBOX = "mynotes.outbox.";
const FLUSH_MS = 500;
const RETRY_MS = 4000;

const time = (v: Note["updatedAt"] | undefined) => (v ? new Date(v).getTime() : 0);

/**
 * In-memory copy of everything, with local edits layered on top of what the backend
 * last reported. An edit stays layered until the backend has accepted it, so a slow
 * or stale update from elsewhere can never overwrite what is being typed.
 */
export class Store {
  private base: { [K in Kind]: Map<string, Items[K]> } = {
    notes: new Map(),
    folders: new Map(),
    habits: new Map(),
    checkins: new Map(),
  };
  private pending = new Map<string, Write>();
  private inflight = new Map<string, Write>();
  private received = new Set<Kind>();
  private snapshot = EMPTY;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing = false;
  private failed = false;
  private stops: Array<() => void> = [];
  private outboxScope: string;
  private outboxKey: string;

  constructor(
    readonly backend: Backend,
    private hooks: { onError: (message: string) => void; onSignedOut: () => void },
  ) {
    // Per account, so one person's unsent edits never land in another's notes.
    this.outboxScope = `${OUTBOX}${backend.accountLabel ?? "server"}.`;
    this.outboxKey = this.outboxScope + newId();
  }

  start() {
    this.stops.push(
      this.backend.start({
        onItems: (kind, items) => this.receive(kind, items),
        onError: this.hooks.onError,
        onSignedOut: this.hooks.onSignedOut,
      }),
    );
    const leave = () => {
      if (document.visibilityState === "hidden") void this.flush();
    };
    const online = () => void this.flush();
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", online);
    window.addEventListener("online", online);
    this.stops.push(() => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", online);
      window.removeEventListener("online", online);
    });
    void this.replayOutboxes();
  }

  stop() {
    void this.flush();
    this.stops.forEach((s) => s());
    this.stops = [];
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  get = () => this.snapshot;

  // —— reading ——

  private receive<K extends Kind>(kind: K, items: Items[K][]) {
    this.received.add(kind);
    const previous = this.base[kind];
    const next = new Map<string, Items[K]>();
    for (const item of items) {
      if (kind === "notes") {
        // Keep the same content object when nothing changed: the editor treats a new
        // object as an edit from another device.
        const note = item as Note;
        const known = this.current("notes", note.id);
        if (
          known &&
          (time(known.updatedAt) === time(note.updatedAt) ||
            JSON.stringify(known.content) === JSON.stringify(note.content))
        ) {
          next.set(note.id, { ...note, content: known.content } as Items[K]);
          continue;
        }
      }
      next.set(item.id, item);
    }
    // A brand-new item can be accepted before the first snapshot that includes it.
    for (const w of this.inflight.values()) {
      const known = previous.get(w.id);
      if (w.kind === kind && known && !next.has(w.id)) next.set(w.id, known);
    }
    this.base[kind] = next as never;
    this.emit();
  }

  private current<K extends Kind>(kind: K, id: string): Items[K] | undefined {
    const key = `${kind}/${id}`;
    const base = this.base[kind].get(id);
    const a = this.inflight.get(key);
    const b = this.pending.get(key);
    if (!a && !b) return base;
    return { ...base, ...a?.patch, ...b?.patch } as unknown as Items[K];
  }

  private list<K extends Kind>(kind: K): Items[K][] {
    const ids = new Set(this.base[kind].keys());
    for (const w of [...this.inflight.values(), ...this.pending.values()]) {
      // A partial edit to something not loaded yet is not a displayable item.
      if (w.kind === kind && w.isNew) ids.add(w.id);
    }
    return [...ids]
      .map((id) => this.current(kind, id)!)
      .filter((item) => !(item as { isDeleted?: boolean }).isDeleted);
  }

  private emit() {
    const dirty = this.pending.size + this.inflight.size > 0;
    this.snapshot = {
      ready: this.received.has("notes") && this.received.has("folders"),
      sync: !dirty ? "saved" : this.failed ? "offline" : "saving",
      notes: this.list("notes").sort(compareNotes),
      folders: this.list("folders").sort((a, b) => a.name.localeCompare(b.name)),
      habits: this.list("habits").sort((a, b) => time(a.createdAt) - time(b.createdAt)),
      checkins: this.list("checkins"),
    };
    this.listeners.forEach((fn) => fn());
  }

  // —— writing ——

  private write(kind: Kind, id: string, patch: Patch, isNew = false) {
    const key = `${kind}/${id}`;
    const prior = this.pending.get(key);
    this.pending.set(key, {
      kind,
      id,
      patch: { ...prior?.patch, ...patch, updatedAt: new Date().toISOString() },
      isNew: prior?.isNew || isNew,
    });
    this.emit();
    this.schedule(FLUSH_MS);
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  /** Unsent edits survive a closed tab or a crash. */
  private saveOutbox() {
    const writes = [...this.inflight.values(), ...this.pending.values()];
    try {
      if (writes.length) localStorage.setItem(this.outboxKey, JSON.stringify(writes));
      else localStorage.removeItem(this.outboxKey);
    } catch {
      // Storage full or blocked: edits are still in memory and still being sent.
    }
  }

  async flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.flushing) {
      // Still protect what was typed during the request that is in the air.
      this.saveOutbox();
      return;
    }
    if (!this.pending.size) return;
    this.flushing = true;
    this.inflight = this.pending;
    this.pending = new Map();
    // A retry keeps nothing from the failed attempt, so each send gets its own id.
    for (const write of this.inflight.values()) write.writeId = newId();
    this.saveOutbox();
    let failed = false;
    await Promise.all(
      [...this.inflight].map(async ([key, write]) => {
        try {
          await this.backend.write(write);
          const base = this.base[write.kind] as Map<string, unknown>;
          base.set(write.id, { ...(base.get(write.id) as object), ...write.patch });
        } catch {
          failed = true;
          const newer = this.pending.get(key);
          this.pending.set(key, {
            ...write,
            patch: { ...write.patch, ...newer?.patch },
          });
        }
        this.inflight.delete(key);
      }),
    );
    this.flushing = false;
    this.failed = failed;
    this.saveOutbox();
    this.emit();
    if (this.pending.size) this.schedule(failed ? RETRY_MS : FLUSH_MS);
  }

  /** Send edits a previous visit could not. */
  private async replayOutboxes() {
    const keys = Object.keys(localStorage).filter(
      (k) => k.startsWith(this.outboxScope) && k !== this.outboxKey,
    );
    for (const key of keys) {
      let writes: Write[] = [];
      try {
        writes = JSON.parse(localStorage.getItem(key) ?? "[]") as Write[];
      } catch {
        localStorage.removeItem(key);
        continue;
      }
      try {
        for (const w of writes) {
          try {
            await this.backend.write({ ...w, replay: true } as Write);
          } catch (error) {
            if (!(error instanceof StaleWriteError)) throw error;
            // Edited elsewhere since. Keep both versions rather than pick a loser.
            const content = w.kind === "notes" ? (w.patch.content as NoteContent) : null;
            if (content) {
              const title = (w.patch.title as string) || this.current("notes", w.id)?.title;
              this.createNote({ title: `${title || "Untitled"} (recovered copy)`, content });
            }
          }
        }
        localStorage.removeItem(key);
      } catch {
        return; // Still offline; they stay queued for the next visit.
      }
    }
  }

  // —— domain operations ——

  createNote(opts: NotePatch = {}): string {
    const id = newId();
    const now = new Date().toISOString();
    // New notes go first; compareNotes sorts ascending.
    const first = this.snapshot.notes.reduce((m, n) => Math.min(m, n.sortOrder ?? 0), 0);
    this.write(
      "notes",
      id,
      {
        id,
        userId: "",
        title: "",
        content: emptyNoteContent(),
        folderId: null,
        sortOrder: first - 1000,
        createdAt: now,
        isDeleted: false,
        ...opts,
      },
      true,
    );
    return id;
  }

  updateNote(id: string, patch: NotePatch) {
    this.write("notes", id, patch);
  }

  createFolder(opts: FolderPatch & { name: string }): string {
    const id = newId();
    this.write(
      "folders",
      id,
      {
        id,
        userId: "",
        parentId: null,
        createdAt: new Date().toISOString(),
        isDeleted: false,
        ...opts,
      },
      true,
    );
    return id;
  }

  updateFolder(id: string, patch: FolderPatch) {
    this.write("folders", id, patch);
  }

  /** Contents move up a level, like the desktop app. Returns an undo. */
  deleteFolder(id: string): () => void {
    const { folders, notes } = this.snapshot;
    const folder = folders.find((f) => f.id === id);
    if (!folder) return () => undefined;
    const children = folders.filter((f) => f.parentId === id);
    const inside = notes.filter((n) => n.folderId === id);
    for (const child of children) {
      this.updateFolder(child.id, {
        parentId: folder.parentId,
        ...(folder.parentId ? {} : { para: folder.para, archivedAt: folder.archivedAt }),
      });
    }
    for (const note of inside) {
      this.updateNote(note.id, {
        folderId: folder.parentId,
        // Deleting an archived space must not flood the inbox.
        ...(folder.archivedAt && !note.archivedAt ? { archivedAt: folder.archivedAt } : {}),
      });
    }
    this.updateFolder(id, { isDeleted: true });
    return () => {
      this.updateFolder(id, { isDeleted: false });
      for (const c of children) {
        this.updateFolder(c.id, {
          parentId: id,
          para: c.para ?? null,
          archivedAt: c.archivedAt ?? null,
        });
      }
      for (const n of inside) {
        this.updateNote(n.id, { folderId: id, archivedAt: n.archivedAt ?? null });
      }
    };
  }

  createHabit(opts: Pick<Habit, "name" | "cadence" | "weekdays">) {
    const id = newId();
    this.write(
      "habits",
      id,
      { id, userId: "", createdAt: new Date().toISOString(), isDeleted: false, ...opts },
      true,
    );
  }

  updateHabit(id: string, patch: Partial<Pick<Habit, "name" | "isDeleted">>) {
    this.write("habits", id, patch);
  }

  setCheckIn(habitId: string, date: string, completed: boolean) {
    const existing = this.snapshot.checkins.find((c) => c.habitId === habitId && c.date === date);
    const id = existing?.id ?? `${habitId}_${date}`;
    this.write(
      "checkins",
      id,
      {
        id,
        userId: "",
        habitId,
        date,
        completed,
        ...(existing ? {} : { createdAt: new Date().toISOString() }),
      },
      !existing,
    );
  }

  exportAll() {
    const { notes, folders, habits, checkins } = this.snapshot;
    return { app: "my-notes", version: 1, exportedAt: new Date().toISOString(), folders, notes, habits, checkins };
  }
}

let active: Store | null = null;

export function setActiveStore(store: Store | null) {
  active = store;
}

/** The signed-in user's store. Only call below <App>'s signed-in branch. */
export function getStore(): Store {
  if (!active) throw new Error("No active store");
  return active;
}

export function useData(): Snapshot {
  const store = getStore();
  return useSyncExternalStore(store.subscribe, store.get);
}

