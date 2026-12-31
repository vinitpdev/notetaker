import { useState, type DragEvent, type ReactNode } from "react";
import {
  CalendarDays,
  ChevronRight,
  Home,
  Mic,
  Plus,
  Repeat2,
  RotateCcw,
  Search,
  Settings,
  SquarePen,
} from "lucide-react";
import { toast } from "sonner";
import type { Folder } from "@notetaker/shared";
import { getStore, useData } from "@/data/store";
import { PARA, SHELF, type Library } from "@/lib/para";
import { href, useRoute, type Route, type Shelf } from "@/lib/router";
import { cn, MOD } from "@/lib/utils";
import { ShelfIcon, SpaceIcon, useLibrary } from "./cards";
import { IconButton } from "./ui";
import { useUi } from "./uiContext";

function useNoteDrop(onDrop: (noteId: string) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes("application/x-note")) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        const id = e.dataTransfer.getData("application/x-note");
        if (id) onDrop(id);
      },
    },
  };
}

function Row({
  to,
  icon,
  label,
  count,
  active,
  onNoteDrop,
  className,
}: {
  to: Route;
  icon: ReactNode;
  label: string;
  count?: number;
  active: boolean;
  onNoteDrop?: (id: string) => void;
  className?: string;
}) {
  const drop = useNoteDrop(onNoteDrop ?? (() => undefined));
  return (
    <a
      href={href(to)}
      aria-current={active ? "page" : undefined}
      {...(onNoteDrop ? drop.props : {})}
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition hover:bg-hover",
        active && "bg-sheet font-medium shadow-sheet hover:bg-sheet",
        onNoteDrop && drop.over && "bg-hover outline-2 outline-[var(--c-area)]",
        className,
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count ? <span className="text-[12px] text-faint tabular-nums">{count}</span> : null}
    </a>
  );
}

function ShelfGroup({ shelf, library, route }: { shelf: Exclude<Shelf, "archive">; library: Library; route: Route }) {
  const ui = useUi();
  const key = `mynotes.fold.${shelf}`;
  const [open, setOpen] = useState(() => localStorage.getItem(key) !== "1");
  const spaces = library.spaces(shelf);
  const file = (folder: Folder) => (noteId: string) => {
    getStore().updateNote(noteId, { folderId: folder.id, archivedAt: null });
    toast(`Moved to ${folder.name}`);
  };
  return (
    <section className="mt-4">
      <div className="group flex h-8 items-center rounded-lg pl-1">
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? "Collapse" : "Expand"} ${SHELF[shelf].label}`}
          className="grid size-6 place-items-center rounded text-faint hover:bg-hover"
          onClick={() => {
            localStorage.setItem(key, open ? "1" : "0");
            setOpen(!open);
          }}
        >
          <ChevronRight className={cn("size-3.5 transition", open && "rotate-90")} />
        </button>
        <a
          href={href({ page: "shelf", shelf })}
          className={cn(
            "flex-1 rounded px-1 text-[13px] font-semibold hover:underline",
            route.page === "shelf" && route.shelf === shelf && "underline",
          )}
          style={{ color: SHELF[shelf].color }}
        >
          {SHELF[shelf].label}
        </a>
        <IconButton label={`New ${SHELF[shelf].one}`} className="size-7" onClick={() => ui.newSpace(shelf)}>
          <Plus />
        </IconButton>
      </div>
      {open &&
        spaces.map((f) => (
          <Row
            key={f.id}
            to={{ page: "space", id: f.id }}
            icon={<SpaceIcon folder={f} shelf={shelf} />}
            label={f.name}
            count={library.notesUnder(f.id).length}
            active={route.page === "space" && route.id === f.id}
            onNoteDrop={file(f)}
          />
        ))}
    </section>
  );
}

const SYNC = { saved: "All changes saved", saving: "Saving…", offline: "Not saved yet, retrying" };

export function Sidebar() {
  const { sync } = useData();
  const library = useLibrary();
  const route = useRoute();
  const ui = useUi();
  const unsorted = library.spaces(null);
  return (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div className="space-y-1 p-3 pb-1">
        <div className="mb-2 flex gap-1.5">
          <button
            type="button"
            onClick={() => ui.newNote()}
            className="flex h-10 flex-1 items-center gap-2.5 rounded-xl bg-solid px-3 text-[13.5px] font-medium text-on-solid transition hover:opacity-85"
          >
            <SquarePen className="size-[17px]" />
            New note
          </button>
          <IconButton label="Voice note" className="size-10 rounded-xl bg-sheet shadow-sheet" onClick={ui.openVoice}>
            <Mic />
          </IconButton>
        </div>
        <button
          type="button"
          onClick={ui.openPalette}
          className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-soft transition hover:bg-hover"
        >
          <Search className="size-[18px]" />
          <span className="flex-1 text-left">Search</span>
          <kbd className="font-sans text-[12px] text-faint">{MOD}K</kbd>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <Row to={{ page: "home" }} icon={<Home className="size-[18px] text-soft" />} label="Home" active={route.page === "home"} />
        <Row
          to={{ page: "inbox" }}
          icon={<ShelfIcon shelf="inbox" />}
          label="Inbox"
          count={library.inbox.length}
          active={route.page === "inbox"}
          onNoteDrop={(id) => getStore().updateNote(id, { folderId: null, archivedAt: null })}
        />
        <Row to={{ page: "daily" }} icon={<CalendarDays className="size-[18px] text-soft" />} label="Today" active={route.page === "daily"} />
        <Row to={{ page: "habits" }} icon={<Repeat2 className="size-[18px] text-soft" />} label="Habits" active={route.page === "habits"} />

        {PARA.map((shelf) => (
          <ShelfGroup key={shelf} shelf={shelf} library={library} route={route} />
        ))}

        {unsorted.length > 0 && (
          <section className="mt-4">
            <h2 className="flex h-8 items-center px-2.5 text-[13px] font-semibold text-soft">Not sorted yet</h2>
            {unsorted.map((f) => (
              <Row
                key={f.id}
                to={{ page: "space", id: f.id }}
                icon={<SpaceIcon folder={f} shelf={null} />}
                label={f.name}
                count={library.notesUnder(f.id).length}
                active={route.page === "space" && route.id === f.id}
              />
            ))}
          </section>
        )}
        <Row
          to={{ page: "shelf", shelf: "archive" }}
          icon={<ShelfIcon shelf="archive" />}
          label="Archive"
          active={route.page === "shelf" && route.shelf === "archive"}
          onNoteDrop={(id) => {
            getStore().updateNote(id, { archivedAt: new Date().toISOString() });
            toast("Archived");
          }}
          className="mt-4"
        />
      </div>
      <div className="flex items-center gap-1 border-t border-line p-3">
        <Row
          to={{ page: "review" }}
          icon={<RotateCcw className="size-[17px] text-soft" />}
          label="Weekly review"
          active={route.page === "review"}
          className="flex-1"
        />
        <span
          role="status"
          title={SYNC[sync]}
          aria-label={SYNC[sync]}
          className={cn(
            "mx-1 size-2 rounded-full transition",
            sync === "saved" ? "bg-[var(--c-resource)]" : sync === "saving" ? "bg-[var(--c-inbox)]" : "bg-danger",
          )}
        />
        <IconButton label="Settings" onClick={ui.openSettings}>
          <Settings />
        </IconButton>
      </div>
    </nav>
  );
}
