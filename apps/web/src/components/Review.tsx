import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { distillLevel, facts } from "@/lib/blocks";
import { byRecent } from "@/lib/para";
import { go, href } from "@/lib/router";
import { cn, dueLabel, relativeDate } from "@/lib/utils";
import { NoteGrid, openTasks, SpaceIcon, useLibrary } from "./cards";
import { Sorter } from "./Inbox";
import { setSpaceArchived } from "./Spaces";
import { Button, Empty, Page } from "./ui";
import { useUi } from "./uiContext";

const KEY = "mynotes.lastReview";
const STEPS = ["Clear the inbox", "Check your projects", "Distill one note"];

export function ReviewPage() {
  const library = useLibrary();
  const ui = useUi();
  const [step, setStep] = useState(0);
  const [last] = useState(() => localStorage.getItem(KEY));
  const projects = library.spaces("project");
  // Long, unhighlighted notes in live spaces are where distilling pays off most.
  const [candidates] = useState(() =>
    library.active
      .filter((n) => !n.dailyDate && n.folderId && distillLevel(n) < 2 && facts(n.content).text.length > 280)
      .sort(byRecent)
      .slice(0, 4)
      .map((n) => n.id),
  );
  const toDistill = library.active.filter((n) => candidates.includes(n.id));

  return (
    <Page>
      <h1 className="text-[32px] font-semibold tracking-[-0.03em]">Weekly review</h1>
      <p className="mt-1 text-[15px] text-soft">
        Ten minutes to start the week with a clear head. {last ? `Last done ${relativeDate(last).toLowerCase()}.` : ""}
      </p>
      <ol className="mt-7 mb-8 grid gap-2 sm:grid-cols-3">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              aria-current={i === step ? "step" : undefined}
              onClick={() => setStep(i)}
              className={cn("flex h-12 w-full items-center gap-3 rounded-xl px-3.5 text-left font-medium", i === step ? "bg-sheet shadow-sheet" : "text-soft hover:bg-hover")}
            >
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[12px]", i < step ? "bg-[var(--c-resource)] text-[var(--sheet)]" : "bg-hover")}>
                {i < step ? <Check className="size-3.5" /> : i + 1}
              </span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 &&
        (library.inbox.length ? (
          <Sorter notes={library.inbox} library={library} onClose={() => setStep(1)} />
        ) : (
          <Empty title="Inbox clear">Every note has a home.</Empty>
        ))}

      {step === 1 && (
        <div className="space-y-2">
          {projects.map((p) => {
            const notes = library.notesUnder(p.id);
            const next = openTasks(notes)[0];
            const touched = [...notes].sort(byRecent)[0]?.updatedAt ?? p.updatedAt;
            const due = p.dueDate ? dueLabel(p.dueDate) : null;
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-sheet p-4 shadow-sheet">
                <SpaceIcon folder={p} shelf="project" className="size-6 text-[20px]" />
                <div className="min-w-[200px] flex-1">
                  <a href={href({ page: "space", id: p.id })} className="font-semibold hover:underline">{p.name}</a>
                  <p className="text-[13px] text-soft">
                    {next ? `Next: ${next.text}` : "No next step written down"}
                  </p>
                </div>
                <p className={cn("text-[13px] text-soft", due?.late && "text-danger")}>
                  {due?.text ?? `Last touched ${relativeDate(touched).toLowerCase()}`}
                </p>
                <Button onClick={() => setSpaceArchived(p, true)}>
                  <Check className="size-4" /> Complete
                </Button>
              </div>
            );
          })}
          {!projects.length && <Empty title="No active projects">What do you want to finish next?</Empty>}
          <Button variant="ghost" onClick={() => ui.newSpace("project")}>
            <Plus className="size-4" /> New project
          </Button>
        </div>
      )}

      {step === 2 &&
        (toDistill.length ? (
          <>
            <p className="mb-4 max-w-[62ch] text-soft">
              Pick one. Bold what matters, highlight the best of that, then sum it up in a sentence.
              Next time you’ll get the point in seconds.
            </p>
            <NoteGrid notes={toDistill} library={library} />
          </>
        ) : (
          <Empty title="Nothing long enough to distill">Longer notes in your spaces will show up here.</Empty>
        ))}

      <div className="mt-8 flex gap-2">
        {step < 2 ? (
          <Button variant="primary" onClick={() => setStep(step + 1)}>Next: {STEPS[step + 1]!.toLowerCase()}</Button>
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              localStorage.setItem(KEY, new Date().toISOString());
              go({ page: "home" });
            }}
          >
            Finish review
          </Button>
        )}
      </div>
    </Page>
  );
}
