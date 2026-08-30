const ALLOWED = new Set([
  "P",
  "BR",
  "DIV",
  "SPAN",
  "UL",
  "OL",
  "LI",
  "STRONG",
  "B",
  "EM",
  "I",
  "U",
  "S",
  "H1",
  "H2",
  "H3",
  "H4",
  "A",
  "BLOCKQUOTE",
  "CODE",
  "PRE",
  "IMG",
]);

function unwrapUnknown(node: Node): void {
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  for (const child of [...el.childNodes]) unwrapUnknown(child);
  if (!ALLOWED.has(el.tagName)) {
    const parent = el.parentNode;
    if (!parent) return;
    while (el.firstChild) parent.insertBefore(el.firstChild, el);
    parent.removeChild(el);
  } else {
    for (const attr of [...el.attributes]) {
      if (el.tagName === "A" && attr.name === "href") continue;
      if (el.tagName === "IMG" && attr.name === "src") continue;
      el.removeAttribute(attr.name);
    }
  }
}

export function htmlToPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks = doc.body.querySelectorAll("p, div, li, h1, h2, h3, h4, br");
  if (blocks.length === 0) return (doc.body.textContent ?? "").replace(/\s+\n/g, "\n").trim();

  const lines: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (text) lines.push(text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.tagName === "BR") {
      lines.push("\n");
      return;
    }
    if (["P", "DIV", "H1", "H2", "H3", "H4", "LI"].includes(el.tagName)) {
      if (lines.length && lines[lines.length - 1] !== "\n") lines.push("\n");
      for (const child of el.childNodes) walk(child);
      lines.push("\n");
      return;
    }
    for (const child of el.childNodes) walk(child);
  };
  walk(doc.body);
  return lines
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function sanitizeCopiedHtml(html: string): string {
  const trimmed = html
    .replace(/<!--StartFragment-->/gi, "")
    .replace(/<!--EndFragment-->/gi, "");
  const doc = new DOMParser().parseFromString(trimmed, "text/html");
  unwrapUnknown(doc.body);
  return (doc.body.innerHTML || "").trim();
}

/** HTML for the current DOM selection (BlockNote / contenteditable). */
export function selectionHtml(): string {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return "";
  const holder = document.createElement("div");
  for (let i = 0; i < sel.rangeCount; i++) {
    holder.appendChild(sel.getRangeAt(i).cloneContents());
  }
  return holder.innerHTML;
}

/** Prefer readable plain text; keep light HTML for apps that honor formatting. */
export function prepareClipboardPayload(html: string, fallbackText: string): {
  text: string;
  html: string;
} {
  const cleanHtml = sanitizeCopiedHtml(html);
  const fromHtml = htmlToPlainText(cleanHtml || html);
  const text = (fromHtml || fallbackText)
    .replace(/<\/?[^>]+>/g, "")
    .replace(/\u00a0/g, " ")
    .trim();
  return { text, html: cleanHtml };
}
