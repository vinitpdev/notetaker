import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  Check,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { Folder, Para } from "@notetaker/shared";
import { getStore, useData } from "@/data/store";
import { byRecent, PARA, SHELF } from "@/lib/para";
import { go, href, type Shelf } from "@/lib/router";
import { cn, dueLabel } from "@/lib/utils";
import { NoteGrid, openTasks, ShelfIcon, SpaceCard, SpaceIcon, TaskList, useLibrary } from "./cards";
import { Button, EmojiPicker, Empty, Input, Menu, Modal, Page, SectionTitle } from "./ui";
import { useUi } from "./uiContext";

export function ShelfPage({ shelf }: { shelf: Shelf }) {
  const library = useLibrary();
  const { notes } = useData();
  const ui = useUi();
  const info = SHELF[shelf];
  const spaces = library.spaces(shelf);
  const loose =
    shelf === "archive"
      ? notes
          .filter((n) => {
            const folder = library.folderOf(n);
            return n.archivedAt && !(folder && library.shelfOf(folder) === "archive");
          })
          .sort(byRecent)
      : [];
  return (
    <Page>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold tracking-[-0.03em]" style={{ color: info.color }}>
            {info.label}
          </h1>
          <p className="mt-1 max-w-[56ch] text-[15px] text-soft">{info.what}</p>
        </div>
        {shelf !== "archive" && (
          <Button variant="primary" onClick={() => ui.newSpace(shelf)}>
            <Plus className="size-4" /> New {info.one}
          </Button>
        )}
      </header>
      {spaces.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {spaces.map((f) => (
            <SpaceCard key={f.id} folder={f} library={library} />
          ))}
        </div>
      )}
      {loose.length > 0 && (
        <section className="mt-9">
          <SectionTitle>Archived notes</SectionTitle>
          <NoteGrid notes={loose} library={library} />
        </section>
      )}
      {!spaces.length && !loose.length && (
        <Empty
          title={shelf === "archive" ? "Nothing archived yet" : `No ${info.label.toLowerCase()} yet`}
          action={
            shelf !== "archive" && (
              <Button onClick={() => ui.newSpace(shelf)}>
                <Plus className="size-4" /> New {info.one}
              </Button>
            )
          }
        >
          {shelf === "archive"
            ? "When a project is finished, complete it and it lands here with all its notes."
            : `For example: ${info.example}.`}
        </Empty>
      )}
    </Page>
  );
}

/** Edits locally and saves on blur, so other devices don't see half-typed names. */
function InlineText({
  value,
  label,
  placeholder,
  onSave,
  className,
  required,
}: {
  value: string;
  label: string;
  placeholder: string;
  onSave: (v: string) => void;
  className?: string;
  required?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    const el = ref.current!;
    el.style.height = "0";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      value={draft}
      placeholder={placeholder}
      className={cn("bare block w-full resize-none overflow-hidden bg-transparent placeholder:text-faint", className)}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        const next = draft.trim();
        if (required && !next) return setDraft(value);
        if (next !== value) onSave(next);
      }}
    />
  );
}

export function setSpaceArchived(folder: Folder, archived: boolean) {
  const store = getStore();
  store.updateFolder(folder.id, { archivedAt: archived ? new Date().toISOString() : null });
  if (archived) {
    toast(folder.para === "project" ? `“${folder.name}” is done. Well finished.` : `Archived “${folder.name}”`, {
      action: { label: "Undo", onClick: () => store.updateFolder(folder.id, { archivedAt: null }) },
    });
  } else toast(`“${folder.name}” is active again`);
}

export function SpacePage({ id }: { id: string }) {
  const library = useLibrary();
  const { folders, ready } = useData();
  const ui = useUi();
  const folder = library.byId.get(id);
  if (!folder) {
    return ready ? (
      <Page>
        <Empty title="This space no longer exists" action={<Button onClick={() => go({ page: "home" })}>Go home</Button>} />
      </Page>
    ) : null;
  }
  const store = getStore();
  const shelf = library.shelfOf(folder);
  const root = library.root(folder);
  const isRoot = root.id === folder.id;
  const parent = isRoot ? null : library.byId.get(folder.parentId!);
  const archived = Boolean(folder.archivedAt);
  const notes = library.notesIn(id).filter((n) => !n.archivedAt || archived);
  const children = folders.filter((f) => f.parentId === id && !f.archivedAt);
  const tasks = shelf === "archive" ? [] : openTasks(library.notesUnder(id).filter((n) => !n.archivedAt));
  const due = folder.dueDate ? dueLabel(folder.dueDate) : null;
  const isProject = isRoot && folder.para === "project";

  return (
    <Page>
      <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-1.5 text-[13px] text-soft">
        {shelf ? (
          <a href={href({ page: "shelf", shelf })} className="hover:underline">
            {SHELF[shelf].label}
          </a>
        ) : (
          "Not sorted yet"
        )}
        {parent && (
          <>
            <span aria-hidden>/</span>
            <a href={href({ page: "space", id: parent.id })} className="hover:underline">
              {parent.name}
            </a>
          </>
        )}
      </nav>
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <EmojiPicker
          value={folder.icon}
          fallback={<ShelfIcon shelf={shelf} className="size-8" />}
          onChange={(icon) => store.updateFolder(id, { icon })}
          className="-ml-1 size-14 text-[36px]"
        />
        <div className="min-w-[220px] flex-1 pt-1">
          <InlineText
            required
            value={folder.name}
            label="Name"
            placeholder="Name"
            onSave={(name) => store.updateFolder(id, { name })}
            className="text-[30px] leading-tight font-semibold tracking-[-0.03em]"
          />
          {isRoot && folder.para !== "resource" && shelf && (
            <InlineText
              value={folder.goal ?? ""}
              label={isProject ? "Outcome" : "Standard"}
              placeholder={isProject ? "What does done look like?" : "What standard do you want to keep?"}
              onSave={(goal) => store.updateFolder(id, { goal: goal || null })}
              className="mt-1 text-[15px] text-soft"
            />
          )}
          {isProject && !archived && (
            <label className="relative mt-2 -ml-2 inline-flex h-8 items-center gap-2 rounded-lg px-2 text-[13px] text-soft hover:bg-hover">
              <CalendarDays className="size-4" />
              <span className={cn(due?.late && "font-medium text-danger")}>{due?.text ?? "Add a due date"}</span>
              <input
                type="date"
                aria-label="Due date"
                value={folder.dueDate ?? ""}
                className="absolute inset-0 cursor-pointer opacity-0"
                onClick={(e) => e.currentTarget.showPicker?.()}
                onChange={(e) => store.updateFolder(id, { dueDate: e.target.value || null })}
              />
            </label>
          )}
        </div>
        <div className="flex items-center gap-1.5 pt-1.5">
          {isProject && !archived && (
            <Button onClick={() => setSpaceArchived(folder, true)}>
              <Check className="size-4" /> Complete
            </Button>
          )}
          {archived ? (
            <Button variant="primary" onClick={() => setSpaceArchived(folder, false)}>
              <ArchiveRestore className="size-4" /> Bring back
            </Button>
          ) : (
            <Button variant="primary" onClick={() => ui.newNote({ folderId: id })}>
              <Plus className="size-4" /> Note
            </Button>
          )}
          <Menu
            label="More"
            icon={<MoreHorizontal />}
            items={[
              { label: "New folder inside", icon: <FolderPlus />, onSelect: () => ui.newSpace(root.para ?? "resource", id) },
              ...(isRoot && shelf
                ? PARA.filter((p) => p !== folder.para).map((p) => ({
                    label: `Turn into ${p === "area" ? "an" : "a"} ${p}`,
                    icon: <ShelfIcon shelf={p} />,
                    onSelect: () => store.updateFolder(id, { para: p }),
                  }))
                : []),
              !archived && { label: "Archive", icon: <Archive />, onSelect: () => setSpaceArchived(folder, true) },
              {
                label: "Delete, keep notes",
                icon: <Trash2 />,
                danger: true,
                onSelect: () => {
                  const undo = store.deleteFolder(id);
                  go(parent ? { page: "space", id: parent.id } : { page: "home" });
                  toast(`Deleted “${folder.name}”. Its notes moved ${parent ? `to ${parent.name}` : archived ? "to the archive" : "to your inbox"}.`, {
                    duration: 10_000,
                    action: { label: "Undo", onClick: undo },
                  });
                },
              },
            ]}
          />
        </div>
      </header>

      {!shelf && (
        <section className="mt-7 rounded-2xl bg-sheet p-5 shadow-sheet">
          <h2 className="font-semibold">What is “{root.name}” to you?</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {PARA.map((p) => (
              <button
                key={p}
                type="button"
                className="rounded-xl p-3.5 text-left transition hover:-translate-y-0.5"
                style={{ background: `color-mix(in srgb, ${SHELF[p].color} 11%, var(--sheet))` }}
                onClick={() => store.updateFolder(root.id, { para: p })}
              >
                <span className="font-semibold capitalize" style={{ color: SHELF[p].color }}>
                  {p}
                </span>
                <span className="mt-0.5 block text-[13px] text-soft">{SHELF[p].what}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {tasks.length > 0 && (
        <section className="mt-9">
          <SectionTitle>Next steps</SectionTitle>
          <TaskList tasks={tasks.slice(0, 12)} library={library} />
        </section>
      )}
      {children.length > 0 && (
        <section className="mt-9">
          <SectionTitle>Folders</SectionTitle>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {children.map((c) => (
              <a
                key={c.id}
                href={href({ page: "space", id: c.id })}
                className="flex h-12 items-center gap-3 rounded-xl bg-sheet px-4 font-medium shadow-sheet hover:bg-hover"
              >
                <SpaceIcon folder={c} shelf={shelf} />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="text-[12px] text-faint">{library.notesUnder(c.id).length}</span>
              </a>
            ))}
          </div>
        </section>
      )}
      <section className="mt-9">
        {notes.length > 0 ? (
          <>
            <SectionTitle>Notes</SectionTitle>
            <NoteGrid notes={[...notes].sort((a, b) => Number(b.pinned ?? 0) - Number(a.pinned ?? 0) || byRecent(a, b))} library={library} showPlace={false} />
          </>
        ) : (
          !children.length && (
            <Empty title="No notes here yet" action={!archived && <Button onClick={() => ui.newNote({ folderId: id })}><Plus className="size-4" /> New note</Button>}>
              Write one here, or drag a note onto this space in the sidebar.
            </Empty>
          )
        )}
      </section>
    </Page>
  );
}

export function NewSpaceDialog({ para: initial, parentId, onClose }: { para: Para; parentId?: string; onClose: () => void }) {
  const [para, setPara] = useState(initial);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [dueDate, setDueDate] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = getStore().createFolder(
      parentId
        ? { name: name.trim(), parentId }
        : {
            name: name.trim(),
            para,
            goal: goal.trim() || null,
            dueDate: para === "project" && dueDate ? dueDate : null,
          },
    );
    onClose();
    go({ page: "space", id });
  };
  return (
    <Modal title={parentId ? "New folder" : `New ${para}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 overflow-y-auto px-5 pt-1 pb-5">
        {!parentId && (
          <>
            <div role="radiogroup" aria-label="Kind" className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
              {PARA.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={para === p}
                  onClick={() => setPara(p)}
                  className={cn("flex h-9 items-center justify-center gap-2 rounded-lg text-[13px] font-medium capitalize", para === p ? "bg-raised shadow-sheet" : "text-soft")}
                >
                  <ShelfIcon shelf={p} className="size-4" />
                  {p}
                </button>
              ))}
            </div>
            <p className="text-[13px] text-soft">{SHELF[para].what}</p>
          </>
        )}
        <Input autoFocus aria-label="Name" value={name} placeholder={parentId ? "Folder name" : SHELF[para].example} onChange={(e) => setName(e.target.value)} />
        {!parentId && para !== "resource" && (
          <Input
            aria-label={para === "project" ? "Outcome" : "Standard"}
            value={goal}
            placeholder={para === "project" ? "What does done look like? (optional)" : "What standard do you want to keep? (optional)"}
            onChange={(e) => setGoal(e.target.value)}
          />
        )}
        {!parentId && para === "project" && (
          <label className="flex items-center justify-between gap-4 text-[13px] text-soft">
            Due date (optional)
            <Input type="date" className="w-44" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!name.trim()}>
            Create {parentId ? "folder" : para}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
