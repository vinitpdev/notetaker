import { useMemo, useState } from "react";
import {
  WEEKDAY_LABELS,
  WEEKDAY_PRESET,
  WEEKEND_PRESET,
  addDays,
  buildCheckInMap,
  checkInKey,
  dueHabitsOn,
  eachDateInclusive,
  formatHabitSchedule,
  type Habit,
  type HabitCadence,
  type HabitCheckIn,
  type Weekday,
} from "@notetaker/shared";
import { cn } from "@/lib/utils";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Check, Plus, Trash2 } from "lucide-react";

/** UI schedule presets — stored as daily or weekly + weekdays. */
type SchedulePreset = "daily" | "weekdays" | "weekends" | "custom";

type Props = {
  habits: Habit[];
  checkIns: HabitCheckIn[];
  today: string;
  fromDate: string;
  stats: { percent: number; perfectDays: number; countedDays: number };
  streak: number;
  onCreate: (opts: {
    name: string;
    cadence: HabitCadence;
    weekdays?: Weekday[];
  }) => Promise<string>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => void;
  onToggle: (habitId: string, date: string, completed: boolean) => void;
};

const SCHEDULE_OPTIONS: { id: SchedulePreset; label: string }[] = [
  { id: "daily", label: "Daily" },
  { id: "weekdays", label: "Weekdays" },
  { id: "weekends", label: "Weekends" },
  { id: "custom", label: "Custom days" },
];

function scheduleToCreateOpts(preset: SchedulePreset, weekdays: Weekday[]): {
  cadence: HabitCadence;
  weekdays: Weekday[];
} {
  if (preset === "daily") return { cadence: "daily", weekdays: [] };
  if (preset === "weekdays") return { cadence: "weekly", weekdays: [...WEEKDAY_PRESET] };
  if (preset === "weekends") return { cadence: "weekly", weekdays: [...WEEKEND_PRESET] };
  return { cadence: "weekly", weekdays };
}

export function HabitTracker({
  habits,
  checkIns,
  today,
  fromDate,
  stats,
  streak,
  onCreate,
  onRename,
  onDelete,
  onToggle,
}: Props) {
  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState<SchedulePreset>("daily");
  const [weekdays, setWeekdays] = useState<Weekday[]>([1, 3, 5]);
  const [creating, setCreating] = useState(false);

  const checkMap = useMemo(() => buildCheckInMap(checkIns), [checkIns]);
  const dueToday = useMemo(() => dueHabitsOn(habits, today), [habits, today]);
  const recentDays = useMemo(
    () => eachDateInclusive(addDays(today, -13), today),
    [today],
  );

  const toggleWeekday = (day: Weekday) => {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  };

  const selectSchedule = (preset: SchedulePreset) => {
    setSchedule(preset);
    if (preset === "weekdays") setWeekdays([...WEEKDAY_PRESET]);
    if (preset === "weekends") setWeekdays([...WEEKEND_PRESET]);
    if (preset === "custom" && weekdays.length === 0) setWeekdays([1, 3, 5]);
  };

  const submit = async () => {
    if (!name.trim()) return;
    const opts = scheduleToCreateOpts(schedule, weekdays);
    if (opts.cadence === "weekly" && opts.weekdays.length === 0) return;
    setCreating(true);
    try {
      await onCreate({
        name: name.trim(),
        cadence: opts.cadence,
        weekdays: opts.weekdays,
      });
      setName("");
      setSchedule("daily");
      setWeekdays([1, 3, 5]);
    } finally {
      setCreating(false);
    }
  };

  const customNeedsDays = schedule === "custom" && weekdays.length === 0;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div className="titlebar-drag flex h-11 shrink-0 items-center justify-between px-6">
        <span className="titlebar-no-drag font-display text-[13px] font-semibold tracking-tight text-ink-bright/80">
          Habits
        </span>
      </div>

      <div className="note-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-8 pb-12 pt-2">
        <div className="mx-auto w-full max-w-[620px] space-y-8">
          <header className="space-y-2">
            <h1 className="font-display text-[32px] font-semibold tracking-tight text-ink-bright">
              Today
            </h1>
            <p className="text-[14px] text-ink-muted">
              Check off what’s due. Custom-day habits only appear on the days you
              pick.
            </p>
          </header>

          <section className="grid grid-cols-3 gap-3">
            <StatCard
              label="Perfect days"
              value={`${stats.percent}%`}
              hint={`${stats.perfectDays} of ${stats.countedDays} days · last 30`}
            />
            <StatCard
              label="Streak"
              value={`${streak}`}
              hint="Consecutive perfect days"
            />
            <StatCard
              label="Due today"
              value={`${dueToday.length}`}
              hint={
                dueToday.length
                  ? `${dueToday.filter((h) => checkMap.has(checkInKey(h.id, today))).length} done`
                  : "Nothing scheduled"
              }
            />
          </section>

          <section className="space-y-2">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              Recent
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {recentDays.map((day) => {
                const due = dueHabitsOn(habits, day);
                let tone: "empty" | "partial" | "perfect" | "missed" = "empty";
                if (due.length > 0) {
                  const done = due.filter((h) =>
                    checkMap.has(checkInKey(h.id, day)),
                  ).length;
                  if (done === due.length) tone = "perfect";
                  else if (done === 0 && day < today) tone = "missed";
                  else if (done > 0) tone = "partial";
                  else tone = "missed";
                  if (day === today && done === 0) tone = "partial";
                }
                return (
                  <div
                    key={day}
                    title={day}
                    className={cn(
                      "h-8 w-8 rounded-md border text-[10px] font-medium",
                      "flex items-center justify-center",
                      tone === "perfect" &&
                        "border-accent/50 bg-accent/25 text-ink-bright",
                      tone === "partial" &&
                        "border-border-dark bg-white/[0.04] text-ink-muted",
                      tone === "missed" &&
                        "border-border-dark bg-black/20 text-ink-muted",
                      tone === "empty" &&
                        "border-transparent bg-transparent text-ink-muted/50",
                      day === today && "ring-1 ring-accent/40",
                    )}
                  >
                    {day.slice(8)}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              Due today
            </h2>
            {dueToday.length === 0 ? (
              <p className="rounded-xl border border-border-dark bg-surface/60 px-4 py-6 text-[14px] text-ink-muted">
                No habits due today. Add a daily habit, or a custom schedule that
                includes this weekday.
              </p>
            ) : (
              <ul className="space-y-2">
                {dueToday.map((habit) => {
                  const done = checkMap.has(checkInKey(habit.id, today));
                  return (
                    <li key={habit.id}>
                      <button
                        type="button"
                        onClick={() => onToggle(habit.id, today, !done)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition",
                          done
                            ? "border-accent/35 bg-accent/10"
                            : "border-border-dark bg-surface/70 hover:bg-white/[0.04]",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-6 w-6 items-center justify-center rounded-md border",
                            done
                              ? "border-accent bg-accent text-[#1a1820]"
                              : "border-border-dark text-transparent",
                          )}
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium text-ink-bright">
                            {habit.name}
                          </span>
                          <span className="text-[12px] text-ink-muted">
                            {formatHabitSchedule(habit)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              All habits
            </h2>
            {habits.length === 0 ? (
              <p className="text-[14px] text-ink-muted">No habits yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {habits.map((habit) => (
                  <li
                    key={habit.id}
                    className="group flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/[0.03]"
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left text-[14px] font-medium text-ink-bright"
                      onDoubleClick={() => {
                        const next = window.prompt("Rename habit", habit.name);
                        if (next?.trim()) void onRename(habit.id, next.trim());
                      }}
                      title="Double-click to rename"
                    >
                      {habit.name}
                    </button>
                    <span className="shrink-0 text-[11px] text-ink-muted">
                      {formatHabitSchedule(habit)}
                    </span>
                    <button
                      type="button"
                      className="hidden rounded-md p-1.5 text-ink-muted hover:bg-red-500/15 hover:text-red-400 group-hover:block"
                      title="Delete habit"
                      onClick={() => onDelete(habit.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-border-dark bg-surface/50 p-4">
            <h2 className="text-[13px] font-semibold text-ink-bright">
              New habit
            </h2>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Morning stretch"
              className="h-10"
              onKeyDown={(e) => {
                if (e.key === "Enter") void submit();
              }}
            />
            <div className="space-y-2">
              <p className="text-[12px] font-medium text-ink-muted">Frequency</p>
              <div className="flex flex-wrap gap-2">
                {SCHEDULE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => selectSchedule(opt.id)}
                    className={cn(
                      "h-8 rounded-md px-3 text-[12px] font-medium transition",
                      schedule === opt.id
                        ? "bg-accent text-[#1a1820]"
                        : "bg-black/25 text-ink-muted hover:bg-white/[0.06]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {schedule !== "daily" && (
              <div className="space-y-2">
                <p className="text-[12px] font-medium text-ink-muted">
                  {schedule === "custom"
                    ? "Pick the days this habit is due"
                    : "Scheduled on"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_LABELS.map((label, idx) => {
                    const day = idx as Weekday;
                    const on = weekdays.includes(day);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          if (schedule !== "custom") setSchedule("custom");
                          toggleWeekday(day);
                        }}
                        className={cn(
                          "h-8 min-w-10 rounded-md px-2 text-[12px] font-medium transition",
                          on
                            ? "bg-accent/25 text-ink-bright ring-1 ring-accent/40"
                            : "bg-black/20 text-ink-muted hover:bg-white/[0.05]",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {customNeedsDays && (
                  <p className="text-[12px] text-red-400/90">
                    Select at least one day.
                  </p>
                )}
              </div>
            )}
            <Button
              className="h-9"
              disabled={creating || !name.trim() || customNeedsDays}
              onClick={() => void submit()}
            >
              <Plus className="h-3.5 w-3.5" />
              Add habit
            </Button>
          </section>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-border-dark bg-surface/60 px-3 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
        {label}
      </div>
      <div className="mt-1 font-display text-[28px] font-semibold tracking-tight text-ink-bright">
        {value}
      </div>
      <div className="mt-0.5 text-[11px] text-ink-muted">{hint}</div>
    </div>
  );
}
