import { useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarDays, CornerDownLeft, FileText, Home, Inbox, Plus, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import type { Folder, Para } from "@notetaker/shared";
import { getStore, useData } from "@/data/store";
import { facts } from "@/lib/blocks";
import { byRecent, noteTitle, PARA, SHELF } from "@/lib/para";
import { go } from "@/lib/router";
import { cn } from "@/lib/utils";
import { ShelfIcon, SpaceIcon, useLibrary } from "./cards";
import { capture } from "./Home";
import { Modal } from "./ui";
import { useUi } from "./uiContext";

type Item = { id: string; icon: ReactNode; title: ReactNode; hint?: string; sub?: ReactNode; run: () => void };

/** Search box over a keyboard-navigable list. */
function Picker({
  label,
  placeholder,
  itemsFor,
  onClose,
}: {
  label: string;
  placeholder: string;
  itemsFor: (query: string) => Item[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const items = itemsFor(query);
  const current = Math.min(index, items.length - 1);
  const run = (item?: Item) => {
    if (!item) return;
    onClose();
    item.run();
  };
  return (
    <Modal title={label} bare onClose={onClose} className="w-[min(94vw,580px)]">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-[18px] text-faint" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="picker-list"
          aria-activedescendant={items[current] ? `pick-${items[current].id}` : undefined}
          aria-label={label}
          value={query}
          placeholder={placeholder}
          className="bare h-14 flex-1 bg-transparent text-[16px] placeholder:text-faint"
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            if (step && items.length) {
              e.preventDefault();
              const next = (current + step + items.length) % items.length;
              setIndex(next);
              list.current?.children[next]?.scrollIntoView({ block: "nearest" });
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              run(items[current]);
            }
          }}
        />
      </div>
      <div ref={list} id="picker-list" role="listbox" aria-label={label} className="min-h-0 overflow-y-auto p-2">
        {items.map((item, i) => (
          <div
            key={item.id}
            id={`pick-${item.id}`}
            role="option"
            aria-selected={i === current}
            onMouseMove={() => i !== current && setIndex(i)}
            onClick={() => run(item)}
            className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2", i === current && "bg-hover")}
          >
            <span className="shrink-0 text-soft [&_svg]:size-[18px]">{item.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{item.title}</span>
              {item.sub && <span className="block truncate text-[12.5px] text-soft">{item.sub}</span>}
            </span>
            {item.hint && <span className="shrink-0 text-[12px] text-faint">{item.hint}</span>}
            {i === current && <CornerDownLeft className="size-3.5 shrink-0 text-faint" aria-hidden />}
          </div>
        ))}
        {!items.length && <p className="px-3 py-6 text-center text-soft">Nothing found</p>}
      </div>
    </Modal>
  );
}

function snippet(text: string, q: string): ReactNode {
  const at = text.toLowerCase().indexOf(q);
  if (at < 0) return null;
  const from = Math.max(0, at - 30);
  return (
    <>
      {from > 0 && "…"}
      {text.slice(from, at)}
      <mark className="rounded-sm bg-mark text-ink">{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length, at + q.length + 90)}
    </>
  );
}

export function SearchPalette({ onClose }: { onClose: () => void }) {
  const { notes, folders } = useData();
  const library = useLibrary();
  const ui = useUi();
  const recent = useMemo(() => [...notes].sort(byRecent), [notes]);

  const itemsFor = (raw: string): Item[] => {
    const query = raw.trim();
    const q = query.toLowerCase();
    const noteItem = (n: (typeof notes)[number], sub?: ReactNode): Item => ({
      id: n.id,
      icon: <FileText />,
      title: noteTitle(n) || "Untitled",
      sub,
      hint: library.isArchived(n) ? "Archived" : (library.folderOf(n)?.name ?? (n.dailyDate ? "Daily" : "Inbox")),
      run: () => go({ page: "note", id: n.id }),
    });
    const newNote: Item = { id: "new", icon: <Plus />, title: "New note", hint: "N", run: () => ui.newNote() };
    if (!q) {
      return [
        newNote,
        ...recent.slice(0, 7).map((n) => noteItem(n)),
        { id: "home", icon: <Home />, title: "Home", run: () => go({ page: "home" }) },
        { id: "inbox", icon: <Inbox />, title: "Inbox", run: () => go({ page: "inbox" }) },
        { id: "today", icon: <CalendarDays />, title: "Today’s note", run: () => go({ page: "daily" }) },
        { id: "review", icon: <RotateCcw />, title: "Weekly review", run: () => go({ page: "review" }) },
      ];
    }
    const words = q.split(/\s+/);
    const hits = recent
      .map((n) => {
        const title = noteTitle(n).toLowerCase();
        const body = [n.summary ?? "", facts(n.content).text].filter(Boolean).join("\n");
        const lower = body.toLowerCase();
        if (!words.every((w) => title.includes(w) || lower.includes(w))) return null;
        const score = (title.startsWith(q) ? 0 : words.every((w) => title.includes(w)) ? 1 : 2) + (library.isArchived(n) ? 3 : 0);
        return { score, item: noteItem(n, snippet(body, q) ?? snippet(body, words[0]!)) };
      })
      .filter((h) => h !== null)
      .sort((a, b) => a.score - b.score)
      .slice(0, 30)
      .map((h) => h.item);
    const spaces = folders
      .filter((f) => f.name.toLowerCase().includes(q))
      .slice(0, 5)
      .map((f): Item => {
        const shelf = library.shelfOf(f);
        return {
          id: f.id,
          icon: <SpaceIcon folder={f} shelf={shelf} />,
          title: f.name,
          hint: shelf ? SHELF[shelf].label : "Not sorted yet",
          run: () => go({ page: "space", id: f.id }),
        };
      });
    return [
      ...spaces,
      ...hits,
      { id: "capture", icon: <Inbox />, title: `Capture “${query}”`, hint: "To inbox", run: () => capture(query) },
      { id: "create", icon: <Plus />, title: `New note “${query}”`, run: () => ui.newNote({ title: query }) },
    ];
  };
  return <Picker label="Search" placeholder="Search notes and spaces, or type to capture" itemsFor={itemsFor} onClose={onClose} />;
}

export function MoveDialog({ noteId, onClose }: { noteId: string; onClose: () => void }) {
  const { notes, folders } = useData();
  const library = useLibrary();
  const note = notes.find((n) => n.id === noteId);
  if (!note) return null;
  const store = getStore();
  const move = (folderId: string | null, name: string) => {
    const before = { folderId: note.folderId, archivedAt: note.archivedAt ?? null };
    store.updateNote(noteId, { folderId, archivedAt: null });
    toast(`Moved to ${name}`, { action: { label: "Undo", onClick: () => store.updateNote(noteId, before) } });
  };
  const order = (f: Folder) => {
    const shelf = library.shelfOf(f);
    return shelf ? PARA.indexOf(shelf as Para) : 3;
  };
  const targets = folders
    .filter((f) => library.shelfOf(f) !== "archive" && f.id !== note.folderId)
    .map((f) => {
      const parts = [f.name];
      let p = f.parentId ? library.byId.get(f.parentId) : undefined;
      while (p && parts.length < 10) {
        parts.unshift(p.name);
        p = p.parentId ? library.byId.get(p.parentId) : undefined;
      }
      return { f, path: parts.join(" / ") };
    })
    .sort((a, b) => order(a.f) - order(b.f) || a.path.localeCompare(b.path));

  const itemsFor = (raw: string): Item[] => {
    const query = raw.trim();
    const q = query.toLowerCase();
    const items: Item[] = targets
      .filter((t) => t.path.toLowerCase().includes(q))
      .map(({ f, path }) => {
        const shelf = library.shelfOf(f);
        return {
          id: f.id,
          icon: <SpaceIcon folder={f} shelf={shelf} />,
          title: path,
          hint: shelf ? SHELF[shelf].label : "Not sorted yet",
          run: () => move(f.id, f.name),
        };
      });
    if (note.folderId && "inbox".includes(q)) {
      items.push({ id: "inbox", icon: <ShelfIcon shelf="inbox" />, title: "Inbox", run: () => move(null, "Inbox") });
    }
    if (query) {
      for (const para of PARA) {
        items.push({
          id: `new-${para}`,
          icon: <Plus />,
          title: `New ${para} “${query}”`,
          run: () => move(store.createFolder({ name: query, para }), query),
        });
      }
    }
    return items;
  };
  return (
    <Picker
      label={`Move “${noteTitle(note) || "Untitled"}”`}
      placeholder={targets.length ? "Move to…" : "Name a new space to move this to"}
      itemsFor={itemsFor}
      onClose={onClose}
    />
  );
}
