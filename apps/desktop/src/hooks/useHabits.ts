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
import {
  createLocalHabit,
  deleteLocalHabit,
  listLocalCheckIns,
  listLocalHabits,
  setLocalHabitCheckIn,
  updateLocalHabit,
} from "@/lib/localHabits";

const LOOKBACK_DAYS = 30;

export function useHabits(userId: string | null, useCloud: boolean) {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [checkIns, setCheckIns] = useState<HabitCheckIn[]>([]);
  const today = formatHabitDate();
  const fromDate = addDays(today, -(LOOKBACK_DAYS - 1));

  const refreshLocal = useCallback(() => {
    setHabits(listLocalHabits());
    setCheckIns(listLocalCheckIns(fromDate));
  }, [fromDate]);

  useEffect(() => {
    if (!useCloud || !userId) {
      refreshLocal();
      return;
    }
    const unsubHabits = subscribeToHabits(userId, setHabits, (error) => {
      console.error("Habits sync error:", error);
    });
    const unsubCheckIns = subscribeToHabitCheckIns(
      userId,
      setCheckIns,
      (error) => {
        console.error("Habit check-in sync error:", error);
      },
      { fromDate },
    );
    return () => {
      unsubHabits();
      unsubCheckIns();
    };
  }, [useCloud, userId, fromDate, refreshLocal]);

  const create = useCallback(
    async (opts: { name: string; cadence: HabitCadence; weekdays?: Weekday[] }) => {
      if (useCloud && userId) {
        return createHabit(userId, opts);
      }
      const habit = createLocalHabit({ ...opts, userId: userId ?? "local" });
      refreshLocal();
      return habit.id;
    },
    [useCloud, userId, refreshLocal],
  );

  const rename = useCallback(
    async (habitId: string, name: string) => {
      if (useCloud && userId) {
        await updateHabit(habitId, { name });
        return;
      }
      updateLocalHabit(habitId, { name });
      refreshLocal();
    },
    [useCloud, userId, refreshLocal],
  );

  const remove = useCallback(
    async (habitId: string) => {
      if (useCloud && userId) {
        await softDeleteHabit(habitId);
        return;
      }
      deleteLocalHabit(habitId);
      refreshLocal();
    },
    [useCloud, userId, refreshLocal],
  );

  const toggleCheckIn = useCallback(
    async (habitId: string, date: string, completed: boolean) => {
      // Optimistic update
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

      if (useCloud && userId) {
        await setHabitCheckIn(userId, habitId, date, completed);
        return;
      }
      setLocalHabitCheckIn(habitId, date, completed, userId ?? "local");
      refreshLocal();
    },
    [useCloud, userId, refreshLocal],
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
