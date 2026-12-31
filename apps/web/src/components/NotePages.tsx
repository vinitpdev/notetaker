import { lazy, Suspense, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, parseHabitDate } from "@notetaker/shared";
import { getStore, useData } from "@/data/store";
import { go, href } from "@/lib/router";
import { cn, longDate, today } from "@/lib/utils";
import { Button, Empty, Page } from "./ui";

// The editor is most of the app's weight; other screens open without it.
const NoteEditor = lazy(() => import("./NoteEditor"));

export function NotePage({ id, dark }: { id: string; dark: boolean }) {
  const { notes, ready } = useData();
  const note = notes.find((n) => n.id === id);
  if (!note) {
    return ready ? (
      <Page>
        <Empty title="This note no longer exists" action={<Button onClick={() => go({ page: "home" })}>Go home</Button>} />
      </Page>
    ) : null;
  }
  return (
    <Suspense>
      <NoteEditor key={note.id} note={note} dark={dark} />
    </Suspense>
  );
}

function DayStrip({ day, written }: { day: string; written: Set<string> }) {
  const now = today();
  const start = addDays(day, -((parseHabitDate(day).getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const link = "grid size-9 shrink-0 place-items-center rounded-lg text-soft hover:bg-hover";
  return (
    <nav aria-label="Days" className="mb-7 flex items-center gap-1">
      <a href={href({ page: "daily", day: addDays(day, -7) })} aria-label="Previous week" className={link}>
        <ChevronLeft className="size-4" />
      </a>
      <div className="grid flex-1 grid-cols-7 gap-1">
        {week.map((d) => (
          <a
            key={d}
            href={href({ page: "daily", day: d })}
            aria-current={d === day ? "date" : undefined}
            aria-label={longDate(d)}
            className={cn(
              "flex flex-col items-center rounded-xl py-1.5 transition",
              d === day ? "bg-solid text-on-solid" : "hover:bg-hover",
            )}
          >
            <span className={cn("text-[11px]", d !== day && "text-faint")}>
              {parseHabitDate(d).toLocaleDateString(undefined, { weekday: "short" })}
            </span>
            <span className={cn("text-[15px] font-semibold tabular-nums", d === now && d !== day && "text-[var(--c-project)]")}>
              {Number(d.slice(8))}
            </span>
            <span className={cn("size-1 rounded-full", written.has(d) && "bg-current opacity-60")} />
          </a>
        ))}
      </div>
      <a href={href({ page: "daily", day: addDays(day, 7) })} aria-label="Next week" className={link}>
        <ChevronRight className="size-4" />
      </a>
    </nav>
  );
}

export function DailyPage({ day = today(), dark }: { day?: string; dark: boolean }) {
  const { notes, ready } = useData();
  const daily = notes.filter((n) => n.dailyDate);
  const note = daily.find((n) => n.dailyDate === day);
  const written = new Set(daily.map((n) => n.dailyDate!));
  const creating = useRef<string | null>(null);
  const create = () => {
    if (creating.current === day) return;
    creating.current = day;
    getStore().createNote({ title: longDate(day), dailyDate: day });
  };
  const isToday = day === today();
  useEffect(() => {
    if (ready && isToday && !note) create();
  });

  if (note) {
    return (
      <Suspense>
        <NoteEditor key={note.id} note={note} dark={dark} header={<DayStrip day={day} written={written} />} />
      </Suspense>
    );
  }
  if (isToday) return null;
  return (
    <Page className="max-w-[820px]">
      <DayStrip day={day} written={written} />
      <Empty title={longDate(day)} action={<Button onClick={create}>Write something</Button>}>
        No note for this day.
      </Empty>
    </Page>
  );
}
