import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatHabitDate, parseHabitDate } from "@notetaker/shared";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function relativeDate(value: Date | string | number): string {
  const date = new Date(value);
  const mins = Math.floor((Date.now() - date.getTime()) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

export const today = () => formatHabitDate();

export function longDate(day: string): string {
  return parseHabitDate(day).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

/** "Due today", "3 days left", "2 days over" */
export function dueLabel(day: string): { text: string; late: boolean } {
  const diff = Math.round(
    (parseHabitDate(day).getTime() - parseHabitDate(today()).getTime()) / 86_400_000,
  );
  if (diff === 0) return { text: "Due today", late: false };
  if (diff === 1) return { text: "Due tomorrow", late: false };
  if (diff < 0) return { text: `${-diff} day${diff === -1 ? "" : "s"} over`, late: true };
  if (diff <= 14) return { text: `${diff} days left`, late: false };
  return {
    text: `Due ${parseHabitDate(day).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`,
    late: false,
  };
}

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD = isMac ? "⌘" : "Ctrl ";

export function downloadText(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFileName(title: string) {
  return title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").trim().slice(0, 80) || "Untitled";
}
