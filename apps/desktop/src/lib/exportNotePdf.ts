import type { Note } from "@notetaker/shared";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function safePdfFileName(title: string): string {
  const base = (title.trim() || "Untitled")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${base || "Untitled"}.pdf`;
}

function formatExportDate(value: Note["updatedAt"] | Date): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return new Date().toLocaleString();
  }
}

/** Wrap note body HTML in a print-friendly document for Electron printToPDF. */
export function buildNotePdfHtml(opts: {
  title: string;
  bodyHtml: string;
  updatedAt?: Note["updatedAt"] | Date;
}): string {
  const title = escapeHtml(opts.title.trim() || "Untitled");
  const when = formatExportDate(opts.updatedAt ?? new Date());
  const body = opts.bodyHtml?.trim() || "<p><em>This note is empty.</em></p>";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 16mm 18mm 16mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #1c1917;
    }
    body {
      font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
      font-size: 11.25pt;
      line-height: 1.65;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 100%;
    }
    .brand {
      font-size: 9pt;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #a8a29e;
      font-weight: 600;
      margin: 0 0 14px;
    }
    .accent {
      width: 52px;
      height: 3px;
      border-radius: 999px;
      background: #e8a87c;
      margin: 0 0 22px;
    }
    h1.title {
      font-family: Georgia, "Times New Roman", Times, serif;
      font-size: 26pt;
      font-weight: 600;
      line-height: 1.18;
      letter-spacing: -0.02em;
      margin: 0 0 10px;
      color: #1c1917;
    }
    .meta {
      font-size: 9pt;
      color: #78716c;
      margin: 0 0 28px;
    }
    .content {
      color: #292524;
    }
    .content > *:first-child { margin-top: 0; }
    .content p {
      margin: 0 0 0.9em;
    }
    .content h1,
    .content h2,
    .content h3,
    .content h4 {
      font-family: Georgia, "Times New Roman", Times, serif;
      font-weight: 600;
      letter-spacing: -0.015em;
      color: #1c1917;
      line-height: 1.25;
      margin: 1.35em 0 0.45em;
    }
    .content h1 { font-size: 18pt; }
    .content h2 { font-size: 15pt; }
    .content h3 { font-size: 13pt; }
    .content h4 { font-size: 12pt; }
    .content ul,
    .content ol {
      margin: 0 0 1em;
      padding-left: 1.35em;
    }
    .content li {
      margin: 0.2em 0;
    }
    .content li p {
      margin: 0;
    }
    .content blockquote {
      margin: 0 0 1em;
      padding: 0.35em 0 0.35em 0.95em;
      border-left: 3px solid #e8a87c;
      color: #57534e;
    }
    .content code {
      font-family: Consolas, "Courier New", monospace;
      font-size: 0.92em;
      background: #f5f5f4;
      padding: 0.1em 0.35em;
      border-radius: 4px;
    }
    .content pre {
      background: #f5f5f4;
      border-radius: 8px;
      padding: 12px 14px;
      overflow: auto;
      margin: 0 0 1em;
      font-size: 9.5pt;
      line-height: 1.5;
    }
    .content pre code {
      background: transparent;
      padding: 0;
    }
    .content a {
      color: #b45309;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .content img {
      max-width: 100%;
      height: auto;
      border-radius: 8px;
      margin: 0.4em 0 1em;
    }
    .content table {
      width: 100%;
      border-collapse: collapse;
      margin: 0 0 1em;
      font-size: 10.5pt;
    }
    .content th,
    .content td {
      border: 1px solid #e7e5e4;
      padding: 6px 8px;
      text-align: left;
    }
    .content th {
      background: #fafaf9;
      font-weight: 600;
    }
    .content hr {
      border: 0;
      border-top: 1px solid #e7e5e4;
      margin: 1.4em 0;
    }
    .content strong { font-weight: 650; }
    .content em { font-style: italic; }
    .footer {
      margin-top: 36px;
      padding-top: 14px;
      border-top: 1px solid #e7e5e4;
      font-size: 8.5pt;
      color: #a8a29e;
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
  </style>
</head>
<body>
  <article class="sheet">
    <div class="brand">My Notes</div>
    <div class="accent"></div>
    <h1 class="title">${title}</h1>
    <p class="meta">Exported ${escapeHtml(when)}</p>
    <div class="content">${body}</div>
    <div class="footer">
      <span>Shared from My Notes</span>
      <span>${title}</span>
    </div>
  </article>
</body>
</html>`;
}
