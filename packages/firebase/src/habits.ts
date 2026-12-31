import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
  type Timestamp,
} from "firebase/firestore";
import type { Habit, HabitCadence, HabitCheckIn, Weekday } from "@notetaker/shared";
import { getFirebaseDb } from "./config.js";

const HABITS = "habits";
const CHECK_INS = "habitCheckIns";

function toDate(value: unknown): Date {
  if (value && typeof value === "object" && "toDate" in value) {
    return (value as Timestamp).toDate();
  }
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") return new Date(value);
  return new Date();
}

function mapHabit(id: string, data: Record<string, unknown>): Habit {
  return {
    id,
    userId: String(data.userId ?? ""),
    name: String(data.name ?? "Untitled habit"),
    cadence: (data.cadence === "weekly" ? "weekly" : "daily") as HabitCadence,
    weekdays: Array.isArray(data.weekdays)
      ? (data.weekdays.filter((n) => typeof n === "number") as Weekday[])
      : [],
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
    isDeleted: Boolean(data.isDeleted),
  };
}

function mapCheckIn(id: string, data: Record<string, unknown>): HabitCheckIn {
  return {
    id,
    userId: String(data.userId ?? ""),
    habitId: String(data.habitId ?? ""),
    date: String(data.date ?? ""),
    completed: Boolean(data.completed),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function createHabit(
  userId: string,
  opts: {
    /** Client-generated id, so optimistic UI and the stored doc agree. */
    id?: string;
    name: string;
    cadence: HabitCadence;
    weekdays?: Weekday[];
  },
): Promise<string> {
  const habits = collection(getFirebaseDb(), HABITS);
  const ref = opts.id ? doc(habits, opts.id) : doc(habits);
  await setDoc(ref, {
    userId,
    name: opts.name.trim() || "Untitled habit",
    cadence: opts.cadence,
    weekdays: opts.cadence === "weekly" ? (opts.weekdays ?? []) : [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    isDeleted: false,
  });
  return ref.id;
}

export async function updateHabit(
  habitId: string,
  patch: {
    name?: string;
    cadence?: HabitCadence;
    weekdays?: Weekday[];
    isDeleted?: boolean;
  },
): Promise<void> {
  await updateDoc(doc(getFirebaseDb(), HABITS, habitId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function softDeleteHabit(habitId: string): Promise<void> {
  await updateHabit(habitId, { isDeleted: true });
}

export function subscribeToHabits(
  userId: string,
  callback: (habits: Habit[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const q = query(
    collection(getFirebaseDb(), HABITS),
    where("userId", "==", userId),
    where("isDeleted", "==", false),
    orderBy("createdAt", "asc"),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      callback(snapshot.docs.map((d) => mapHabit(d.id, d.data() as Record<string, unknown>)));
    },
    (error) => onError?.(error),
  );
}

/** Upsert check-in keyed by userId + habitId + date. */
export async function setHabitCheckIn(
  userId: string,
  habitId: string,
  date: string,
  completed: boolean,
): Promise<string> {
  const db = getFirebaseDb();
  const existing = await findCheckInId(userId, habitId, date);
  if (existing) {
    await updateDoc(doc(db, CHECK_INS, existing), {
      completed,
      updatedAt: serverTimestamp(),
    });
    return existing;
  }
  const ref = await addDoc(collection(db, CHECK_INS), {
    userId,
    habitId,
    date,
    completed,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

async function findCheckInId(
  userId: string,
  habitId: string,
  date: string,
): Promise<string | null> {
  const q = query(
    collection(getFirebaseDb(), CHECK_INS),
    where("userId", "==", userId),
    where("habitId", "==", habitId),
    where("date", "==", date),
  );
  const snap = await getDocs(q);
  return snap.docs[0]?.id ?? null;
}

export function subscribeToHabitCheckIns(
  userId: string,
  callback: (checkIns: HabitCheckIn[]) => void,
  onError?: (error: Error) => void,
  opts?: { fromDate?: string },
): Unsubscribe {
  const constraints = [
    where("userId", "==", userId),
    orderBy("date", "desc"),
  ];
  if (opts?.fromDate) {
    constraints.splice(1, 0, where("date", ">=", opts.fromDate));
  }

  const q = query(collection(getFirebaseDb(), CHECK_INS), ...constraints);

  return onSnapshot(
    q,
    (snapshot) => {
      callback(
        snapshot.docs.map((d) => mapCheckIn(d.id, d.data() as Record<string, unknown>)),
      );
    },
    (error) => onError?.(error),
  );
}
