import { z } from "zod";

/** 0 = Sunday … 6 = Saturday (JS Date.getDay()). */
export const WeekdaySchema = z.number().int().min(0).max(6);
export type Weekday = z.infer<typeof WeekdaySchema>;

export const HabitCadenceSchema = z.enum(["daily", "weekly"]);
export type HabitCadence = z.infer<typeof HabitCadenceSchema>;

export const HabitSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  cadence: HabitCadenceSchema,
  /** Used when cadence is weekly; ignored for daily. */
  weekdays: z.array(WeekdaySchema).default([]),
  createdAt: z.union([z.string(), z.date(), z.number()]),
  updatedAt: z.union([z.string(), z.date(), z.number()]),
  isDeleted: z.boolean().default(false),
});

export type Habit = z.infer<typeof HabitSchema>;

export const HabitCheckInSchema = z.object({
  id: z.string(),
  userId: z.string(),
  habitId: z.string(),
  /** Local calendar day YYYY-MM-DD */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  completed: z.boolean(),
  createdAt: z.union([z.string(), z.date(), z.number()]),
  updatedAt: z.union([z.string(), z.date(), z.number()]),
});

export type HabitCheckIn = z.infer<typeof HabitCheckInSchema>;

export function formatHabitDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseHabitDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseHabitDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return formatHabitDate(dt);
}

export function eachDateInclusive(from: string, to: string): string[] {
  const out: string[] = [];
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

export function isHabitDueOn(habit: Habit, dateStr: string): boolean {
  if (habit.isDeleted) return false;
  if (habit.cadence === "daily") return true;
  const day = parseHabitDate(dateStr).getDay() as Weekday;
  return habit.weekdays.includes(day);
}

export function dueHabitsOn(habits: Habit[], dateStr: string): Habit[] {
  return habits.filter((h) => isHabitDueOn(h, dateStr));
}

export function checkInKey(habitId: string, dateStr: string): string {
  return `${habitId}:${dateStr}`;
}

export function buildCheckInMap(checkIns: HabitCheckIn[]): Map<string, HabitCheckIn> {
  const map = new Map<string, HabitCheckIn>();
  for (const c of checkIns) {
    if (c.completed) map.set(checkInKey(c.habitId, c.date), c);
  }
  return map;
}

export function allDueHabitsCompleted(
  habits: Habit[],
  checkIns: HabitCheckIn[],
  dateStr: string,
): boolean {
  const due = dueHabitsOn(habits, dateStr);
  if (due.length === 0) return false;
  const map = buildCheckInMap(checkIns);
  return due.every((h) => map.has(checkInKey(h.id, dateStr)));
}

export function perfectDayRate(
  habits: Habit[],
  checkIns: HabitCheckIn[],
  from: string,
  to: string,
): { percent: number; perfectDays: number; countedDays: number } {
  const days = eachDateInclusive(from, to);
  let counted = 0;
  let perfect = 0;
  for (const day of days) {
    const due = dueHabitsOn(habits, day);
    if (due.length === 0) continue;
    counted += 1;
    if (allDueHabitsCompleted(habits, checkIns, day)) perfect += 1;
  }
  return {
    percent: counted === 0 ? 0 : Math.round((perfect / counted) * 100),
    perfectDays: perfect,
    countedDays: counted,
  };
}

export function perfectDayStreak(
  habits: Habit[],
  checkIns: HabitCheckIn[],
  endDate: string = formatHabitDate(),
): number {
  let streak = 0;
  let cur = endDate;
  for (let i = 0; i < 366; i++) {
    const due = dueHabitsOn(habits, cur);
    if (due.length === 0) {
      cur = addDays(cur, -1);
      continue;
    }
    if (!allDueHabitsCompleted(habits, checkIns, cur)) break;
    streak += 1;
    cur = addDays(cur, -1);
  }
  return streak;
}

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const WEEKDAY_PRESET = [1, 2, 3, 4, 5] as const satisfies readonly Weekday[];
export const WEEKEND_PRESET = [0, 6] as const satisfies readonly Weekday[];

function sameWeekdays(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((d, i) => d === right[i]);
}

/** Human-readable schedule for lists and check-in rows. */
export function formatHabitSchedule(habit: Pick<Habit, "cadence" | "weekdays">): string {
  if (habit.cadence === "daily") return "Daily";
  const days = habit.weekdays ?? [];
  if (days.length === 0) return "Custom days";
  if (sameWeekdays(days, WEEKDAY_PRESET)) return "Weekdays";
  if (sameWeekdays(days, WEEKEND_PRESET)) return "Weekends";
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => WEEKDAY_LABELS[d as Weekday])
    .join(" · ");
}
