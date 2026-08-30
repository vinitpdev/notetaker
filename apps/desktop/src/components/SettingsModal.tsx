import { useEffect, useState } from "react";
import type { Theme } from "@notetaker/shared";
import { DEFAULT_LLM_MODEL, DEFAULT_STT_MODEL } from "@notetaker/ai";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { X } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  sttModel: string;
  llmModel: string;
  onModelsChange: (stt: string, llm: string) => void;
  onLogout?: () => void;
  showLogout: boolean;
}

export function SettingsModal({
  open,
  onClose,
  theme,
  onThemeChange,
  sttModel,
  llmModel,
  onModelsChange,
  onLogout,
  showLogout,
}: Props) {
  const [apiKey, setApiKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [stt, setStt] = useState(sttModel);
  const [llm, setLlm] = useState(llmModel);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStt(sttModel || DEFAULT_STT_MODEL);
    setLlm(llmModel || DEFAULT_LLM_MODEL);
    void window.notetaker?.getOpenRouterKey().then((key) => {
      setHasKey(Boolean(key));
      setApiKey("");
    });
  }, [open, sttModel, llmModel]);

  if (!open) return null;

  const save = async () => {
    if (apiKey.trim()) {
      await window.notetaker.setOpenRouterKey(apiKey.trim());
      setHasKey(true);
      setApiKey("");
    }
    onModelsChange(stt.trim() || DEFAULT_STT_MODEL, llm.trim() || DEFAULT_LLM_MODEL);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-md">
      <div className="floating-sheet w-full max-w-lg rounded-[20px] p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-[1.75rem] font-semibold tracking-[-0.02em] text-ink-bright">
            Settings
          </h2>
          <Button variant="ghost" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-5">
          <section>
            <label className="mb-2 block text-sm font-medium">Theme</label>
            <div className="flex gap-2">
              {(["light", "dark", "system"] as Theme[]).map((t) => (
                <Button
                  key={t}
                  variant={theme === t ? "primary" : "secondary"}
                  onClick={() => onThemeChange(t)}
                  className="capitalize"
                >
                  {t}
                </Button>
              ))}
            </div>
          </section>

          <section>
            <label className="mb-2 block text-sm font-medium">OpenRouter API key</label>
            <Input
              type="password"
              placeholder={hasKey ? "••••••••  (enter to replace)" : "sk-or-…"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <p className="mt-1.5 text-xs text-ink-muted">
              Stored encrypted on this device via Electron safeStorage. Never synced to Firebase.
            </p>
            {hasKey && (
              <button
                type="button"
                className="mt-2 text-xs text-red-400 hover:underline"
                onClick={async () => {
                  await window.notetaker.clearOpenRouterKey();
                  setHasKey(false);
                }}
              >
                Clear stored key
              </button>
            )}
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">STT model</label>
              <Input value={stt} onChange={(e) => setStt(e.target.value)} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">LLM model</label>
              <Input
                value={llm}
                onChange={(e) => setLlm(e.target.value)}
                placeholder="deepseek/deepseek-v4-flash-0731"
              />
              <p className="mt-1 text-[11px] text-ink-muted">
                Default is deepseek/deepseek-v4-flash-0731 for voice → note organization.
              </p>
            </div>
          </section>

          <div className="flex items-center justify-between gap-3 pt-2">
            <div>
              {showLogout && onLogout && (
                <Button variant="ghost" onClick={onLogout}>
                  Sign out
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
              <Button onClick={() => void save()}>{saved ? "Saved" : "Save"}</Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
