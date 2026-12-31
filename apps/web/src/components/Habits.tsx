import { useState } from "react";
import { Check, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addDays,
  buildCheckInMap,
  checkInKey,
  eachDateInclusive,
  formatHabitSchedule,
  isHabitDueOn,
  parseHabitDate,
  perfectDayRate,
  perfectDayStreak,
  WEEKDAY_LABELS,
  type Habit,
  type Weekday,
} from "@notetaker/shared";
import { getStore, useData } from "@/data/store";
import { cn, longDate, today } from "@/lib/utils";
import { Button, Empty, Input, Menu, Modal, Page } from "./ui";

const ALL: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

function HabitDialog({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const [name, setName] = useState(habit?.name ?? "");
  const [days, setDays] = useState<Weekday[]>(ALL);
  return (
    <Modal title={habit ? "Rename habit" : "New habit"} onClose={onClose}>
      <form
        className="space-y-4 px-5 pt-1 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !days.length) return;
          if (habit) getStore().updateHabit(habit.id, { name: name.trim() });
          else {
            const daily = days.length === 7;
            getStore().createHabit({
              name: name.trim(),
              cadence: daily ? "daily" : "weekly",
              weekdays: daily ? [] : [...days].sort(),
            });
          }
          onClose();
        }}
      >
        <Input autoFocus aria-label="Habit" placeholder="Read for 20 minutes" value={name} onChange={(e) => setName(e.target.value)} />
        {!habit && (
          <fieldset>
            <legend className="mb-2 text-[13px] text-soft">On these days</legend>
            <div className="grid grid-cols-7 gap-1.5">
              {ALL.map((d) => {
                const on = days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
                    className={cn("h-10 rounded-lg text-[13px] font-medium", on ? "bg-solid text-on-solid" : "bg-canvas text-soft")}
                  >
                    {WEEKDAY_LABELS[d]}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || !days.length}>{habit ? "Rename" : "Create habit"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function HabitsPage() {
  const { habits, checkins } = useData();
  const [dialog, setDialog] = useState<{ habit?: Habit } | null>(null);
  const now = today();
  const days = eachDateInclusive(addDays(now, -6), now);
  const checked = buildCheckInMap(checkins);
  const rate = perfectDayRate(habits, checkins, addDays(now, -29), now);
  // An unfinished today shouldn't read as a broken streak.
  const streak = perfectDayStreak(habits, checkins, now) || perfectDayStreak(habits, checkins, addDays(now, -1));
  return (
    <Page className="max-w-[820px]">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold tracking-[-0.03em]">Habits</h1>
          {habits.length > 0 && (
            <p className="mt-1 text-[15px] text-soft">
              {streak > 0 ? `${streak}-day streak. ` : ""}
              Everything done on {rate.perfectDays} of the last {rate.countedDays} days.
            </p>
          )}
        </div>
        <Button variant="primary" onClick={() => setDialog({})}>
          <Plus className="size-4" /> New habit
        </Button>
      </header>
      {habits.length ? (
        <div className="rounded-2xl bg-sheet p-3 shadow-sheet sm:p-4">
          <div className="grid grid-cols-[1fr_auto] items-center gap-x-2">
            <span />
            <div className="mr-9 flex gap-1">
              {days.map((d) => (
                <span key={d} className={cn("w-8 text-center text-[11px] sm:w-10", d === now ? "font-semibold" : "text-faint", d < addDays(now, -3) && "max-sm:hidden")}>
                  {WEEKDAY_LABELS[parseHabitDate(d).getDay()]}
                </span>
              ))}
            </div>
          </div>
          {habits.map((h) => (
            <div key={h.id} className="flex min-h-14 items-center gap-1 rounded-lg pl-2">
              <div className="min-w-0 flex-1 pr-2">
                <p className="truncate font-medium">{h.name}</p>
                <p className="text-[12px] text-faint">{formatHabitSchedule(h)}</p>
              </div>
              {days.map((d) => {
                const done = checked.has(checkInKey(h.id, d));
                const due = isHabitDueOn(h, d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={done}
                    aria-label={`${h.name}, ${longDate(d)}`}
                    onClick={() => getStore().setCheckIn(h.id, d, !done)}
                    className={cn(
                      "grid h-9 w-8 place-items-center rounded-lg transition sm:w-10",
                      done ? "bg-[var(--c-resource)] text-[var(--sheet)]" : due ? "bg-hover hover:bg-line" : "text-transparent hover:bg-hover",
                      d < addDays(now, -3) && "max-sm:hidden",
                    )}
                  >
                    {done && <Check className="size-4" />}
                  </button>
                );
              })}
              <Menu
                label={`Actions for ${h.name}`}
                icon={<MoreHorizontal />}
                items={[
                  { label: "Rename", icon: <Pencil />, onSelect: () => setDialog({ habit: h }) },
                  {
                    label: "Delete",
                    icon: <Trash2 />,
                    danger: true,
                    onSelect: () => {
                      const store = getStore();
                      store.updateHabit(h.id, { isDeleted: true });
                      toast(`Deleted “${h.name}”`, { duration: 10_000, action: { label: "Undo", onClick: () => store.updateHabit(h.id, { isDeleted: false }) } });
                    },
                  },
                ]}
              />
            </div>
          ))}
        </div>
      ) : (
        <Empty title="No habits yet" action={<Button onClick={() => setDialog({})}><Plus className="size-4" /> New habit</Button>}>
          Small things you want to do regularly. They show up on Home on the days they’re due.
        </Empty>
      )}
      {dialog && <HabitDialog habit={dialog.habit} onClose={() => setDialog(null)} />}
    </Page>
  );
}
