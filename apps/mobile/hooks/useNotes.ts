import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  emptyNoteContent,
  noteFullText,
  notePreviewText,
  type Folder,
  type Note,
  type NoteContent,
} from "@notetaker/shared";
import {
  createNote,
  updateNote,
  softDeleteNote,
  subscribeToNotes,
  createFolder,
  updateFolder,
  softDeleteFolder,
  subscribeToFolders,
} from "@notetaker/firebase";

export type SearchHit = {
  note: Note;
  matchIn: "title" | "body" | "both";
  snippet: string;
};

export function useNotes(userId: string | null) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!userId) {
      setNotes([]);
      setFolders([]);
      return;
    }
    const unsubNotes = subscribeToNotes(userId, setNotes);
    const unsubFolders = subscribeToFolders(userId, setFolders);
    return () => {
      unsubNotes();
      unsubFolders();
    };
  }, [userId]);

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

  const create = useCallback(
    async (opts?: {
      title?: string;
      content?: NoteContent;
      folderId?: string | null;
    }) => {
      if (!userId) throw new Error("Sign in required");
      const title = opts?.title ?? "Untitled";
      const content = opts?.content ?? emptyNoteContent();
      const folderId = opts?.folderId ?? null;
      const id = await createNote(userId, { title, content, folderId });
      const now = new Date();
      // Optimistic insert so note/[id] can open before the snapshot lands.
      setNotes((prev) => {
        if (prev.some((n) => n.id === id)) return prev;
        return [
          {
            id,
            userId,
            title,
            content,
            folderId,
            createdAt: now,
            updatedAt: now,
            isDeleted: false,
          },
          ...prev,
        ];
      });
      return id;
    },
    [userId],
  );

  const persist = useCallback(
    (
      noteId: string,
      patch: { title?: string; content?: NoteContent; folderId?: string | null },
    ) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setSaving(true);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId ? { ...n, ...patch, updatedAt: new Date() } : n,
        ),
      );
      saveTimer.current = setTimeout(async () => {
        try {
          await updateNote(noteId, patch);
        } finally {
          setSaving(false);
        }
      }, 450);
    },
    [],
  );

  const moveNote = useCallback(async (noteId: string, folderId: string | null) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId ? { ...n, folderId, updatedAt: new Date() } : n,
      ),
    );
    await updateNote(noteId, { folderId });
  }, []);

  const remove = useCallback(async (noteId: string) => {
    await softDeleteNote(noteId);
  }, []);

  const createFolderItem = useCallback(
    async (opts?: { name?: string; parentId?: string | null }) => {
      if (!userId) throw new Error("Sign in required");
      return createFolder(userId, {
        name: opts?.name ?? "New folder",
        parentId: opts?.parentId ?? null,
      });
    },
    [userId],
  );

  const renameFolderItem = useCallback(async (folderId: string, name: string) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId ? { ...f, name, updatedAt: new Date() } : f,
      ),
    );
    await updateFolder(folderId, { name });
  }, []);

  const removeFolderItem = useCallback(
    async (folderId: string) => {
      const folder = folders.find((f) => f.id === folderId);
      const parentId = folder?.parentId ?? null;
      const notesInFolder = notes.filter((n) => n.folderId === folderId);
      for (const note of notesInFolder) {
        await updateNote(note.id, { folderId: parentId });
      }
      await softDeleteFolder(folderId);
    },
    [folders, notes],
  );

  return {
    notes,
    folders,
    search,
    setSearch,
    searchHits,
    create,
    persist,
    moveNote,
    remove,
    createFolderItem,
    renameFolderItem,
    removeFolderItem,
    saving,
  };
}
