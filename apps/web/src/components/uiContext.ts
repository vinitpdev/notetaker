import { createContext, useContext } from "react";
import type { NoteContent, Para } from "@notetaker/shared";

/** App-wide overlays any screen can open. */
export type Ui = {
  openPalette: () => void;
  openSettings: () => void;
  openVoice: () => void;
  /** Choose where a note lives. */
  move: (noteId: string) => void;
  newSpace: (para: Para, parentId?: string) => void;
  /** Create a note and open it. */
  newNote: (opts?: { folderId?: string | null; title?: string; content?: NoteContent }) => void;
};

export const UiContext = createContext<Ui | null>(null);

export function useUi(): Ui {
  const ui = useContext(UiContext);
  if (!ui) throw new Error("UiContext missing");
  return ui;
}
