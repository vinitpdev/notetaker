import { useEffect, useState } from "react";
import { Archive, ArrowRight, Trash2 } from "lucide-react";
import type { Note } from "@notetaker/shared";
import { getStore } from "@/data/store";
import { noteTitle, PARA, SHELF, type Library } from "@/lib/para";
import { href } from "@/lib/router";
import { cn, relativeDate } from "@/lib/utils";
import { archiveNote, deleteNote, MiniPage, NoteGrid, ShelfIcon, SpaceIcon, useLibrary } from "./cards";
import { CaptureBox } from "./Home";
import { Button, Empty, Page } from "./ui";
import { useUi } from "./uiContext";

/** One note at a time, one question: where will this be useful? */
export function Sorter({ notes, library, onClose }: { notes: Note[]; library: Library; onClose: () => void }) {
  const ui = useUi();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [total] = useState(notes.length);
  const queue = notes.filter((n) => !skipped.includes(n.id));
  const note = queue[0];
  const file = (folderId: string) => note && getStore().updateNote(note.id, { folderId });

  useEffect(() => {
    if (!note) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,[contenteditable=true]")) return;
      const key = e.key.toLowerCase();
      if (key === "a") archiveNote(note);
      else if (key === "d") deleteNote(note);
      else if (key === "s") setSkipped((s) => [...s, note.id]);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [note]);

  if (!note) {
    return (
      <Empty title={skipped.length ? "That’s everything for now" : "Inbox clear"} action={<Button onClick={onClose}>Done</Button>}>
        {skipped.length ? `You left ${skipped.length} for later.` : "Every note has a home."}
      </Empty>
    );
  }
  const position = Math.min(total, total - queue.length + 1);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.1fr]">
      <article key={note.id} className="rise rounded-2xl bg-sheet p-6 shadow-sheet">
        <p className="text-[12px] text-faint">
          {position} of {total} · {relativeDate(note.createdAt)}
        </p>
        <h2 className="mt-1.5 text-[20px] font-semibold tracking-tight">{noteTitle(note) || "Untitled"}</h2>
        <MiniPage content={note.content} className="mt-3 max-h-[300px] text-[14px]! [&_*]:text-[14px]!" />
        <a href={href({ page: "note", id: note.id })} className="mt-3 inline-flex items-center gap-1 text-[13px] text-soft hover:underline">
          Open note <ArrowRight className="size-3.5" />
        </a>
      </article>
      <div>
        <h2 className="mb-4 text-[17px] font-semibold tracking-tight">Where will this be useful?</h2>
        {PARA.map((para) => {
          const spaces = library.spaces(para);
          return (
            <section key={para} className="mb-5">
              <h3 className="text-[13px] font-medium" style={{ color: SHELF[para].color }}>
                {SHELF[para].ask}
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {spaces.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => file(f.id)}
                    className="flex h-10 items-center gap-2 rounded-full bg-sheet px-3.5 shadow-sheet transition hover:bg-hover"
                  >
                    <SpaceIcon folder={f} shelf={para} />
                    {f.name}
                  </button>
                ))}
                {!spaces.length && <span className="text-[13px] text-faint">No {SHELF[para].label.toLowerCase()} yet</span>}
              </div>
            </section>
          );
        })}
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <Button onClick={() => ui.move(note.id)}>Somewhere else…</Button>
          <Button variant="ghost" onClick={() => archiveNote(note)} title="A">
            <Archive className="size-4" /> Archive
          </Button>
          <Button variant="ghost" onClick={() => deleteNote(note)} title="D">
            <Trash2 className="size-4" /> Delete
          </Button>
          <Button variant="ghost" onClick={() => setSkipped([...skipped, note.id])} title="S">
            Later
          </Button>
        </div>
      </div>
    </div>
  );
}

export function InboxPage() {
  const library = useLibrary();
  const [sorting, setSorting] = useState(false);
  return (
    <Page>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className={cn("flex items-center gap-3 text-[32px] font-semibold tracking-[-0.03em]")}>
            <ShelfIcon shelf="inbox" className="size-7" /> Inbox
          </h1>
          <p className="mt-1 text-[15px] text-soft">Everything lands here first. Sort it when you have a few minutes.</p>
        </div>
        {library.inbox.length > 0 && (
          <Button variant={sorting ? "secondary" : "primary"} onClick={() => setSorting(!sorting)}>
            {sorting ? "Stop sorting" : `Sort ${library.inbox.length} note${library.inbox.length === 1 ? "" : "s"}`}
          </Button>
        )}
      </header>
      {sorting ? (
        <Sorter notes={library.inbox} library={library} onClose={() => setSorting(false)} />
      ) : (
        <>
          <CaptureBox />
          <div className="mt-8">
            {library.inbox.length ? (
              <NoteGrid notes={library.inbox} library={library} />
            ) : (
              <Empty title="Inbox clear">New captures show up here.</Empty>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
