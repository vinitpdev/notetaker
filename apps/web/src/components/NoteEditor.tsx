import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BlockNoteView } from "@blocknote/mantine";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  SuggestionMenuController,
  useBlockNoteEditor,
  useComponentsContext,
  useCreateBlockNote,
  type DefaultReactSuggestionItem,
} from "@blocknote/react";
import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import "@blocknote/mantine/style.css";
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  Download,
  FileText,
  FolderInput,
  Highlighter,
  MoreHorizontal,
  Pin,
  Printer,
  Quote,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { normalizeNoteContent } from "@notetaker/ai";
import type { Note, NoteContent } from "@notetaker/shared";
import { getStore, useData } from "@/data/store";
import { facts, isBlank } from "@/lib/blocks";
import { byRecent, noteTitle, SHELF } from "@/lib/para";
import { go, href, noteIdFromUrl, noteUrl } from "@/lib/router";
import { cn, downloadText, MOD, relativeDate, safeFileName } from "@/lib/utils";
import { archiveNote, deleteNote, restoreNote, SpaceIcon, useLibrary } from "./cards";
import { Button, IconButton, Menu } from "./ui";
import { useUi } from "./uiContext";

type Editor = BlockNoteEditor;

function toggleHighlight(editor: Editor) {
  const on = Boolean(editor.getActiveStyles().backgroundColor);
  if (on) editor.removeStyles({ backgroundColor: "yellow" });
  else editor.addStyles({ backgroundColor: "yellow" });
  editor.focus();
}

function HighlightButton() {
  const editor = useBlockNoteEditor() as unknown as Editor;
  const Components = useComponentsContext()!;
  return (
    <Components.FormattingToolbar.Button
      className="bn-button"
      label="Highlight"
      mainTooltip="Highlight"
      secondaryTooltip={`${MOD}Shift H`}
      icon={<Highlighter size={16} />}
      onClick={() => toggleHighlight(editor)}
    />
  );
}

function AutoTextarea({ value, onChange, className, ...props }: { value: string; onChange: (v: string) => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const fit = () => {
      el.style.height = "0";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      className={cn("bare block w-full resize-none overflow-hidden bg-transparent placeholder:text-faint", className)}
      onChange={(e) => onChange(e.target.value)}
      {...props}
    />
  );
}

/** Change only the blocks that differ, so the cursor stays put while someone is writing. */
function applyRemote(editor: Editor, content: NoteContent) {
  const before = editor.document;
  try {
    // Match blocks by id from both ends; only what lies between was added, removed or moved.
    const shortest = Math.min(before.length, content.length);
    let head = 0;
    while (head < shortest && before[head]!.id === content[head]!.id) head++;
    let tail = 0;
    while (tail < shortest - head && before.at(-1 - tail)!.id === content.at(-1 - tail)!.id) tail++;

    const removed = before.slice(head, before.length - tail);
    const added = content.slice(head, content.length - tail) as PartialBlock[];
    const kept = [
      ...before.slice(0, head).map((b, i) => [b, content[i]!] as const),
      ...before.slice(before.length - tail).map((b, i) => [b, content[content.length - tail + i]!] as const),
    ];
    for (const [old, next] of kept) {
      if (JSON.stringify(old) !== JSON.stringify(next)) editor.updateBlock(old, next as PartialBlock);
    }
    if (removed.length && (added.length || removed.length === before.length)) {
      editor.replaceBlocks(removed, added);
    } else if (removed.length) editor.removeBlocks(removed);
    else if (added.length && head) editor.insertBlocks(added, before[head - 1]!, "after");
    else if (added.length) editor.insertBlocks(added, before[0]!, "before");
  } catch {
    editor.replaceBlocks(editor.document, normalizeNoteContent(content) as PartialBlock[]);
  }
}

/** Mount with `key={note.id}`: each note gets its own editor and undo history. */
export default function NoteEditor({ note, dark, header }: { note: Note; dark: boolean; header?: React.ReactNode }) {
  const store = getStore();
  const ui = useUi();
  const library = useLibrary();
  const { notes } = useData();
  const [essence, setEssence] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const shown = useRef<NoteContent>(note.content);
  const applying = useRef(false);
  const latest = useRef(note);
  latest.current = note;
  const library_ = useRef(library);
  library_.current = library;

  const editor = useCreateBlockNote({
    initialContent: (note.content.length ? note.content : undefined) as PartialBlock[] | undefined,
    uploadFile: async (file) => {
      try {
        return await store.backend.upload(file, note.id);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Couldn’t add that image");
        throw error;
      }
    },
    placeholders: { default: "Write, or type / for blocks and @ to link a note" },
  });

  // Content that changed for any reason other than typing here: another device, a voice note.
  useEffect(() => {
    if (note.content === shown.current) return;
    shown.current = note.content;
    applying.current = true;
    try {
      applyRemote(editor as unknown as Editor, note.content);
    } finally {
      applying.current = false;
    }
  }, [note.content, editor]);

  // Opening "New note" and leaving again should not litter the inbox.
  useEffect(() => {
    return () => {
      setTimeout(() => {
        const now = store.get().notes.find((n) => n.id === note.id);
        if (now && isBlank(now) && !location.hash.includes(note.id) && !now.dailyDate) {
          store.updateNote(note.id, { isDeleted: true });
        }
      });
    };
  }, [note.id, store]);

  const onChange = () => {
    if (applying.current) return;
    const content = editor.document as unknown as NoteContent;
    shown.current = content;
    store.updateNote(note.id, { content });
  };

  const linkItems = useCallback(
    async (query: string): Promise<DefaultReactSuggestionItem[]> => {
      const q = query.trim().toLowerCase();
      const insert = (id: string, title: string) =>
        editor.insertInlineContent([{ type: "link", href: noteUrl(id), content: title }, " "]);
      const found = store
        .get()
        .notes.filter((n) => n.id !== note.id && noteTitle(n).toLowerCase().includes(q) && noteTitle(n))
        .sort(byRecent)
        .slice(0, 8)
        .map((n) => ({
          title: noteTitle(n),
          subtext: library_.current.folderOf(n)?.name ?? (n.dailyDate ? "Daily note" : "Inbox"),
          icon: <FileText size={16} />,
          onItemClick: () => insert(n.id, noteTitle(n)),
        }));
      if (!q || found.some((f) => f.title.toLowerCase() === q)) return found;
      return [
        ...found,
        {
          title: `New note “${query.trim()}”`,
          icon: <FileText size={16} />,
          onItemClick: () => {
            const id = store.createNote({ title: query.trim(), folderId: latest.current.folderId });
            insert(id, query.trim());
          },
        },
      ];
    },
    [editor, note.id, store],
  );

  const backlinks = useMemo(
    () => notes.filter((n) => n.id !== note.id && facts(n.content).links.includes(note.id)).sort(byRecent),
    [notes, note.id],
  );

  const folder = library.folderOf(note);
  const shelf = folder ? library.shelfOf(folder) : null;
  const archived = library.isArchived(note);
  const title = noteTitle(note);
  const { emphasis } = facts(note.content);

  /** Follow note links inside the app; the editor would open a new tab. */
  const followLink = (e: React.MouseEvent) => {
    const anchor = (e.target as HTMLElement).closest?.("a");
    const id = anchor && noteIdFromUrl(anchor.getAttribute("href") ?? "");
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "click") go({ page: "note", id });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="no-print flex h-14 shrink-0 items-center gap-1 pr-2 pl-3 md:pl-5">
        <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1 text-[13px] text-soft">
          {note.dailyDate && !folder ? (
            <a href={href({ page: "daily", day: note.dailyDate })} className="rounded-md px-1.5 py-1 hover:bg-hover">Daily notes</a>
          ) : folder ? (
            <>
              {shelf && (
                <a href={href({ page: "shelf", shelf })} className="hidden rounded-md px-1.5 py-1 hover:bg-hover sm:block">
                  {SHELF[shelf].label}
                </a>
              )}
              <ChevronRight className="hidden size-3.5 shrink-0 text-faint sm:block" />
              <a href={href({ page: "space", id: folder.id })} className="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-hover">
                <SpaceIcon folder={folder} shelf={shelf} className="size-4 text-[13px]" />
                <span className="truncate">{folder.name}</span>
              </a>
            </>
          ) : (
            <>
              <a href={href(archived ? { page: "shelf", shelf: "archive" } : { page: "inbox" })} className="rounded-md px-1.5 py-1 hover:bg-hover">
                {archived ? "Archive" : "Inbox"}
              </a>
              {!archived && (
                <Button variant="ghost" className="h-7 px-2" onClick={() => ui.move(note.id)}>
                  <FolderInput className="size-4" /> File it
                </Button>
              )}
            </>
          )}
        </nav>
        <IconButton
          label={essence ? "Show everything" : "Show only bold and highlights"}
          active={essence}
          onClick={() => {
            if (!essence && !emphasis) {
              toast("Nothing to distill yet. Bold or highlight the parts that matter first.");
              return;
            }
            setEssence(!essence);
          }}
        >
          <Highlighter />
        </IconButton>
        <IconButton label={note.pinned ? "Unpin" : "Pin to Home"} active={Boolean(note.pinned)} onClick={() => store.updateNote(note.id, { pinned: !note.pinned })}>
          <Pin />
        </IconButton>
        <Menu
          label="More"
          icon={<MoreHorizontal />}
          items={[
            { label: "Move to…", icon: <FolderInput />, onSelect: () => ui.move(note.id) },
            {
              label: "Download Markdown",
              icon: <Download />,
              onSelect: () =>
                void editor.blocksToMarkdownLossy(editor.document).then((md) =>
                  downloadText(
                    `${safeFileName(title)}.md`,
                    `# ${title || "Untitled"}\n\n${note.summary?.trim() ? `> ${note.summary.trim().replace(/\n/g, "\n> ")}\n\n` : ""}${md}`,
                    "text/markdown",
                  ),
                ),
            },
            { label: "Print or save as PDF", icon: <Printer />, onSelect: () => setTimeout(() => window.print(), 50) },
            archived
              ? { label: "Restore", icon: <ArchiveRestore />, onSelect: () => restoreNote(note, library) }
              : { label: "Archive", icon: <Archive />, onSelect: () => archiveNote(note) },
            {
              label: "Delete",
              icon: <Trash2 />,
              danger: true,
              onSelect: () => {
                deleteNote(note);
                go(folder ? { page: "space", id: folder.id } : { page: "home" });
              },
            },
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-0 pb-24 md:px-6 md:pb-10">
        <article className="mx-auto min-h-full w-full max-w-[820px] bg-sheet px-6 pt-8 pb-24 md:min-h-[calc(100%-8px)] md:rounded-2xl md:px-[72px] md:pt-14 md:shadow-sheet">
          {header}
          <AutoTextarea
            value={title}
            aria-label="Title"
            placeholder="Untitled"
            autoFocus={!title && !note.dailyDate}
            onChange={(v) => store.updateNote(note.id, { title: v.replace(/\n/g, " ") })}
            onKeyDown={(e) => {
              if (e.key === "Enter" || (e.key === "ArrowDown" && e.currentTarget.selectionEnd === e.currentTarget.value.length)) {
                e.preventDefault();
                const first = editor.document[0];
                if (first) editor.setTextCursorPosition(first, "start");
                editor.focus();
              }
            }}
            className="text-[30px] leading-[1.2] font-semibold tracking-[-0.03em] md:text-[36px]"
          />
          {note.summary?.trim() || summaryOpen ? (
            <div className="mt-5 rounded-xl p-4" style={{ background: "color-mix(in srgb, var(--mark) 38%, var(--sheet))" }}>
              <label htmlFor="note-summary" className="text-[12px] font-semibold text-soft">
                In your own words
              </label>
              <AutoTextarea
                id="note-summary"
                autoFocus={summaryOpen && !note.summary}
                value={note.summary ?? ""}
                placeholder="What’s the point of this note, in a sentence or two?"
                onChange={(summary) => store.updateNote(note.id, { summary })}
                onBlur={() => setSummaryOpen(false)}
                className="mt-1 text-[15px] leading-relaxed"
              />
            </div>
          ) : (
            !note.dailyDate && (
              <button
                type="button"
                className="no-print mt-3 -ml-2 inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-faint hover:bg-hover hover:text-ink"
                onClick={() => setSummaryOpen(true)}
              >
                <Quote className="size-3.5" /> Add a summary
              </button>
            )
          )}
          <div
            className={cn("editor-shell mt-5", essence && "essence")}
            onMouseDownCapture={followLink}
            onMouseUpCapture={followLink}
            onClickCapture={followLink}
            onKeyDownCapture={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "h") {
                e.preventDefault();
                e.stopPropagation();
                toggleHighlight(editor as unknown as Editor);
              }
            }}
          >
            <BlockNoteView editor={editor} theme={dark ? "dark" : "light"} onChange={onChange} formattingToolbar={false}>
              <FormattingToolbarController
                formattingToolbar={() => (
                  <FormattingToolbar>
                    {getFormattingToolbarItems().flatMap((item) =>
                      item.key === "boldStyleButton" ? [<HighlightButton key="highlight" />, item] : [item],
                    )}
                  </FormattingToolbar>
                )}
              />
              <SuggestionMenuController triggerCharacter="@" getItems={linkItems} />
            </BlockNoteView>
          </div>
          {backlinks.length > 0 && (
            <section className="no-print mt-12 border-t border-line pt-5">
              <h2 className="mb-2 text-[13px] font-semibold text-soft">Linked from</h2>
              {backlinks.map((n) => (
                <a key={n.id} href={href({ page: "note", id: n.id })} className="-mx-2 flex items-baseline justify-between gap-3 rounded-lg px-2 py-2 hover:bg-hover">
                  <span className="truncate font-medium">{noteTitle(n) || "Untitled"}</span>
                  <span className="shrink-0 text-[12px] text-faint">{relativeDate(n.updatedAt)}</span>
                </a>
              ))}
            </section>
          )}
        </article>
      </div>
    </div>
  );
}
