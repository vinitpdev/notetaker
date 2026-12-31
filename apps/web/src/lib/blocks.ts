import { newId, type Note, type NoteBlock, type NoteContent } from "@notetaker/shared";
import { noteIdFromUrl } from "./router";

export type Inline = {
  type?: string;
  text?: string;
  href?: string;
  styles?: Record<string, unknown>;
  content?: Inline[];
};

export const inlines = (block: NoteBlock): Inline[] =>
  Array.isArray(block.content) ? (block.content as Inline[]) : [];

export const inlineText = (items: Inline[]): string =>
  items.map((i) => i.text ?? inlineText(i.content ?? [])).join("");

export const blockText = (block: NoteBlock) => inlineText(inlines(block));

function walk(blocks: NoteContent, fn: (block: NoteBlock) => void) {
  for (const b of blocks) {
    fn(b);
    if (b.children?.length) walk(b.children, fn);
  }
}

export type NoteFacts = {
  tasks: { id: string; text: string; done: boolean }[];
  links: string[];
  text: string;
  /** 0 raw, 1 has bold, 2 has highlights. A summary (3) is judged from the note itself. */
  emphasis: 0 | 1 | 2;
};

const cache = new WeakMap<NoteContent, NoteFacts>();

/** Everything the lists need from a note body, computed once per version of it. */
export function facts(content: NoteContent): NoteFacts {
  const hit = cache.get(content);
  if (hit) return hit;
  const out: NoteFacts = { tasks: [], links: [], text: "", emphasis: 0 };
  const lines: string[] = [];
  walk(content, (block) => {
    const text = blockText(block);
    if (text) lines.push(text);
    if (block.type === "checkListItem" && block.id && text.trim()) {
      out.tasks.push({ id: block.id, text, done: Boolean(block.props?.checked) });
    }
    for (const inline of inlines(block)) {
      const id = inline.type === "link" && inline.href ? noteIdFromUrl(inline.href) : null;
      if (id) out.links.push(id);
      for (const t of inline.content ?? [inline]) {
        if (t.styles?.backgroundColor && t.styles.backgroundColor !== "default") out.emphasis = 2;
        else if (t.styles?.bold && out.emphasis < 1) out.emphasis = 1;
      }
    }
  });
  out.text = lines.join("\n");
  cache.set(content, out);
  return out;
}

export const distillLevel = (note: Note): 0 | 1 | 2 | 3 =>
  note.summary?.trim() ? 3 : facts(note.content).emphasis;

export function setTaskDone(content: NoteContent, blockId: string, done: boolean): NoteContent {
  return content.map((b) =>
    b.id === blockId
      ? { ...b, props: { ...b.props, checked: done } }
      : b.children?.length
        ? { ...b, children: setTaskDone(b.children, blockId, done) }
        : b,
  );
}

export function paragraphs(text: string): NoteContent {
  return text.split(/\n+/).map((line) => ({
    id: newId(),
    type: "paragraph",
    props: { textColor: "default", backgroundColor: "default", textAlignment: "left" },
    content: line.trim() ? [{ type: "text", text: line.trim(), styles: {} }] : [],
    children: [],
  }));
}

/** First line becomes the title when it reads like one; the rest is the body. */
export function captureToNote(raw: string): { title: string; content: NoteContent } {
  const text = raw.trim();
  const [first = "", ...rest] = text.split("\n");
  if (first.length <= 80) return { title: first.trim(), content: paragraphs(rest.join("\n").trim()) };
  return { title: "", content: paragraphs(text) };
}

export const isBlank = (note: Note) =>
  !note.title.trim() &&
  !note.summary?.trim() &&
  !facts(note.content).text.trim() &&
  note.content.every((b) => b.type === "paragraph");
