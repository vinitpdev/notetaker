import { useMemo, type ReactNode } from "react";
import {
  Archive,
  ArchiveRestore,
  FolderInput,
  Inbox,
  Layers,
  MoreHorizontal,
  Pin,
  Target,
  Trash2,
  Leaf,
  BookOpen,
} from "lucide-react";
import { toast } from "sonner";
import type { Folder, Note, NoteContent } from "@notetaker/shared";
import { getStore, useData } from "@/data/store";
import { blockText, distillLevel, facts, inlines, setTaskDone, type Inline } from "@/lib/blocks";
import { buildLibrary, noteTitle, SHELF, type Library } from "@/lib/para";
import { href, type Shelf } from "@/lib/router";
import { cn, dueLabel, relativeDate } from "@/lib/utils";
import { useUi } from "./uiContext";
import { Menu } from "./ui";

export function useLibrary(): Library {
  const { notes, folders } = useData();
  return useMemo(() => buildLibrary(notes, folders), [notes, folders]);
}

const SHELF_ICON = { project: Target, area: Leaf, resource: BookOpen, archive: Archive };

export function ShelfIcon({ shelf, className }: { shelf: Shelf | "inbox" | null; className?: string }) {
  const Icon = shelf === "inbox" ? Inbox : shelf ? SHELF_ICON[shelf] : Layers;
  const color =
    shelf === "inbox" ? "var(--c-inbox)" : shelf ? SHELF[shelf].color : "var(--c-archive)";
  return <Icon className={cn("size-[18px] shrink-0", className)} style={{ color }} aria-hidden />;
}

export function SpaceIcon({ folder, shelf, className }: { folder: Folder; shelf: Shelf | null; className?: string }) {
  return folder.icon ? (
    <span className={cn("grid size-[18px] shrink-0 place-items-center text-[15px] leading-none", className)} aria-hidden>
      {folder.icon}
    </span>
  ) : (
    <ShelfIcon shelf={shelf} className={className} />
  );
}

// —— note actions shared by cards, the editor and the inbox ——

export function deleteNote(note: Note) {
  const store = getStore();
  store.updateNote(note.id, { isDeleted: true });
  toast(`Deleted “${noteTitle(note) || "Untitled"}”`, {
    duration: 10_000,
    action: { label: "Undo", onClick: () => store.updateNote(note.id, { isDeleted: false }) },
  });
}

export function archiveNote(note: Note) {
  const store = getStore();
  store.updateNote(note.id, { archivedAt: new Date().toISOString() });
  toast("Archived. You can still find it in search.", {
    action: { label: "Undo", onClick: () => store.updateNote(note.id, { archivedAt: null }) },
  });
}

export function restoreNote(note: Note, library: Library) {
  const folder = library.folderOf(note);
  // Inside an archived space the note can only come back by leaving it.
  const leave = folder && library.shelfOf(folder) === "archive";
  getStore().updateNote(note.id, { archivedAt: null, ...(leave ? { folderId: null } : {}) });
  toast(leave ? "Restored to your inbox" : "Restored");
}

export function useNoteMenu(note: Note, library: Library) {
  const ui = useUi();
  const archived = library.isArchived(note);
  return [
    { label: "Move to…", icon: <FolderInput />, onSelect: () => ui.move(note.id) },
    {
      label: note.pinned ? "Unpin" : "Pin to Home",
      icon: <Pin />,
      onSelect: () => getStore().updateNote(note.id, { pinned: !note.pinned }),
    },
    archived
      ? { label: "Restore", icon: <ArchiveRestore />, onSelect: () => restoreNote(note, library) }
      : { label: "Archive", icon: <Archive />, onSelect: () => archiveNote(note) },
    { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => deleteNote(note) },
  ];
}

// —— miniature page ——

function MiniInline({ items }: { items: Inline[] }): ReactNode {
  return items.map((i, k) => {
    if (i.content) return <MiniInline key={k} items={i.content} />;
    const marked = i.styles?.backgroundColor && i.styles.backgroundColor !== "default";
    const inner = i.styles?.bold ? <b className="text-ink">{i.text}</b> : i.text;
    return marked ? <mark key={k}>{inner}</mark> : <span key={k}>{inner}</span>;
  });
}

/** The first lines of the real note, small: recognisable at a glance like a page on a desk. */
export function MiniPage({ content, className }: { content: NoteContent; className?: string }) {
  let number = 0;
  return (
    <div className={cn("mini", className)} aria-hidden>
      {content.slice(0, 14).map((b, i) => {
        number = b.type === "numberedListItem" ? number + 1 : 0;
        if (b.type === "image") {
          const url = b.props?.url;
          return typeof url === "string" && url ? (
            <img key={i} src={url} alt="" loading="lazy" className="my-1 max-h-20 w-full rounded object-cover" />
          ) : null;
        }
        const body = <MiniInline items={inlines(b)} />;
        switch (b.type) {
          case "heading":
            return (
              <div key={i} className="mt-1 text-[10.5px] font-semibold text-ink">
                {body}
              </div>
            );
          case "bulletListItem":
            return <div key={i} className="pl-2.5 -indent-2">• {body}</div>;
          case "numberedListItem":
            return <div key={i} className="pl-2.5 -indent-2">{number}. {body}</div>;
          case "checkListItem":
            return (
              <div key={i} className={cn("flex gap-1", Boolean(b.props?.checked) && "line-through opacity-60")}>
                <span className="mt-[3px] size-[7px] shrink-0 rounded-[2px] border border-current" />
                <span>{body}</span>
              </div>
            );
          default:
            return blockText(b) ? <div key={i}>{body}</div> : <div key={i} className="h-1.5" />;
        }
      })}
    </div>
  );
}

const DISTILL = ["", "Bold passages", "Highlighted", "Summarised"];

export function DistillDots({ note }: { note: Note }) {
  const level = distillLevel(note);
  if (!level) return null;
  return (
    <span className="inline-flex items-center gap-[3px]" title={`Distilled: ${DISTILL[level]!.toLowerCase()}`}>
      {[1, 2, 3].map((n) => (
        <span key={n} className={cn("size-[5px] rounded-full", n <= level ? "bg-[#e0a800]" : "bg-line")} />
      ))}
    </span>
  );
}

export function NoteCard({ note, library, showPlace = true }: { note: Note; library: Library; showPlace?: boolean }) {
  const menu = useNoteMenu(note, library);
  const folder = library.folderOf(note);
  const title = noteTitle(note);
  return (
    <div className="group relative">
      <a
        href={href({ page: "note", id: note.id })}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("application/x-note", note.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        className="flex h-[208px] flex-col overflow-hidden rounded-xl bg-sheet p-4 pb-3 shadow-sheet transition duration-150 hover:-translate-y-0.5"
      >
        <h3 className={cn("line-clamp-2 pr-6 text-[14.5px] leading-snug font-semibold tracking-[-0.01em]", !title && "text-faint")}>
          {title || "Untitled"}
        </h3>
        {note.summary?.trim() ? (
          <p className="mt-1.5 line-clamp-5 min-h-0 flex-1 text-[12.5px] leading-relaxed text-soft">{note.summary}</p>
        ) : (
          <MiniPage content={note.content} className="mt-2 min-h-0 flex-1" />
        )}
        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-faint">
          {note.pinned && <Pin className="size-3 shrink-0" aria-label="Pinned" />}
          {showPlace && folder && (
            <>
              <SpaceIcon folder={folder} shelf={library.shelfOf(folder)} className="size-3.5 text-[12px]" />
              <span className="truncate">{folder.name}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <span className="shrink-0">{relativeDate(note.updatedAt)}</span>
          <span className="ml-auto">
            <DistillDots note={note} />
          </span>
        </div>
      </a>
      <Menu
        label={`Actions for ${title || "Untitled"}`}
        icon={<MoreHorizontal />}
        items={menu}
        className="absolute top-2 right-2 focus-within:opacity-100 md:opacity-0 md:group-hover:opacity-100"
      />
    </div>
  );
}

export function NoteGrid({ notes, library, showPlace }: { notes: Note[]; library: Library; showPlace?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
      {notes.map((n) => (
        <NoteCard key={n.id} note={n} library={library} showPlace={showPlace} />
      ))}
    </div>
  );
}

export function taskProgress(notes: Note[]) {
  const all = notes.flatMap((n) => facts(n.content).tasks);
  return { total: all.length, done: all.filter((t) => t.done).length };
}

export function SpaceCard({ folder, library }: { folder: Folder; library: Library }) {
  const shelf = library.shelfOf(folder);
  const notes = library.notesUnder(folder.id);
  const { total, done } = taskProgress(notes);
  const due = folder.dueDate && shelf === "project" ? dueLabel(folder.dueDate) : null;
  const color = shelf ? SHELF[shelf].color : "var(--c-archive)";
  return (
    <a
      href={href({ page: "space", id: folder.id })}
      className="flex min-h-[148px] flex-col rounded-2xl p-4 transition duration-150 hover:-translate-y-0.5"
      style={{ background: `color-mix(in srgb, ${color} 11%, var(--sheet))` }}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[26px] leading-none">
          <SpaceIcon folder={folder} shelf={shelf} className="size-7 text-[26px]" />
        </span>
        {due && (
          <span className={cn("text-[12px] font-medium", due.late ? "text-danger" : "text-soft")}>{due.text}</span>
        )}
      </div>
      <h3 className="mt-3 line-clamp-2 text-[15px] leading-snug font-semibold tracking-[-0.01em]">{folder.name}</h3>
      {folder.goal && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-soft">{folder.goal}</p>}
      <div className="mt-auto pt-3">
        {shelf === "project" && total > 0 && (
          <div className="mb-2 h-1 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full" style={{ width: `${(done / total) * 100}%`, background: color }} />
          </div>
        )}
        <p className="text-[12px] text-soft">
          {notes.length} note{notes.length === 1 ? "" : "s"}
          {total > 0 && ` · ${done} of ${total} tasks done`}
        </p>
      </div>
    </a>
  );
}

export type OpenTask = { note: Note; id: string; text: string };

export const openTasks = (notes: Note[]): OpenTask[] =>
  notes.flatMap((note) =>
    facts(note.content)
      .tasks.filter((t) => !t.done)
      .map((t) => ({ note, id: t.id, text: t.text })),
  );

export function TaskList({ tasks, library }: { tasks: OpenTask[]; library: Library }) {
  return (
    <ul className="rounded-2xl bg-sheet p-2 shadow-sheet">
      {tasks.map((t) => (
        <li key={t.note.id + t.id} className="flex items-start gap-3 rounded-lg px-2.5 py-2 hover:bg-hover">
          <input
            type="checkbox"
            checked={false}
            aria-label={`Complete: ${t.text}`}
            className="mt-[3px] size-4 shrink-0 cursor-pointer accent-[var(--c-project)]"
            onChange={() => {
              const store = getStore();
              const set = (done: boolean) => {
                const now = store.get().notes.find((n) => n.id === t.note.id);
                if (now) store.updateNote(now.id, { content: setTaskDone(now.content, t.id, done) });
              };
              set(true);
              toast("Task done", { action: { label: "Undo", onClick: () => set(false) } });
            }}
          />
          <a href={href({ page: "note", id: t.note.id })} className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
            <span className="min-w-0 break-words">{t.text}</span>
            <span className="truncate text-[12px] text-faint">
              {library.folderOf(t.note)?.name ?? (noteTitle(t.note) || "Untitled")}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
