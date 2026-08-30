import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  buildFolderTree,
  compareNotes,
  folderPath,
  notePreviewText,
  type Folder,
  type FolderTreeNode,
  type Note,
} from "@notetaker/shared";
import { formatRelativeDate, cn } from "@/lib/utils";
import type { SearchHit } from "@/hooks/useNotes";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import {
  ChevronDown,
  ChevronRight,
  FilePlus,
  FileText,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Mic,
  Plus,
  Search,
  Settings,
  Trash2,
} from "lucide-react";

const NOTE_DRAG_TYPE = "application/x-notetaker-note";

type DropTarget =
  | null
  | { kind: "folder"; folderId: string | null }
  | { kind: "note"; noteId: string; edge: "before" | "after" };

export type AppViewMode = "notes" | "habits";

interface Props {
  allNotes: Note[];
  folders: Folder[];
  searchHits: SearchHit[];
  selectedId: string | null;
  activeFolderId: string | null;
  search: string;
  onSearch: (q: string) => void;
  onSelect: (id: string | null) => void;
  onSelectFolder: (id: string | null) => void;
  onCreateNote: (folderId?: string | null) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameFolder: (id: string, name: string) => void;
  onRenameNote: (id: string, title: string) => void;
  onDeleteFolder: (id: string) => void;
  onMoveNote: (noteId: string, folderId: string | null) => void;
  onPlaceNote: (
    draggedId: string,
    targetNoteId: string,
    position: "before" | "after",
  ) => void;
  onDeleteNote: (id: string) => void;
  onOpenSettings: () => void;
  onToggleVoice: () => void;
  focusMode: boolean;
  viewMode: AppViewMode;
  onViewModeChange: (mode: AppViewMode) => void;
  habitNames?: string[];
  habitsDueToday?: number;
  habitsDoneToday?: number;
}

function InlineRename({
  value,
  onCommit,
  onCancel,
}: {
  value: string;
  onCommit: (next: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);

  const commit = () => {
    const next = draft.trim();
    if (!next || next === value) {
      onCancel();
      return;
    }
    onCommit(next);
  };

  return (
    <input
      ref={ref}
      className="h-7 min-w-0 flex-1 rounded-md border border-accent/40 bg-black/30 px-1.5 text-[13px] font-medium tracking-tight text-ink-bright outline-none"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          onCancel();
        }
      }}
    />
  );
}

function readNoteDragId(e: DragEvent): string | null {
  return e.dataTransfer.getData(NOTE_DRAG_TYPE) || null;
}

function isNoteDrag(e: DragEvent): boolean {
  return [...e.dataTransfer.types].includes(NOTE_DRAG_TYPE);
}

function NoteRow({
  note,
  depth,
  selected,
  folderId,
  dropTarget,
  onSelect,
  onRenameNote,
  onDeleteNote,
  onPlaceNote,
  onDragStartNote,
  onSetDropTarget,
}: {
  note: Note;
  depth: number;
  selected: boolean;
  folderId: string | null;
  dropTarget: DropTarget;
  onSelect: (id: string | null) => void;
  onRenameNote: (id: string, title: string) => void;
  onDeleteNote: (id: string) => void;
  onPlaceNote: (
    draggedId: string,
    targetNoteId: string,
    position: "before" | "after",
  ) => void;
  onDragStartNote: () => void;
  onSetDropTarget: (id: DropTarget) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const title = note.title || "Untitled";
  const dropBefore =
    dropTarget?.kind === "note" &&
    dropTarget.noteId === note.id &&
    dropTarget.edge === "before";
  const dropAfter =
    dropTarget?.kind === "note" &&
    dropTarget.noteId === note.id &&
    dropTarget.edge === "after";

  return (
    <div
      draggable={!renaming}
      onDragStart={(e) => {
        if (renaming) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.setData(NOTE_DRAG_TYPE, note.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStartNote();
      }}
      onDragOver={(e) => {
        if (!isNoteDrag(e) || renaming) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const edge = e.clientY < rect.top + rect.height / 2 ? "before" : "after";
        onSetDropTarget({ kind: "note", noteId: note.id, edge });
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const noteId = readNoteDragId(e);
        const edge =
          dropTarget?.kind === "note" && dropTarget.noteId === note.id
            ? dropTarget.edge
            : e.clientY <
                (e.currentTarget as HTMLElement).getBoundingClientRect().top +
                  (e.currentTarget as HTMLElement).getBoundingClientRect().height / 2
              ? "before"
              : "after";
        onSetDropTarget(null);
        if (!noteId || noteId === note.id) return;
        onPlaceNote(noteId, note.id, edge);
      }}
      data-note-id={note.id}
      className={cn(
        "group relative flex h-[32px] items-center rounded-md pr-1 text-[13px] transition",
        renaming ? "cursor-text" : "cursor-grab active:cursor-grabbing",
        selected
          ? "tree-row-selected text-ink-bright"
          : "text-[#c9c4ce] hover:bg-white/[0.04]",
        dropBefore && "shadow-[inset_0_2px_0_0_#e8a87c]",
        dropAfter && "shadow-[inset_0_-2px_0_0_#e8a87c]",
      )}
      style={{ paddingLeft: 8 + depth * 14 }}
      title="Drag up or down to rearrange"
    >
      <div
        className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
        onClick={() => {
          if (!renaming) onSelect(note.id);
        }}
        onDoubleClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelect(note.id);
          setRenaming(true);
        }}
        title={notePreviewText(note.content) || "Empty note"}
      >
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-ink-muted/50 opacity-0 group-hover:opacity-100" />
        <FileText className="h-3.5 w-3.5 shrink-0 text-accent/80" />
        {renaming ? (
          <InlineRename
            value={title === "Untitled" ? "" : note.title}
            onCommit={(next) => {
              onRenameNote(note.id, next);
              setRenaming(false);
            }}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <>
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium tracking-tight">{title}</div>
            </div>
            <span className="shrink-0 text-[10px] text-ink-muted opacity-70 group-hover:opacity-100">
              {formatRelativeDate(note.updatedAt)}
            </span>
          </>
        )}
      </div>
      {!renaming && (
        <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
          <button
            type="button"
            className="rounded-md p-1 text-ink-muted hover:bg-red-500/15 hover:text-red-400"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteNote(note.id);
            }}
            title="Delete note"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function FolderBranch({
  node,
  depth,
  notesByFolder,
  selectedId,
  activeFolderId,
  expanded,
  dropTarget,
  onToggle,
  onSelectFolder,
  onSelectNote,
  onCreateNote,
  onCreateSubfolder,
  onRename,
  onRenameNote,
  onDeleteFolder,
  onMoveNote,
  onPlaceNote,
  onDeleteNote,
  onDragStartNote,
  onSetDropTarget,
}: {
  node: FolderTreeNode;
  depth: number;
  notesByFolder: Map<string | null, Note[]>;
  selectedId: string | null;
  activeFolderId: string | null;
  expanded: Set<string>;
  dropTarget: DropTarget;
  onToggle: (id: string) => void;
  onSelectFolder: (id: string | null) => void;
  onSelectNote: (id: string | null) => void;
  onCreateNote: (folderId: string) => void;
  onCreateSubfolder: (parentId: string) => void;
  onRename: (id: string, name: string) => void;
  onRenameNote: (id: string, title: string) => void;
  onDeleteFolder: (id: string) => void;
  onMoveNote: (noteId: string, folderId: string | null) => void;
  onPlaceNote: (
    draggedId: string,
    targetNoteId: string,
    position: "before" | "after",
  ) => void;
  onDeleteNote: (id: string) => void;
  onDragStartNote: () => void;
  onSetDropTarget: (id: DropTarget) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const isOpen = expanded.has(node.id);
  // Folder highlight only when it's the focus — never alongside a selected note.
  const active = activeFolderId === node.id && selectedId === null;
  const childNotes = notesByFolder.get(node.id) ?? [];
  const hasContents = node.children.length > 0 || childNotes.length > 0;
  const isDropTarget =
    dropTarget?.kind === "folder" && dropTarget.folderId === node.id;

  const openFolder = () => {
    onSelectNote(null);
    onSelectFolder(node.id);
    if (!isOpen) onToggle(node.id);
  };

  const acceptNoteDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const noteId = readNoteDragId(e);
    onSetDropTarget(null);
    if (!noteId) return;
    onMoveNote(noteId, node.id);
    if (!isOpen) onToggle(node.id);
  };

  return (
    <div>
      <div
        data-folder-id={node.id}
        className={cn(
          "group flex h-[32px] items-center gap-0.5 rounded-md pr-1 text-[13px] transition",
          isDropTarget
            ? "tree-row-drop text-ink-bright"
            : active
              ? "tree-row-selected text-ink-bright"
              : "text-[#c9c4ce] hover:bg-white/[0.04]",
        )}
        style={{ paddingLeft: 4 + depth * 14 }}
        onDragOver={(e) => {
          if (!isNoteDrag(e) || renaming) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          onSetDropTarget({ kind: "folder", folderId: node.id });
        }}
        onDrop={acceptNoteDrop}
      >
        <button
          type="button"
          className="flex h-7 w-5 shrink-0 items-center justify-center text-ink-muted"
          onClick={() => {
            onToggle(node.id);
          }}
          aria-label={isOpen ? "Collapse folder" : "Expand folder"}
        >
          {hasContents ? (
            isOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )
          ) : (
            <span className="w-3.5" />
          )}
        </button>
        <div
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left"
          onClick={() => {
            if (!renaming) openFolder();
          }}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onSelectFolder(node.id);
            setRenaming(true);
          }}
        >
          {isOpen ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-accent" />
          ) : (
            <FolderIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
          )}
          {renaming ? (
            <InlineRename
              value={node.name}
              onCommit={(next) => {
                onRename(node.id, next);
                setRenaming(false);
              }}
              onCancel={() => setRenaming(false)}
            />
          ) : (
            <>
              <span className="truncate font-medium tracking-tight">{node.name}</span>
              {(childNotes.length > 0 || node.children.length > 0) && (
                <span className="ml-auto shrink-0 text-[11px] text-ink-muted">
                  {childNotes.length + node.children.length}
                </span>
              )}
            </>
          )}
        </div>
        {!renaming && (
          <>
            <button
              type="button"
              className="hidden h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-white/10 hover:text-white group-hover:flex"
              title="New note in folder"
              onClick={(e) => {
                e.stopPropagation();
                onCreateNote(node.id);
              }}
            >
              <FilePlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="hidden h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-white/10 hover:text-white group-hover:flex"
              title="New subfolder"
              onClick={(e) => {
                e.stopPropagation();
                onCreateSubfolder(node.id);
              }}
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="hidden h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-red-500/15 hover:text-red-400 group-hover:flex"
              title="Delete folder"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteFolder(node.id);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>

      {isOpen && (
        <div className="relative">
          {node.children.map((child) => (
            <FolderBranch
              key={child.id}
              node={child}
              depth={depth + 1}
              notesByFolder={notesByFolder}
              selectedId={selectedId}
              activeFolderId={activeFolderId}
              expanded={expanded}
              dropTarget={dropTarget}
              onToggle={onToggle}
              onSelectFolder={onSelectFolder}
              onSelectNote={onSelectNote}
              onCreateNote={onCreateNote}
              onCreateSubfolder={onCreateSubfolder}
              onRename={onRename}
              onRenameNote={onRenameNote}
              onDeleteFolder={onDeleteFolder}
              onMoveNote={onMoveNote}
              onPlaceNote={onPlaceNote}
              onDeleteNote={onDeleteNote}
              onDragStartNote={onDragStartNote}
              onSetDropTarget={onSetDropTarget}
            />
          ))}
          {childNotes.map((note) => (
            <NoteRow
              key={note.id}
              note={note}
              depth={depth + 1}
              selected={note.id === selectedId}
              folderId={node.id}
              dropTarget={dropTarget}
              onSelect={(id) => {
                onSelectFolder(node.id);
                onSelectNote(id);
              }}
              onRenameNote={onRenameNote}
              onDeleteNote={onDeleteNote}
              onPlaceNote={onPlaceNote}
              onDragStartNote={onDragStartNote}
              onSetDropTarget={onSetDropTarget}
            />
          ))}
          {!hasContents && (
            <p
              className="py-1 text-[11px] text-ink-muted"
              style={{ paddingLeft: 28 + (depth + 1) * 14 }}
              onDragOver={(e) => {
                if (!isNoteDrag(e)) return;
                e.preventDefault();
                e.stopPropagation();
                onSetDropTarget({ kind: "folder", folderId: node.id });
              }}
              onDrop={acceptNoteDrop}
            >
              Empty folder
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function Sidebar({
  allNotes,
  folders,
  searchHits,
  selectedId,
  activeFolderId,
  search,
  onSearch,
  onSelect,
  onSelectFolder,
  onCreateNote,
  onCreateFolder,
  onRenameFolder,
  onRenameNote,
  onDeleteFolder,
  onMoveNote,
  onPlaceNote,
  onDeleteNote,
  onOpenSettings,
  onToggleVoice,
  focusMode,
  viewMode,
  onViewModeChange,
  habitNames = [],
  habitsDueToday = 0,
  habitsDoneToday = 0,
}: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);
  const [draggingNote, setDraggingNote] = useState(false);
  const tree = useMemo(() => buildFolderTree(folders), [folders]);
  const searching = search.trim().length > 0;

  const notesByFolder = useMemo(() => {
    const map = new Map<string | null, Note[]>();
    for (const note of allNotes) {
      const key = note.folderId ?? null;
      const list = map.get(key) ?? [];
      list.push(note);
      map.set(key, list);
    }
    for (const [key, list] of map) {
      map.set(key, [...list].sort(compareNotes));
    }
    return map;
  }, [allNotes]);

  const rootNotes = notesByFolder.get(null) ?? [];

  useEffect(() => {
    const selectedNote = selectedId
      ? allNotes.find((n) => n.id === selectedId)
      : undefined;
    const focusFolderId = selectedNote?.folderId ?? activeFolderId;
    if (!focusFolderId) return;
    const pathIds: string[] = [];
    let current: string | null = focusFolderId;
    const byId = new Map(folders.map((f) => [f.id, f]));
    const seen = new Set<string>();
    while (current && byId.has(current) && !seen.has(current)) {
      seen.add(current);
      pathIds.push(current);
      current = byId.get(current)!.parentId;
    }
    if (!pathIds.length) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const id of pathIds) next.add(id);
      return next;
    });
  }, [activeFolderId, selectedId, allNotes, folders]);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      const target = selectedId
        ? document.querySelector(`[data-note-id="${selectedId}"]`)
        : activeFolderId
          ? document.querySelector(`[data-folder-id="${activeFolderId}"]`)
          : null;
      target?.scrollIntoView({ block: "nearest" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [selectedId, activeFolderId]);

  useEffect(() => {
    if (!draggingNote) return;
    const clear = () => {
      setDraggingNote(false);
      setDropTarget(null);
    };
    window.addEventListener("dragend", clear);
    return () => window.removeEventListener("dragend", clear);
  }, [draggingNote]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (focusMode) return null;

  return (
    <aside className="sidebar-panel flex h-full min-h-0 w-[288px] shrink-0 flex-col overflow-hidden">
      <div className="titlebar-drag flex h-11 items-center px-4 font-display text-[13px] font-semibold tracking-tight text-ink-bright/80">
        My Notes
      </div>

      <div className="titlebar-no-drag space-y-2 px-3 pb-3">
        <div className="flex rounded-[10px] bg-black/25 p-0.5">
          <button
            type="button"
            onClick={() => onViewModeChange("notes")}
            className={cn(
              "h-7 flex-1 rounded-[8px] text-[12px] font-medium transition",
              viewMode === "notes"
                ? "bg-accent/20 text-ink-bright"
                : "text-ink-muted hover:text-ink-bright",
            )}
          >
            Notes
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange("habits")}
            className={cn(
              "h-7 flex-1 rounded-[8px] text-[12px] font-medium transition",
              viewMode === "habits"
                ? "bg-accent/20 text-ink-bright"
                : "text-ink-muted hover:text-ink-bright",
            )}
          >
            Habits
          </button>
        </div>

        {viewMode === "notes" && (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <Input
                className="h-8 rounded-[10px] border-transparent bg-black/25 pl-9 text-[13px] placeholder:text-[#6e6874] focus:border-accent/30"
                placeholder="Search all notes…"
                value={search}
                onChange={(e) => onSearch(e.target.value)}
              />
            </div>
            <div className="flex gap-1.5">
              <Button className="h-8 flex-1" onClick={() => onCreateNote()}>
                <Plus className="h-3.5 w-3.5" />
                Note
              </Button>
              <Button
                variant="ghost"
                className="h-8 w-8 px-0"
                title="New folder"
                onClick={() => {
                  const parent = activeFolderId;
                  if (parent) setExpanded((prev) => new Set(prev).add(parent));
                  onCreateFolder(parent);
                }}
              >
                <FolderPlus className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                className="h-8 w-8 px-0"
                onClick={onToggleVoice}
                title="Voice note (Ctrl+Shift+V)"
              >
                <Mic className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}
      </div>

      <div className="note-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {viewMode === "habits" ? (
          <div className="space-y-2 px-1">
            <p className="px-2 py-1 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-muted">
              {habitsDoneToday}/{habitsDueToday} due today
            </p>
            {habitNames.length === 0 ? (
              <p className="px-3 py-8 text-center text-[13px] text-ink-muted">
                Create habits in the main panel to track them here.
              </p>
            ) : (
              <ul className="space-y-0.5">
                {habitNames.map((habitName) => (
                  <li
                    key={habitName}
                    className="rounded-md px-2.5 py-2 text-[13px] text-[#c9c4ce]"
                  >
                    {habitName}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : searching ? (
          <div className="space-y-1">
            <p className="px-2 py-1 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-muted">
              {searchHits.length} result{searchHits.length === 1 ? "" : "s"}
            </p>
            {searchHits.length === 0 ? (
              <p className="px-3 py-8 text-center text-[13px] text-ink-muted">
                No notes match “{search.trim()}”
              </p>
            ) : (
              searchHits.map(({ note, snippet, matchIn }) => {
                const path = folderPath(note.folderId, folders);
                const active = note.id === selectedId;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => {
                      onSelectFolder(note.folderId ?? null);
                      onSelect(note.id);
                    }}
                    className={cn(
                      "w-full rounded-md px-3 py-2.5 text-left transition",
                      active ? "tree-row-selected" : "hover:bg-white/[0.04]",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />
                      <span className="truncate text-[13px] font-semibold tracking-tight">
                        {note.title || "Untitled"}
                      </span>
                    </div>
                    {path.length > 0 && (
                      <div className="mt-0.5 truncate pl-5 text-[11px] text-ink-muted">
                        {path.join(" / ")}
                      </div>
                    )}
                    <div className="mt-1 line-clamp-2 pl-5 text-[12px] leading-relaxed text-ink-muted">
                      {snippet || "Empty note"}
                    </div>
                    <div className="mt-1 pl-5 text-[10px] uppercase tracking-wide text-ink-muted/70">
                      {matchIn === "title"
                        ? "Title"
                        : matchIn === "body"
                          ? "Content"
                          : "Title & content"}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        ) : (
          <div className="min-h-full space-y-0.5">
            {tree.map((node) => (
              <FolderBranch
                key={node.id}
                node={node}
                depth={0}
                notesByFolder={notesByFolder}
                selectedId={selectedId}
                activeFolderId={activeFolderId}
                expanded={expanded}
                dropTarget={dropTarget}
                onToggle={toggle}
                onSelectFolder={onSelectFolder}
                onSelectNote={onSelect}
                onCreateNote={(folderId) => {
                  setExpanded((prev) => new Set(prev).add(folderId));
                  onSelectFolder(folderId);
                  onCreateNote(folderId);
                }}
                onCreateSubfolder={(parentId) => {
                  setExpanded((prev) => new Set(prev).add(parentId));
                  onCreateFolder(parentId);
                }}
                onRename={onRenameFolder}
                onRenameNote={onRenameNote}
                onDeleteFolder={onDeleteFolder}
                onMoveNote={onMoveNote}
                onPlaceNote={onPlaceNote}
                onDeleteNote={onDeleteNote}
                onDragStartNote={() => setDraggingNote(true)}
                onSetDropTarget={setDropTarget}
              />
            ))}

            {rootNotes.map((note) => (
              <NoteRow
                key={note.id}
                note={note}
                depth={0}
                selected={note.id === selectedId}
                folderId={null}
                dropTarget={dropTarget}
                onSelect={(id) => {
                  onSelectFolder(null);
                  onSelect(id);
                }}
                onRenameNote={onRenameNote}
                onDeleteNote={onDeleteNote}
                onPlaceNote={onPlaceNote}
                onDragStartNote={() => setDraggingNote(true)}
                onSetDropTarget={setDropTarget}
              />
            ))}

            {tree.length === 0 && rootNotes.length === 0 && (
              <p className="px-3 py-8 text-center text-[13px] text-ink-muted">
                No notes yet. Create a note or folder to get started.
              </p>
            )}

            {draggingNote && (
              <div
                className={cn(
                  "mt-1 rounded-[12px] px-2 py-3 text-center text-[11px] transition",
                  dropTarget?.kind === "folder" && dropTarget.folderId === null
                    ? "tree-row-drop text-ink-bright"
                    : "text-ink-muted",
                )}
                onDragOver={(e) => {
                  if (!isNoteDrag(e)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = "move";
                  setDropTarget({ kind: "folder", folderId: null });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const noteId = readNoteDragId(e);
                  setDropTarget(null);
                  setDraggingNote(false);
                  if (noteId) onMoveNote(noteId, null);
                }}
              >
                Drop here to move to root
              </div>
            )}
          </div>
        )}
      </div>

      <div className="titlebar-no-drag border-t border-border-dark p-2">
        <Button
          variant="ghost"
          className="h-9 w-full justify-start text-[13px] text-[#c9c4ce]"
          onClick={onOpenSettings}
        >
          <Settings className="h-4 w-4" />
          Settings
        </Button>
      </div>
    </aside>
  );
}
