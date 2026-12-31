import { useEffect, useState } from "react";
import type { Theme } from "@notetaker/shared";
import { DEFAULT_LLM_MODEL, DEFAULT_STT_MODEL } from "@notetaker/ai";

const THEME = "mynotes.theme";
const VOICE = "mynotes.voice";

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(THEME) as Theme | null) ?? "system");
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const dark = theme === "dark" || (theme === "system" && systemDark);
  useEffect(() => {
    localStorage.setItem(THEME, theme);
    document.documentElement.classList.toggle("dark", dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#17171a" : "#f4f4f6");
  }, [theme, dark]);
  return { theme, setTheme, dark };
}

export type VoicePrefs = { apiKey: string; sttModel: string; llmModel: string };

export function loadVoicePrefs(): VoicePrefs {
  const defaults = { apiKey: "", sttModel: DEFAULT_STT_MODEL, llmModel: DEFAULT_LLM_MODEL };
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(VOICE) ?? "{}") as Partial<VoicePrefs>) };
  } catch {
    return defaults;
  }
}

export function saveVoicePrefs(prefs: VoicePrefs) {
  localStorage.setItem(VOICE, JSON.stringify(prefs));
}
