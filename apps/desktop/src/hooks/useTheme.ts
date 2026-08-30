import { useEffect, useState } from "react";
import type { Theme } from "@notetaker/shared";

const KEY = "notetaker.theme";

const DARK_OVERLAY = { color: "#141416", symbolColor: "#f3f0ea" };
const LIGHT_OVERLAY = { color: "#f3f0ea", symbolColor: "#3a3a40" };

function resolveTheme(theme: Theme): "light" | "dark" {
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return theme;
}

function applyTitleBar(resolved: "light" | "dark") {
  const overlay = resolved === "dark" ? DARK_OVERLAY : LIGHT_OVERLAY;
  void window.notetaker?.setTitleBarOverlay?.(overlay);
}

export function useTheme(initial: Theme = "dark") {
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem(KEY) as Theme | null;
    // App is dark-first (award-app aesthetic). Migrate old "system" default to dark.
    if (!stored || stored === "system") return initial;
    return stored;
  });
  const [resolved, setResolved] = useState<"light" | "dark">(() => resolveTheme(theme));

  useEffect(() => {
    const next = resolveTheme(theme);
    setResolved(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.body.classList.toggle("dark", next === "dark");
    localStorage.setItem(KEY, theme);
    applyTitleBar(next);

    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => {
      const r = resolveTheme("system");
      setResolved(r);
      document.documentElement.classList.toggle("dark", r === "dark");
      document.body.classList.toggle("dark", r === "dark");
      applyTitleBar(r);
    };
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme]);

  return { theme, setTheme: setThemeState, resolved };
}
