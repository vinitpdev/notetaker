import { StructuredNoteSchema, type StructuredNote, type NoteContent } from "@notetaker/shared";
import { OPENROUTER_BASE, DEFAULT_LLM_MODEL } from "./constants.js";
import { transcribeAudio } from "./transcribe.js";
import { normalizeStructuredNote } from "./normalizeBlocks.js";

const SYSTEM_PROMPT = `You convert raw speech transcripts into clean, beautifully organized notes.

Return ONLY a JSON object with this exact shape (no markdown fences):
{
  "title": "short descriptive title",
  "blocks": [ /* BlockNote blocks */ ]
}

Allowed block types and shapes:
1) heading
{
  "type": "heading",
  "props": { "level": 2 },
  "content": [{ "type": "text", "text": "Section title", "styles": {} }]
}
2) paragraph
{
  "type": "paragraph",
  "content": [{ "type": "text", "text": "…", "styles": {} }]
}
3) bulletListItem
{
  "type": "bulletListItem",
  "content": [{ "type": "text", "text": "…", "styles": {} }]
}
4) numberedListItem
{
  "type": "numberedListItem",
  "content": [{ "type": "text", "text": "…", "styles": {} }]
}
5) checkListItem  (for action items / todos)
{
  "type": "checkListItem",
  "props": { "checked": false },
  "content": [{ "type": "text", "text": "…", "styles": {} }]
}

Organization rules (important):
- Start with a short overview paragraph when the transcript has multiple topics.
- Split into clear sections with heading level 2 (use level 3 only for subsections).
- Prefer bullet lists for points, facts, options, and takeaways.
- Prefer checkListItem for tasks, follow-ups, reminders, and "need to / should / must" items.
- Use numbered lists for steps / sequences / ordered plans.
- One idea per list item. Keep sentences concise.
- Remove filler (um, uh, like, you know, sort of) but keep meaning and specifics (names, dates, numbers).
- Never invent facts that are not in the transcript.
- Do not put the title into the blocks array.
- Every text node MUST include "type":"text" and "styles":{}.
- Do not nest children unless truly needed; keep the structure flat and readable.
- If the transcript is short, still produce a good title + 1–3 clean paragraphs/bullets (not one giant blob).`;

function fallbackBlocks(transcript: string): NoteContent {
  const sentences = transcript
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    return [
      {
        type: "paragraph",
        content: [{ type: "text", text: transcript.trim(), styles: {} }],
      },
    ];
  }

  const [first, ...rest] = sentences;
  const blocks: NoteContent = [
    {
      type: "paragraph",
      content: [{ type: "text", text: first!, styles: {} }],
    },
  ];

  if (rest.length) {
    blocks.push({
      type: "heading",
      props: { level: 2 },
      content: [{ type: "text", text: "Details", styles: {} }],
    });
    for (const s of rest) {
      blocks.push({
        type: "bulletListItem",
        content: [{ type: "text", text: s, styles: {} }],
      });
    }
  }

  return blocks;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  // Some models wrap JSON with prose — pull the first object
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1));
  }
  return JSON.parse(candidate);
}

export interface StructureOptions {
  apiKey: string;
  transcript: string;
  model?: string;
}

export async function structureNoteFromTranscript(
  opts: StructureOptions,
): Promise<StructuredNote> {
  const attempt = async (): Promise<StructuredNote> => {
    const response = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://notetaker.app",
        "X-Title": "My Notes",
      },
      body: JSON.stringify({
        model: opts.model ?? DEFAULT_LLM_MODEL,
        temperature: 0.15,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `Organize this transcript into a clean note:\n\n---\n${opts.transcript}\n---`,
          },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Structuring failed (${response.status}): ${body}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty LLM response");

    const parsed = extractJson(content);
    const validated = StructuredNoteSchema.parse(parsed);
    return normalizeStructuredNote(validated);
  };

  try {
    return await attempt();
  } catch (firstError) {
    console.warn("Voice structure attempt 1 failed:", firstError);
    try {
      return await attempt();
    } catch (secondError) {
      console.warn("Voice structure attempt 2 failed:", secondError);
      const firstLine = opts.transcript.split(/[.!?\n]/)[0]?.trim() ?? "Voice note";
      return normalizeStructuredNote({
        title: firstLine.slice(0, 80) || "Voice note",
        blocks: fallbackBlocks(opts.transcript),
      });
    }
  }
}

export async function voiceToStructuredNote(opts: {
  apiKey: string;
  audioBase64: string;
  format: string;
  sttModel?: string;
  llmModel?: string;
  language?: string;
  transcript?: string;
}): Promise<{ transcript: string; note: StructuredNote }> {
  const transcript =
    opts.transcript ??
    (await transcribeAudio({
      apiKey: opts.apiKey,
      audioBase64: opts.audioBase64,
      format: opts.format,
      model: opts.sttModel,
      language: opts.language,
    }));

  const note = await structureNoteFromTranscript({
    apiKey: opts.apiKey,
    transcript,
    model: opts.llmModel,
  });

  return { transcript, note };
}
