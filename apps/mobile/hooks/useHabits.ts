import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDays,
  formatHabitDate,
  perfectDayRate,
  perfectDayStreak,
  type Habit,
  type HabitCadence,
  type HabitCheckIn,
  type Weekday,
} from "@notetaker/shared";
import {
  createHabit,
  updateHabit,
  softDeleteHabit,
  subscribeToHabits,
  setHabitCheckIn,
  subscribeToHabitCheckIns,
} from "@notetaker/firebase";

const LOOKBACK_DAYS = 30;

export function useHabits(userId: string | null) {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [checkIns, setCheckIns] = useState<HabitCheckIn[]>([]);
  const today = formatHabitDate();
  const fromDate = addDays(today, -(LOOKBACK_DAYS - 1));

  useEffect(() => {
    if (!userId) {
      setHabits([]);
      setCheckIns([]);
      return;
    }
    const unsubHabits = subscribeToHabits(userId, setHabits);
    const unsubCheckIns = subscribeToHabitCheckIns(userId, setCheckIns, undefined, {
      fromDate,
    });
    return () => {
      unsubHabits();
      unsubCheckIns();
    };
  }, [userId, fromDate]);

  const create = useCallback(
    async (opts: { name: string; cadence: HabitCadence; weekdays?: Weekday[] }) => {
      if (!userId) throw new Error("Sign in required");
      return createHabit(userId, opts);
    },
    [userId],
  );

  const rename = useCallback(async (habitId: string, name: string) => {
    await updateHabit(habitId, { name });
  }, []);

  const remove = useCallback(async (habitId: string) => {
    await softDeleteHabit(habitId);
  }, []);

  const toggleCheckIn = useCallback(
    async (habitId: string, date: string, completed: boolean) => {
      setCheckIns((prev) => {
        const idx = prev.findIndex((c) => c.habitId === habitId && c.date === date);
        const now = new Date();
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx]!, completed, updatedAt: now };
          return next;
        }
        return [
          ...prev,
          {
            id: `tmp_${habitId}_${date}`,
            userId: userId ?? "local",
            habitId,
            date,
            completed,
            createdAt: now,
            updatedAt: now,
          },
        ];
      });

      if (!userId) return;
      await setHabitCheckIn(userId, habitId, date, completed);
    },
    [userId],
  );

  const stats = useMemo(
    () => perfectDayRate(habits, checkIns, fromDate, today),
    [habits, checkIns, fromDate, today],
  );

  const streak = useMemo(
    () => perfectDayStreak(habits, checkIns, today),
    [habits, checkIns, today],
  );

  return {
    habits,
    checkIns,
    today,
    fromDate,
    stats,
    streak,
    create,
    rename,
    remove,
    toggleCheckIn,
  };
}
