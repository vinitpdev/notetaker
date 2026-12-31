import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";
import { toast } from "sonner";
import { buildCheckInMap, checkInKey, dueHabitsOn, type Para } from "@notetaker/shared";
import { getStore, useData } from "@/data/store";
import { captureToNote } from "@/lib/blocks";
import { byRecent, PARA, SHELF } from "@/lib/para";
import { href } from "@/lib/router";
import { cn, longDate, MOD, today } from "@/lib/utils";
import { NoteGrid, openTasks, SpaceCard, TaskList, useLibrary } from "./cards";
import { Button, Page, SectionTitle } from "./ui";
import { useUi } from "./uiContext";

export function capture(text: string) {
  const store = getStore();
  const id = store.createNote({ ...captureToNote(text), folderId: null });
  toast("Saved to your inbox", {
    action: { label: "Open", onClick: () => (location.hash = href({ page: "note", id })) },
  });
}

export function CaptureBox() {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.style.height = "0";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const save = () => {
    if (!text.trim()) return;
    capture(text);
    setText("");
    ref.current?.focus();
  };
  return (
    <div className="rounded-2xl bg-sheet p-2 shadow-sheet focus-within:shadow-float">
      <textarea
        ref={ref}
        rows={1}
        value={text}
        aria-label="Capture a thought"
        placeholder="What’s on your mind? Capture it now, sort it later."
        className="bare block max-h-[40vh] w-full resize-none bg-transparent px-3 pt-2.5 pb-2 text-[16px] leading-relaxed placeholder:text-faint"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
      />
      {text.trim() && (
        <div className="flex items-center justify-end gap-3 px-1 pb-1">
          <span className="hidden text-[12px] text-faint sm:inline">{MOD}Enter</span>
          <Button variant="primary" onClick={save}>
            Save to inbox
          </Button>
        </div>
      )}
    </div>
  );
}

const SUGGESTIONS: Record<Para, [string, string][]> = {
  project: [],
  area: [
    ["🏃", "Health"],
    ["💰", "Finances"],
    ["💼", "Work"],
    ["🏠", "Home"],
    ["👨‍👩‍👧", "Family"],
    ["🎓", "Learning"],
  ],
  resource: [
    ["📚", "Books"],
    ["💡", "Ideas"],
    ["🍳", "Recipes"],
    ["✈️", "Travel"],
    ["🎨", "Design"],
    ["💻", "Technology"],
  ],
};

/** First run: naming a few real projects teaches PARA faster than explaining it. */
function Setup() {
  const [names, setNames] = useState(["", "", ""]);
  const [picked, setPicked] = useState<string[]>([]);
  const ready = names.some((n) => n.trim()) || picked.length > 0;
  const finish = () => {
    const store = getStore();
    for (const name of names) if (name.trim()) store.createFolder({ name: name.trim(), para: "project" });
    for (const para of PARA) {
      for (const [icon, name] of SUGGESTIONS[para]) {
        if (picked.includes(`${para}/${name}`)) store.createFolder({ name, icon, para });
      }
    }
  };
  return (
    <section className="mt-10 rounded-3xl bg-sheet p-6 shadow-sheet md:p-9">
      <h2 className="text-[22px] font-semibold tracking-tight">Set up your second brain</h2>
      <p className="mt-1.5 max-w-[60ch] text-[15px] text-soft">
        Notes are sorted by how soon you’ll use them, not by topic. Start with what you’re working
        on now. You can change everything later.
      </p>
      <div className="mt-7 grid gap-8 md:grid-cols-3">
        <div>
          <h3 className="font-semibold" style={{ color: SHELF.project.color }}>
            Projects
          </h3>
          <p className="mt-1 mb-3 text-[13px] text-soft md:min-h-10">What are you trying to finish this month?</p>
          <div className="space-y-2">
            {names.map((n, i) => (
              <input
                key={i}
                value={n}
                aria-label={`Project ${i + 1}`}
                placeholder={["Launch the new website", "Plan the summer trip", "Finish the course"][i]}
                className="h-10 w-full rounded-lg bg-canvas px-3 placeholder:text-faint"
                onChange={(e) => setNames(names.map((x, k) => (k === i ? e.target.value : x)))}
              />
            ))}
          </div>
        </div>
        {(["area", "resource"] as const).map((para) => (
          <div key={para}>
            <h3 className="font-semibold" style={{ color: SHELF[para].color }}>
              {SHELF[para].label}
            </h3>
            <p className="mt-1 mb-3 text-[13px] text-soft md:min-h-10">
              {para === "area" ? "What do you look after, with no end date?" : "What do you like to collect ideas about?"}
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS[para].map(([icon, name]) => {
                const key = `${para}/${name}`;
                const on = picked.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(on ? picked.filter((p) => p !== key) : [...picked, key])}
                    className={cn(
                      "flex h-10 items-center gap-2 rounded-full px-3.5 transition",
                      on ? "bg-solid text-on-solid" : "bg-canvas hover:bg-hover",
                    )}
                  >
                    <span aria-hidden>{icon}</span>
                    {name}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <Button variant="primary" className="mt-8 h-11 px-5 text-[14px]" disabled={!ready} onClick={finish}>
        Create my spaces
      </Button>
    </section>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Still up?" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function HomePage() {
  const { folders, habits, checkins } = useData();
  const library = useLibrary();
  const ui = useUi();
  const day = today();
  const projects = library
    .spaces("project")
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  const pinned = library.active.filter((n) => n.pinned).sort(byRecent);
  const recent = library.active.filter((n) => !n.pinned).sort(byRecent).slice(0, 8);
  const tasks = openTasks(projects.flatMap((p) => library.notesUnder(p.id)));
  const due = dueHabitsOn(habits, day);
  const checked = buildCheckInMap(checkins);

  return (
    <Page>
      <p className="text-[14px] text-soft">{longDate(day)}</p>
      <h1 className="mt-0.5 mb-6 text-[32px] font-semibold tracking-[-0.03em]">{greeting()}</h1>
      <CaptureBox />

      {library.inbox.length > 0 && (
        <a
          href={href({ page: "inbox" })}
          className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2.5 text-[14px] hover:bg-hover"
        >
          <span className="size-2 rounded-full bg-[var(--c-inbox)]" aria-hidden />
          {library.inbox.length} note{library.inbox.length === 1 ? "" : "s"} waiting in your inbox
          <ArrowRight className="size-4 text-faint" />
        </a>
      )}

      {folders.length === 0 && <Setup />}

      {folders.length > 0 && (
        <section className="mt-9">
          <SectionTitle
            action={
              <Button variant="ghost" onClick={() => ui.newSpace("project")}>
                <Plus className="size-4" /> New project
              </Button>
            }
          >
            Active projects
          </SectionTitle>
          {projects.length ? (
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {projects.map((f) => (
                <SpaceCard key={f.id} folder={f} library={library} />
              ))}
            </div>
          ) : (
            <p className="text-soft">Nothing in progress. What would you like to finish next?</p>
          )}
        </section>
      )}

      {(tasks.length > 0 || due.length > 0) && (
        <div className={cn("mt-9 grid gap-x-8 gap-y-9", tasks.length > 0 && due.length > 0 && "lg:grid-cols-[2fr_1fr]")}>
          {tasks.length > 0 && (
            <section>
              <SectionTitle>Next steps</SectionTitle>
              <TaskList tasks={tasks.slice(0, 6)} library={library} />
              {tasks.length > 6 && (
                <p className="mt-2 px-1 text-[13px] text-soft">{tasks.length - 6} more inside your projects</p>
              )}
            </section>
          )}
          {due.length > 0 && (
            <section>
              <SectionTitle>Habits today</SectionTitle>
              <div className="flex flex-wrap gap-2">
                {due.map((h) => {
                  const done = checked.has(checkInKey(h.id, day));
                  return (
                    <button
                      key={h.id}
                      type="button"
                      aria-pressed={done}
                      onClick={() => getStore().setCheckIn(h.id, day, !done)}
                      className={cn(
                        "flex h-10 items-center gap-2 rounded-full px-4 transition",
                        done ? "bg-[var(--c-resource)] text-[var(--sheet)]" : "bg-sheet shadow-sheet hover:bg-hover",
                      )}
                    >
                      <Check className={cn("size-4", !done && "text-faint")} />
                      {h.name}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {pinned.length > 0 && (
        <section className="mt-9">
          <SectionTitle>Pinned</SectionTitle>
          <NoteGrid notes={pinned} library={library} />
        </section>
      )}
      {recent.length > 0 && (
        <section className="mt-9">
          <SectionTitle>Recent notes</SectionTitle>
          <NoteGrid notes={recent} library={library} />
        </section>
      )}
    </Page>
  );
}
