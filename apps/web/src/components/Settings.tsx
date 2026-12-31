import { useState } from "react";
import type { Theme } from "@notetaker/shared";
import { DEFAULT_LLM_MODEL, DEFAULT_STT_MODEL } from "@notetaker/ai";
import { getStore } from "@/data/store";
import type { VoicePrefs } from "@/lib/prefs";
import { cn, downloadText, MOD, today } from "@/lib/utils";
import { Button, Input, Modal } from "./ui";

const SHORTCUTS = [
  [`${MOD}K`, "Search, jump or capture"],
  ["N", "New note"],
  ["M", "Move the open note"],
  [`${MOD}Shift H`, "Highlight"],
  ["/", "Insert a block"],
  ["@", "Link another note"],
];

export function SettingsDialog({
  theme,
  onTheme,
  voice,
  onVoice,
  onSignOut,
  onClose,
}: {
  theme: Theme;
  onTheme: (t: Theme) => void;
  voice: VoicePrefs;
  onVoice: (v: VoicePrefs) => void;
  onSignOut: (() => void) | null;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState({ ...voice, apiKey: "" });
  const account = getStore().backend.accountLabel;
  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="space-y-7 overflow-y-auto px-5 pt-2 pb-5">
        <section>
          <h3 className="mb-2 font-medium">Appearance</h3>
          <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
            {(["light", "dark", "system"] as Theme[]).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={theme === t}
                onClick={() => onTheme(t)}
                className={cn("h-9 rounded-lg text-[13px] font-medium capitalize", theme === t ? "bg-raised shadow-sheet" : "text-soft")}
              >
                {t}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3 className="mb-2 font-medium">Voice notes</h3>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              onVoice({
                apiKey: draft.apiKey.trim() || voice.apiKey,
                sttModel: draft.sttModel.trim() || DEFAULT_STT_MODEL,
                llmModel: draft.llmModel.trim() || DEFAULT_LLM_MODEL,
              });
              onClose();
            }}
          >
            <Input
              type="password"
              autoComplete="off"
              aria-label="OpenRouter API key"
              placeholder={voice.apiKey ? "Key saved. Type to replace it." : "OpenRouter API key"}
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
            />
            <details>
              <summary className="cursor-pointer py-1 text-[13px] text-soft">Models</summary>
              <div className="mt-2 space-y-2">
                <Input aria-label="Speech model" value={draft.sttModel} onChange={(e) => setDraft({ ...draft, sttModel: e.target.value })} />
                <Input aria-label="Writing model" value={draft.llmModel} onChange={(e) => setDraft({ ...draft, llmModel: e.target.value })} />
              </div>
            </details>
            <p className="text-[12.5px] text-soft">The key stays in this browser and is only sent to OpenRouter.</p>
            <div className="flex gap-2">
              <Button type="submit">Save</Button>
              {voice.apiKey && (
                <Button variant="ghost" onClick={() => onVoice({ ...voice, apiKey: "" })}>
                  Remove key
                </Button>
              )}
            </div>
          </form>
        </section>
        <section>
          <h3 className="mb-2 font-medium">Shortcuts</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
            {SHORTCUTS.map(([keys, what]) => (
              <div key={keys} className="contents">
                <dt className="font-medium tabular-nums">{keys}</dt>
                <dd className="text-soft">{what}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="flex flex-wrap items-center gap-2 border-t border-line pt-5">
          <Button
            onClick={() =>
              downloadText(`my-notes-${today()}.json`, JSON.stringify(getStore().exportAll(), null, 2), "application/json")
            }
          >
            Download all my notes
          </Button>
          {onSignOut && (
            <Button variant="ghost" onClick={onSignOut}>
              Sign out{account ? ` of ${account}` : ""}
            </Button>
          )}
        </section>
      </div>
    </Modal>
  );
}
