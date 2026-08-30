import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent } from "react";
import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import type { PartialBlock } from "@blocknote/core";
import "@blocknote/mantine/style.css";
import { noteFullText, type Note, type NoteContent } from "@notetaker/shared";
import { normalizeNoteContent, structuredNoteToMarkdown } from "@notetaker/ai";
import { uploadNoteImage } from "@notetaker/firebase";
import { toast } from "sonner";
import { Button } from "./ui/Button";
import { FileDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { craftDarkTheme } from "@/lib/editorTheme";
import { prepareClipboardPayload, selectionHtml } from "@/lib/clipboard";
import { buildNotePdfHtml, safePdfFileName } from "@/lib/exportNotePdf";
import { cn } from "@/lib/utils";

interface Props {
  note: Note | null;
  resolvedTheme: "light" | "dark";
  focusMode: boolean;
  onToggleFocus: () => void;
  onChange: (patch: { title?: string; content?: NoteContent }) => void;
  canUploadImages: boolean;
  userId: string | null;
  saving: boolean;
  contentRevision?: number;
}

export function NoteEditor({
  note,
  focusMode,
  onToggleFocus,
  onChange,
  canUploadImages,
  userId,
  saving,
  contentRevision = 0,
}: Props) {
  const noteIdRef = useRef<string | null>(null);
  const revisionRef = useRef(0);
  const skipNextChange = useRef(false);
  const dirtyRef = useRef(false);
  const loadedTextRef = useRef("");
  const userEditedRef = useRef(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const uploadFile = useCallback(
    async (file: File) => {
      if (!canUploadImages || !userId || !note) {
        return URL.createObjectURL(file);
      }
      return uploadNoteImage(userId, note.id, file, {
        fileName: file.name,
        contentType: file.type,
      });
    },
    [canUploadImages, userId, note],
  );

  const editor = useCreateBlockNote({
    uploadFile,
  });

  const loadBlocks = useCallback(
    async (content: NoteContent) => {
      const normalized = normalizeNoteContent(content) as PartialBlock[];
      try {
        editor.replaceBlocks(editor.document, normalized);
        return;
      } catch {
        // Fall back to markdown parse for messy LLM output
      }
      try {
        const md = structuredNoteToMarkdown({
          title: "tmp",
          blocks: normalized as NoteContent,
        });
        const fromMd = await editor.tryParseMarkdownToBlocks(md);
        editor.replaceBlocks(editor.document, fromMd);
      } catch {
        // leave current document if both fail
      }
    },
    [editor],
  );

  useEffect(() => {
    if (!note) return;
    const incomingText = noteFullText(note.content ?? []).trim();
    const noteChanged = noteIdRef.current !== note.id;
    const revisionChanged = revisionRef.current !== contentRevision;
    const remoteChanged = incomingText !== loadedTextRef.current;
    const shouldLoad =
      noteChanged || revisionChanged || (!dirtyRef.current && remoteChanged);
    if (!shouldLoad) return;

    if (noteChanged) {
      dirtyRef.current = false;
      userEditedRef.current = false;
    }

    noteIdRef.current = note.id;
    revisionRef.current = contentRevision;
    loadedTextRef.current = incomingText;
    skipNextChange.current = true;
    void loadBlocks(note.content?.length ? note.content : []);
  }, [note, contentRevision, loadBlocks]);

  useEffect(() => {
    const root = document.querySelector(
      '.note-editor-shell [contenteditable="true"]',
    );
    if (root instanceof HTMLElement) {
      root.setAttribute("spellcheck", "true");
      root.spellcheck = true;
    }
  }, [note?.id]);

  const handleEditorChange = useCallback(() => {
    if (!note) return;
    if (skipNextChange.current) {
      skipNextChange.current = false;
      return;
    }
    const content = editor.document as unknown as NoteContent;
    const docLen = noteFullText(content).trim().length;
    const propLen = noteFullText(note.content ?? []).trim().length;
    // Empty editor that never received the note body must not overwrite it.
    if (docLen === 0 && propLen > 0 && !userEditedRef.current) {
      return;
    }
    userEditedRef.current = true;
    dirtyRef.current = true;
    loadedTextRef.current = noteFullText(content).trim();
    onChange({ content });
  }, [editor, note, onChange]);

  const handleClipboard = useCallback((e: ClipboardEvent<HTMLDivElement>) => {
    const html = selectionHtml() || e.clipboardData.getData("text/html");
    const text =
      window.getSelection()?.toString() || e.clipboardData.getData("text/plain");
    if (!html && !text) return;
    const payload = prepareClipboardPayload(html, text);
    e.clipboardData.setData("text/plain", payload.text || text);
    if (payload.html) {
      e.clipboardData.setData("text/html", payload.html);
    }
  }, []);

  const handleExportPdf = useCallback(async () => {
    if (!note || exportingPdf) return;
    if (!window.notetaker?.exportNotePdf) {
      toast.error("PDF export is only available in the desktop app.");
      return;
    }
    setExportingPdf(true);
    try {
      const bodyHtml = await editor.blocksToHTMLLossy(editor.document);
      const html = buildNotePdfHtml({
        title: note.title || "Untitled",
        bodyHtml,
        updatedAt: note.updatedAt,
      });
      const result = await window.notetaker.exportNotePdf({
        html,
        defaultFileName: safePdfFileName(note.title || "Untitled"),
      });
      if (result.ok) {
        toast.success("PDF saved");
        return;
      }
      if (result.canceled) return;
      toast.error(result.error || "Could not save PDF.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not export this note.",
      );
    } finally {
      setExportingPdf(false);
    }
  }, [editor, exportingPdf, note]);

  const empty = !note;

  const placeholder = useMemo(
    () => (
      <div className="flex h-full flex-col items-center justify-center px-8 text-center">
        <h2 className="font-display text-[2.15rem] font-semibold tracking-[-0.02em] text-ink-bright">
          Start writing or press the mic…
        </h2>
        <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-ink-muted">
          Create a note, nest it in a folder, or speak and My Notes will organize your
          thoughts.
        </p>
      </div>
    ),
    [],
  );

  if (empty) {
    return (
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="titlebar-drag h-11 shrink-0" />
        {placeholder}
      </main>
    );
  }

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div className="titlebar-drag flex h-11 shrink-0 items-center justify-between px-4 pr-36">
        <div className="titlebar-no-drag flex items-center gap-2">
          <Button variant="ghost" className="h-8 w-8 p-0" onClick={onToggleFocus}>
            {focusMode ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>
          <span className="text-[11px] tracking-wide text-ink-muted">
            {saving ? "Saving…" : "Saved"}
          </span>
          <Button
            variant="secondary"
            className="h-8 gap-1.5 px-2.5 text-[12px]"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf}
            title="Download note as PDF"
          >
            <FileDown className="h-4 w-4" />
            {exportingPdf ? "Exporting…" : "Export PDF"}
          </Button>
        </div>
      </div>

      <div className="note-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="note-canvas mx-auto w-full max-w-[580px] px-8 pb-32 pt-8 sm:px-10">
          <div className="mb-4 flex items-start gap-3">
            <input
              className={cn(
                "note-title-input min-w-0 flex-1 border-0 bg-transparent p-0 outline-none",
                "text-[2.35rem] font-semibold leading-[1.15] tracking-[-0.02em] text-ink-bright",
                "placeholder:text-[#4a4652]",
              )}
              value={note.title}
              onChange={(e) => onChange({ title: e.target.value })}
              placeholder="Untitled"
              spellCheck
            />
            <Button
              variant="ghost"
              className="mt-2 h-8 shrink-0 gap-1.5 px-2 text-[12px] text-[#c9c4ce]"
              onClick={() => void handleExportPdf()}
              disabled={exportingPdf}
              title="Download note as PDF"
            >
              <FileDown className="h-4 w-4" />
              PDF
            </Button>
          </div>
          <div
            className="note-editor-shell"
            spellCheck
            onCopyCapture={handleClipboard}
          >
            <BlockNoteView
              editor={editor}
              theme={craftDarkTheme}
              onChange={handleEditorChange}
              slashMenu
              formattingToolbar
              sideMenu
            />
          </div>
        </div>
      </div>
    </main>
  );
}
