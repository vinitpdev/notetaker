import { newId, type Habit, type HabitCadence, type HabitCheckIn, type Weekday } from "@notetaker/shared";

const HABITS_KEY = "mynotes.local.habits";
const CHECKINS_KEY = "mynotes.local.habitCheckIns";

function loadHabits(): Habit[] {
  try {
    const raw = localStorage.getItem(HABITS_KEY);
    if (!raw) return [];
    return (JSON.parse(raw) as Habit[]).map((h) => ({
      ...h,
      weekdays: h.weekdays ?? [],
      createdAt: new Date(h.createdAt),
      updatedAt: new Date(h.updatedAt),
    }));
  } catch {
    return [];
  }
}

function saveHabits(habits: Habit[]): void {
  localStorage.setItem(HABITS_KEY, JSON.stringify(habits));
}

function loadCheckIns(): HabitCheckIn[] {
  try {
    const raw = localStorage.getItem(CHECKINS_KEY);
    if (!raw) return [];
    return (JSON.parse(raw) as HabitCheckIn[]).map((c) => ({
      ...c,
      createdAt: new Date(c.createdAt),
      updatedAt: new Date(c.updatedAt),
    }));
  } catch {
    return [];
  }
}

function saveCheckIns(checkIns: HabitCheckIn[]): void {
  localStorage.setItem(CHECKINS_KEY, JSON.stringify(checkIns));
}

export function listLocalHabits(): Habit[] {
  return loadHabits()
    .filter((h) => !h.isDeleted)
    .sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
}

export function createLocalHabit(opts: {
  name: string;
  cadence: HabitCadence;
  weekdays?: Weekday[];
  userId?: string;
}): Habit {
  const now = new Date();
  const habit: Habit = {
    id: newId(),
    userId: opts.userId ?? "local",
    name: opts.name.trim() || "Untitled habit",
    cadence: opts.cadence,
    weekdays: opts.cadence === "weekly" ? (opts.weekdays ?? []) : [],
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
  };
  const habits = loadHabits();
  habits.push(habit);
  saveHabits(habits);
  return habit;
}

export function updateLocalHabit(
  id: string,
  patch: {
    name?: string;
    cadence?: HabitCadence;
    weekdays?: Weekday[];
    isDeleted?: boolean;
  },
): void {
  const habits = loadHabits();
  const idx = habits.findIndex((h) => h.id === id);
  if (idx === -1) return;
  habits[idx] = { ...habits[idx]!, ...patch, updatedAt: new Date() };
  saveHabits(habits);
}

export function deleteLocalHabit(id: string): void {
  updateLocalHabit(id, { isDeleted: true });
}

export function listLocalCheckIns(fromDate?: string): HabitCheckIn[] {
  return loadCheckIns()
    .filter((c) => (fromDate ? c.date >= fromDate : true))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function setLocalHabitCheckIn(
  habitId: string,
  date: string,
  completed: boolean,
  userId?: string,
): HabitCheckIn {
  const checkIns = loadCheckIns();
  const idx = checkIns.findIndex((c) => c.habitId === habitId && c.date === date);
  const now = new Date();
  if (idx >= 0) {
    checkIns[idx] = { ...checkIns[idx]!, completed, updatedAt: now };
    saveCheckIns(checkIns);
    return checkIns[idx]!;
  }
  const created: HabitCheckIn = {
    id: newId(),
    userId: userId ?? "local",
    habitId,
    date,
    completed,
    createdAt: now,
    updatedAt: now,
  };
  checkIns.push(created);
  saveCheckIns(checkIns);
  return created;
}
