import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  emptyNoteContent,
  newId,
  noteFullText,
  notePreviewText,
  compareNotes,
  nextNoteSortOrder,
  type Folder,
  type Note,
  type NoteContent,
} from "@notetaker/shared";
import {
  createNote,
  updateNote,
  updateNoteSortOrder,
  softDeleteNote,
  subscribeToNotes,
  fetchNotesOnce,
  createFolder,
  updateFolder,
  softDeleteFolder,
  subscribeToFolders,
  type SnapshotMeta,
} from "@notetaker/firebase";
import {
  createLocalNote,
  deleteLocalNote,
  listLocalNotes,
  updateLocalNote,
} from "@/lib/localNotes";
import {
  createLocalFolder,
  deleteLocalFolder,
  listLocalFolders,
  updateLocalFolder,
} from "@/lib/localFolders";
import {
  getLastUserId,
  loadCachedFolders,
  loadCachedNotes,
  loadPendingNotes,
  rememberUserId,
  removePendingNote,
  saveCachedFolders,
  saveCachedNotes,
  upsertPendingNote,
} from "@/lib/cloudNoteCache";

export type SearchHit = {
  note: Note;
  matchIn: "title" | "body" | "both";
  snippet: string;
};

function ts(value: Note["updatedAt"]): number {
  return new Date(value).getTime();
}

function mergeById(base: Note[], extra: Note[]): Note[] {
  const map = new Map<string, Note>();
  for (const n of base) {
    if (!n.isDeleted) map.set(n.id, n);
  }
  for (const n of extra) {
    if (n.isDeleted) {
      map.delete(n.id);
      continue;
    }
    const prev = map.get(n.id);
    if (!prev || ts(n.updatedAt) >= ts(prev.updatedAt)) map.set(n.id, n);
  }
  return [...map.values()].sort(compareNotes);
}

/**
 * Merge cloud snapshots carefully.
 * Never drop local/pending notes just because a snapshot briefly looks empty.
 * Union local + remote so folder notes cannot vanish after re-login.
 */
function textLen(content: NoteContent | undefined): number {
  return noteFullText(content ?? []).trim().length;
}

function pickContent(local: Note, remote: Note, dirty: boolean): NoteContent {
  const localLen = textLen(local.content);
  const remoteLen = textLen(remote.content);
  if (dirty && localLen > 0) return local.content;
  if (remoteLen === 0 && localLen > 0) return local.content;
  if (dirty && localLen >= remoteLen) return local.content;
  if (ts(local.updatedAt) > ts(remote.updatedAt) && localLen >= remoteLen) {
    return local.content;
  }
  return remote.content?.length ? remote.content : local.content;
}

function mergeCloudNotes(
  prev: Note[],
  incoming: Note[],
  _meta: SnapshotMeta | undefined,
  pendingIds: Set<string>,
  deletedIds: Set<string>,
  dirtyIds: Set<string>,
): Note[] {
  const incomingLive = incoming.filter((n) => !n.isDeleted && !deletedIds.has(n.id));

  if (incomingLive.length === 0 && prev.length > 0) {
    return prev.filter((n) => !deletedIds.has(n.id));
  }

  const byId = new Map<string, Note>();

  for (const local of prev) {
    if (deletedIds.has(local.id) || local.isDeleted) continue;
    byId.set(local.id, local);
  }

  for (const remote of incomingLive) {
    const local = byId.get(remote.id);
    if (!local) {
      byId.set(remote.id, remote);
      continue;
    }
    const dirty = dirtyIds.has(local.id);
    const keepLocalMeta = dirty || ts(local.updatedAt) > ts(remote.updatedAt);
    const chosen: Note = keepLocalMeta
      ? {
          ...remote,
          ...local,
          folderId: local.folderId ?? remote.folderId ?? null,
          sortOrder: local.sortOrder ?? remote.sortOrder,
          content: pickContent(local, remote, dirty),
          title: local.title || remote.title,
        }
      : {
          ...remote,
          folderId: remote.folderId ?? local.folderId ?? null,
          sortOrder: remote.sortOrder ?? local.sortOrder,
          title: remote.title || local.title,
          content: pickContent(local, remote, dirty),
        };
    byId.set(remote.id, chosen);
    pendingIds.delete(remote.id);
  }

  return [...byId.values()].sort(compareNotes);
}

export function useNotes(userId: string | null, useCloud: boolean) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingIds = useRef(new Set<string>());
  const deletedIds = useRef(new Set<string>());
  const dirtyIds = useRef(new Set<string>());
  const notesRef = useRef<Note[]>([]);
  notesRef.current = notes;
  const lastCloudUserId = useRef<string | null>(getLastUserId());

  const refreshLocal = useCallback(() => {
    setNotes(listLocalNotes());
    setFolders(listLocalFolders());
  }, []);

  const flushPending = useCallback(async (uid: string) => {
    const pending = loadPendingNotes(uid);
    for (const note of pending) {
      try {
        await createNote(uid, {
          id: note.id,
          title: note.title,
          content: note.content,
          folderId: note.folderId ?? null,
          sortOrder: note.sortOrder,
        });
        removePendingNote(uid, note.id);
        pendingIds.current.delete(note.id);
      } catch (error) {
        console.error("Pending note sync still failing:", note.id, error);
      }
    }
  }, []);

  useEffect(() => {
    // Explicit local-only mode (no signed-in cloud user).
    if (!useCloud || !userId) {
      // Auth flicker / signed out: NEVER wipe the last cloud user's notes.
      // Keep showing cached cloud notes until a real local-only session is used
      // without a remembered cloud user — or fall back to local notes only
      // when there was never a cloud session on this device.
      const remembered = lastCloudUserId.current ?? getLastUserId();
      if (remembered) {
        const cachedNotes = mergeById(
          loadCachedNotes(remembered),
          loadPendingNotes(remembered),
        );
        const cachedFolders = loadCachedFolders(remembered);
        if (cachedNotes.length > 0) setNotes(cachedNotes);
        if (cachedFolders.length > 0) setFolders(cachedFolders);
        return;
      }
      pendingIds.current.clear();
      deletedIds.current.clear();
      refreshLocal();
      setSelectedId((prev) => prev ?? listLocalNotes()[0]?.id ?? null);
      return;
    }

    rememberUserId(userId);
    lastCloudUserId.current = userId;

    const cachedNotes = mergeById(loadCachedNotes(userId), loadPendingNotes(userId));
    const cachedFolders = loadCachedFolders(userId);
    for (const n of loadPendingNotes(userId)) pendingIds.current.add(n.id);

    if (cachedNotes.length > 0) {
      setNotes(cachedNotes);
      setSelectedId((prev) => {
        if (prev && cachedNotes.some((n) => n.id === prev)) return prev;
        return prev ?? cachedNotes[0]?.id ?? null;
      });
    }
    if (cachedFolders.length > 0) setFolders(cachedFolders);

    void flushPending(userId);

    const unsubNotes = subscribeToNotes(
      userId,
      (cloudNotes, meta) => {
        setNotes((prev) => {
          const next = mergeCloudNotes(
            prev,
            cloudNotes,
            meta,
            pendingIds.current,
            deletedIds.current,
            dirtyIds.current,
          );
          for (const note of cloudNotes) {
            pendingIds.current.delete(note.id);
            removePendingNote(userId, note.id);
          }
          saveCachedNotes(userId, next);
          return next;
        });
        setSelectedId((prev) => {
          if (prev && deletedIds.current.has(prev)) {
            return cloudNotes[0]?.id ?? null;
          }
          if (prev) return prev;
          return cloudNotes[0]?.id ?? null;
        });

        // Safety net: live snapshot empty but we know we had notes → re-fetch once.
        if (cloudNotes.length === 0 && !meta?.fromCache) {
          void fetchNotesOnce(userId)
            .then((fetched) => {
              if (fetched.length === 0) return;
              setNotes((prev) => {
                const next = mergeCloudNotes(
                  prev,
                  fetched,
                  { fromCache: false, hasPendingWrites: false },
                  pendingIds.current,
                  deletedIds.current,
                  dirtyIds.current,
                );
                saveCachedNotes(userId, next);
                return next;
              });
            })
            .catch((error) => console.error("Notes re-fetch failed:", error));
        }
      },
      (error) => {
        console.error("Notes sync error:", error);
        const cached = mergeById(loadCachedNotes(userId), loadPendingNotes(userId));
        if (cached.length > 0) {
          setNotes((prev) => (prev.length >= cached.length ? prev : cached));
        }
        // Try a direct fetch even when the listener errors.
        void fetchNotesOnce(userId)
          .then((fetched) => {
            if (fetched.length === 0) return;
            setNotes((prev) => {
              const next = mergeById(prev, fetched);
              saveCachedNotes(userId, next);
              return next;
            });
          })
          .catch(() => undefined);
      },
    );

    const unsubFolders = subscribeToFolders(
      userId,
      (cloudFolders) => {
        setFolders((prev) => {
          if (cloudFolders.length === 0 && prev.length > 0) {
            return prev;
          }
          const cloudIds = new Set(cloudFolders.map((f) => f.id));
          const now = Date.now();
          const optimistic = prev.filter(
            (f) =>
              !cloudIds.has(f.id) &&
              now - new Date(f.createdAt).getTime() < 12_000,
          );
          const next = [...cloudFolders, ...optimistic].sort((a, b) =>
            a.name.localeCompare(b.name),
          );
          saveCachedFolders(userId, next);
          return next;
        });
      },
      (error) => {
        console.error("Folders sync error:", error);
        const cached = loadCachedFolders(userId);
        if (cached.length > 0) {
          setFolders((prev) => (prev.length > 0 ? prev : cached));
        }
      },
    );

    return () => {
      unsubNotes();
      unsubFolders();
    };
  }, [useCloud, userId, refreshLocal, flushPending]);

  const selected = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId],
  );

  const searchHits = useMemo((): SearchHit[] => {
    const q = search.trim().toLowerCase();
    if (!q) return [];

    return notes
      .map((n) => {
        const title = (n.title || "Untitled").toLowerCase();
        const body = noteFullText(n.content).toLowerCase();
        const inTitle = title.includes(q);
        const inBody = body.includes(q);
        if (!inTitle && !inBody) return null;

        let snippet = notePreviewText(n.content, 140);
        if (inBody) {
          const idx = body.indexOf(q);
          const start = Math.max(0, idx - 40);
          const slice = noteFullText(n.content).slice(start, start + 140);
          snippet = `${start > 0 ? "…" : ""}${slice}${slice.length >= 140 ? "…" : ""}`;
        }

        return {
          note: n,
          matchIn: inTitle && inBody ? "both" : inTitle ? "title" : "body",
          snippet,
        } satisfies SearchHit;
      })
      .filter((x): x is SearchHit => x !== null);
  }, [notes, search]);

  const notesInActiveFolder = useMemo(() => {
    if (activeFolderId === null) return notes;
    return notes.filter((n) => (n.folderId ?? null) === activeFolderId);
  }, [notes, activeFolderId]);

  const create = useCallback(
    async (opts?: {
      title?: string;
      content?: NoteContent;
      folderId?: string | null;
    }) => {
      const folderId = opts?.folderId !== undefined ? opts.folderId : activeFolderId;
      const title = opts?.title ?? "Untitled";
      const content = opts?.content ?? emptyNoteContent();
      const now = new Date();
      const sortOrder = nextNoteSortOrder(notesRef.current, folderId ?? null);

      if (useCloud && userId) {
        const id = newId();
        const optimistic: Note = {
          id,
          userId,
          title,
          content,
          folderId: folderId ?? null,
          sortOrder,
          createdAt: now,
          updatedAt: now,
          isDeleted: false,
        };
        pendingIds.current.add(id);
        deletedIds.current.delete(id);
        upsertPendingNote(userId, optimistic);
        setNotes((prev) => {
          const next = [optimistic, ...prev.filter((n) => n.id !== id)].sort(compareNotes);
          saveCachedNotes(userId, next);
          return next;
        });
        setActiveFolderId(folderId ?? null);
        setSelectedId(id);
        try {
          await createNote(userId, {
            id,
            title,
            content,
            folderId: folderId ?? null,
            sortOrder,
          });
          removePendingNote(userId, id);
          pendingIds.current.delete(id);
        } catch (error) {
          // Note stays in pending queue + cache until sync succeeds.
          console.error("Cloud create failed, note kept pending:", error);
          throw error;
        }
        return id;
      }

      const note = createLocalNote({
        title,
        content,
        folderId,
        sortOrder,
        userId: userId ?? "local",
      });
      refreshLocal();
      setActiveFolderId(folderId ?? null);
      setSelectedId(note.id);
      return note.id;
    },
    [useCloud, userId, refreshLocal, activeFolderId],
  );

  const dirtyClearTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const persist = useCallback(
    (
      noteId: string,
      patch: { title?: string; content?: NoteContent; folderId?: string | null },
    ) => {
      const existing = notesRef.current.find((n) => n.id === noteId);
      if (patch.content !== undefined && existing) {
        const nextLen = textLen(patch.content);
        const prevLen = textLen(existing.content);
        // Stale/empty editors in another window must not wipe real text.
        if (prevLen > 0 && nextLen === 0 && !dirtyIds.current.has(noteId)) {
          return;
        }
      }

      if (patch.content !== undefined) {
        dirtyIds.current.add(noteId);
        const prevTimer = dirtyClearTimers.current.get(noteId);
        if (prevTimer) clearTimeout(prevTimer);
      }

      if (saveTimer.current) clearTimeout(saveTimer.current);
      setSaving(true);

      setNotes((prev) => {
        const next = prev.map((n) =>
          n.id === noteId
            ? {
                ...n,
                ...patch,
                folderId:
                  patch.folderId !== undefined ? patch.folderId : (n.folderId ?? null),
                updatedAt: new Date(),
              }
            : n,
        );
        if (useCloud && userId) {
          saveCachedNotes(userId, next);
          const pending = next.find((n) => n.id === noteId && pendingIds.current.has(n.id));
          if (pending) upsertPendingNote(userId, pending);
        }
        return next;
      });

      saveTimer.current = setTimeout(async () => {
        try {
          if (useCloud && userId) {
            if (pendingIds.current.has(noteId)) {
              const current = loadPendingNotes(userId).find((n) => n.id === noteId);
              if (current) {
                await createNote(userId, {
                  id: current.id,
                  title: patch.title ?? current.title,
                  content: patch.content ?? current.content,
                  folderId:
                    patch.folderId !== undefined
                      ? patch.folderId
                      : (current.folderId ?? null),
                  sortOrder: current.sortOrder,
                });
                removePendingNote(userId, noteId);
                pendingIds.current.delete(noteId);
              } else {
                await updateNote(noteId, patch);
              }
            } else {
              await updateNote(noteId, patch);
            }
          } else {
            updateLocalNote(noteId, patch);
          }
        } catch (error) {
          console.error("Save failed; latest text is still on this device:", error);
        } finally {
          setSaving(false);
          if (patch.content !== undefined) {
            const timer = setTimeout(() => {
              dirtyIds.current.delete(noteId);
              dirtyClearTimers.current.delete(noteId);
            }, 2000);
            dirtyClearTimers.current.set(noteId, timer);
          }
        }
      }, 500);
    },
    [useCloud, userId],
  );

  const moveNote = useCallback(
    async (noteId: string, folderId: string | null) => {
      const sortOrder = nextNoteSortOrder(
        notesRef.current.filter((n) => n.id !== noteId),
        folderId,
      );
      setNotes((prev) => {
        const next = prev
          .map((n) =>
            n.id === noteId ? { ...n, folderId, sortOrder, updatedAt: new Date() } : n,
          )
          .sort(compareNotes);
        if (useCloud && userId) saveCachedNotes(userId, next);
        return next;
      });
      if (useCloud && userId) {
        await updateNote(noteId, { folderId, sortOrder });
      } else {
        updateLocalNote(noteId, { folderId, sortOrder });
      }
    },
    [useCloud, userId],
  );

  /** Place a note before/after another note (same or different folder). */
  const placeNote = useCallback(
    async (
      draggedId: string,
      targetNoteId: string,
      position: "before" | "after",
    ) => {
      if (draggedId === targetNoteId) return;
      const current = notesRef.current;
      const target = current.find((n) => n.id === targetNoteId);
      const dragged = current.find((n) => n.id === draggedId);
      if (!target || !dragged) return;

      const folderId = target.folderId ?? null;
      const siblings = current
        .filter((n) => (n.folderId ?? null) === folderId && n.id !== draggedId)
        .sort(compareNotes);
      const targetIdx = siblings.findIndex((n) => n.id === targetNoteId);
      if (targetIdx < 0) return;
      const insertAt = position === "before" ? targetIdx : targetIdx + 1;
      const ordered = [...siblings];
      ordered.splice(insertAt, 0, { ...dragged, folderId });

      const now = new Date();
      const orderById = new Map(
        ordered.map((n, index) => [n.id, (index + 1) * 1000] as const),
      );

      setNotes((prev) => {
        const next = prev
          .map((n) => {
            const sortOrder = orderById.get(n.id);
            if (sortOrder === undefined) return n;
            return {
              ...n,
              folderId: n.id === draggedId ? folderId : n.folderId,
              sortOrder,
              ...(n.id === draggedId ? { updatedAt: now } : {}),
            };
          })
          .sort(compareNotes);
        if (useCloud && userId) saveCachedNotes(userId, next);
        return next;
      });

      const writes = ordered.map((n) => {
        const sortOrder = orderById.get(n.id)!;
        if (n.id === draggedId) {
          const patch = { sortOrder, folderId };
          if (useCloud && userId) return updateNote(n.id, patch);
          updateLocalNote(n.id, patch);
          return Promise.resolve();
        }
        if (useCloud && userId) return updateNoteSortOrder(n.id, sortOrder);
        updateLocalNote(n.id, { sortOrder });
        return Promise.resolve();
      });
      await Promise.all(writes);
    },
    [useCloud, userId],
  );

  const remove = useCallback(
    async (noteId: string) => {
      deletedIds.current.add(noteId);
      pendingIds.current.delete(noteId);
      if (useCloud && userId) removePendingNote(userId, noteId);
      setNotes((prev) => {
        const next = prev.filter((n) => n.id !== noteId);
        if (useCloud && userId) {
          // Explicit delete: allow cache to shrink.
          try {
            localStorage.setItem(
              `mynotes.cache.notes.${userId}`,
              JSON.stringify(next),
            );
          } catch {
            // ignore
          }
        }
        return next;
      });
      if (useCloud && userId) {
        await softDeleteNote(noteId);
      } else {
        deleteLocalNote(noteId);
        refreshLocal();
      }
      setSelectedId((prev) => (prev === noteId ? null : prev));
    },
    [useCloud, userId, refreshLocal],
  );

  const createFolderItem = useCallback(
    async (opts?: { name?: string; parentId?: string | null }) => {
      const name = opts?.name ?? "New folder";
      const parentId = opts?.parentId ?? null;
      const now = new Date();

      if (useCloud && userId) {
        const id = newId();
        const optimistic: Folder = {
          id,
          userId,
          name,
          parentId,
          createdAt: now,
          updatedAt: now,
          isDeleted: false,
        };
        setFolders((prev) => {
          const next = [...prev.filter((f) => f.id !== id), optimistic].sort((a, b) =>
            a.name.localeCompare(b.name),
          );
          saveCachedFolders(userId, next);
          return next;
        });
        setSelectedId(null);
        setActiveFolderId(id);
        try {
          await createFolder(userId, { id, name, parentId });
        } catch (error) {
          console.error("Cloud folder create failed:", error);
          throw error;
        }
        return id;
      }

      const folder = createLocalFolder({
        name,
        parentId,
        userId: userId ?? "local",
      });
      refreshLocal();
      setSelectedId(null);
      setActiveFolderId(folder.id);
      return folder.id;
    },
    [useCloud, userId, refreshLocal],
  );

  const renameFolderItem = useCallback(
    async (folderId: string, name: string) => {
      setFolders((prev) =>
        prev.map((f) =>
          f.id === folderId ? { ...f, name, updatedAt: new Date() } : f,
        ),
      );
      if (useCloud && userId) {
        await updateFolder(folderId, { name });
      } else {
        updateLocalFolder(folderId, { name });
      }
    },
    [useCloud, userId],
  );

  const removeFolderItem = useCallback(
    async (folderId: string) => {
      const folder = folders.find((f) => f.id === folderId);
      const parentId = folder?.parentId ?? null;

      const childFolders = folders.filter((f) => f.parentId === folderId);
      for (const child of childFolders) {
        if (useCloud && userId) {
          await updateFolder(child.id, { parentId });
        } else {
          updateLocalFolder(child.id, { parentId });
        }
      }

      const notesInFolder = notes.filter((n) => n.folderId === folderId);
      for (const note of notesInFolder) {
        if (useCloud && userId) {
          await updateNote(note.id, { folderId: parentId });
        } else {
          updateLocalNote(note.id, { folderId: parentId });
        }
      }

      if (useCloud && userId) {
        await softDeleteFolder(folderId);
      } else {
        deleteLocalFolder(folderId);
        refreshLocal();
      }

      if (activeFolderId === folderId) setActiveFolderId(parentId);
    },
    [useCloud, userId, folders, notes, activeFolderId, refreshLocal],
  );

  return {
    notes: notesInActiveFolder,
    allNotes: notes,
    folders,
    searchHits,
    selected,
    selectedId,
    setSelectedId,
    activeFolderId,
    setActiveFolderId,
    search,
    setSearch,
    create,
    persist,
    moveNote,
    placeNote,
    remove,
    createFolderItem,
    renameFolderItem,
    removeFolderItem,
    saving,
  };
}
