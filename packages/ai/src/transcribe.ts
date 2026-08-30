import { OPENROUTER_BASE, DEFAULT_STT_MODEL } from "./constants.js";

export interface TranscribeOptions {
  apiKey: string;
  audioBase64: string;
  format: string;
  model?: string;
  language?: string;
}

export async function transcribeAudio(opts: TranscribeOptions): Promise<string> {
  const response = await fetch(`${OPENROUTER_BASE}/audio/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://notetaker.app",
      "X-Title": "My Notes",
    },
    body: JSON.stringify({
      model: opts.model ?? DEFAULT_STT_MODEL,
      input_audio: {
        data: opts.audioBase64,
        format: opts.format,
      },
      language: opts.language,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Transcription failed (${response.status}): ${body}`);
  }

  const data = (await response.json()) as { text?: string };
  if (!data.text?.trim()) {
    throw new Error("Transcription returned empty text");
  }
  return data.text.trim();
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function formatFromMime(mime: string): string {
  if (mime.includes("webm")) return "webm";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("mp4") || mime.includes("m4a")) return "m4a";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("flac")) return "flac";
  return "webm";
}
