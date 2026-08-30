import { useEffect, useRef, useState } from "react";
import {
  blobToBase64,
  formatFromMime,
  structureNoteFromTranscript,
  structuredNoteToMarkdown,
  transcribeAudio,
  DEFAULT_LLM_MODEL,
  DEFAULT_STT_MODEL,
} from "@notetaker/ai";
import type { StructuredNote } from "@notetaker/shared";
import { Button } from "./ui/Button";
import { Mic, Square, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
  apiKey: string | null;
  sttModel?: string;
  llmModel?: string;
  onCreateNote: (note: StructuredNote) => Promise<void>;
  onAppendNote: (note: StructuredNote) => Promise<void>;
  hasCurrentNote: boolean;
}

type Phase = "idle" | "recording" | "transcribing" | "structuring" | "preview";

const LIVE_TRANSCRIPT_EVERY_MS = 45_000;
/** Rotate MediaRecorder segments so long sessions never hit browser/STT limits. */
const SEGMENT_ROTATE_EVERY_MS = 120_000;
const TIMESLICE_MS = 1000;

function pickMimeType(): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "audio/webm";
}

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function VoiceRecorder({
  open,
  onClose,
  apiKey,
  sttModel,
  llmModel,
  onCreateNote,
  onAppendNote,
  hasCurrentNote,
}: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [preview, setPreview] = useState<StructuredNote | null>(null);
  const [levels, setLevels] = useState<number[]>(Array.from({ length: 16 }, () => 0.15));
  const [elapsed, setElapsed] = useState(0);

  const mediaRecorder = useRef<MediaRecorder | null>(null);
  /** Completed MediaRecorder segments (each is a valid audio file). */
  const sessionSegments = useRef<Blob[]>([]);
  /** Chunks for the current MediaRecorder segment. */
  const currentSegmentChunks = useRef<Blob[]>([]);
  /** Chunks since last live-transcript slice. */
  const liveChunkBuffer = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const liveTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const rotateTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const transcriptAcc = useRef("");
  const mimeRef = useRef("audio/webm");
  const phaseRef = useRef<Phase>("idle");
  const userStoppingRef = useRef(false);
  const restartingRef = useRef(false);
  const intentionalRotateRef = useRef(false);
  const recordingGeneration = useRef(0);

  const setPhaseSafe = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const stopVisual = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    analyserRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  };

  const clearTimers = () => {
    if (liveTimer.current) clearInterval(liveTimer.current);
    liveTimer.current = null;
    if (rotateTimer.current) clearInterval(rotateTimer.current);
    rotateTimer.current = null;
    if (elapsedTimer.current) clearInterval(elapsedTimer.current);
    elapsedTimer.current = null;
  };

  const hardCleanup = () => {
    clearTimers();
    stopVisual();
    userStoppingRef.current = true;
    const recorder = mediaRecorder.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.onstop = null;
        recorder.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorder.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    sessionSegments.current = [];
    currentSegmentChunks.current = [];
    liveChunkBuffer.current = [];
  };

  const finalizeCurrentSegment = () => {
    if (!currentSegmentChunks.current.length) return;
    const blob = new Blob(currentSegmentChunks.current, { type: mimeRef.current });
    currentSegmentChunks.current = [];
    if (blob.size > 0) sessionSegments.current.push(blob);
  };

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    if (!open) {
      hardCleanup();
      setPhaseSafe("idle");
      setTranscript("");
      setPreview(null);
      setElapsed(0);
      transcriptAcc.current = "";
      userStoppingRef.current = false;
    }
    return () => {
      // Only tear down when panel closes / unmounts — not on unrelated re-renders
      if (!open) hardCleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const startMeter = (stream: MediaStream) => {
    stopVisual();
    const ctx = new AudioContext();
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    source.connect(analyser);
    analyserRef.current = analyser;
    const data = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (phaseRef.current !== "recording") return;
      analyser.getByteFrequencyData(data);
      const next = Array.from({ length: 16 }, (_, i) => {
        const v = data[i] ?? 0;
        return Math.max(0.12, v / 255);
      });
      setLevels(next);
      rafRef.current = requestAnimationFrame(tick);
    };
    void ctx.resume();
    tick();
  };

  const transcribeBlob = async (blob: Blob) => {
    if (!apiKey) throw new Error("Add your OpenRouter API key in Settings");
    const base64 = await blobToBase64(blob);
    const format = formatFromMime(blob.type || mimeRef.current);
    return transcribeAudio({
      apiKey,
      audioBase64: base64,
      format,
      model: sttModel ?? DEFAULT_STT_MODEL,
    });
  };

  /** Live preview only — does not touch the session buffer used for final transcription. */
  const runLiveTranscript = async () => {
    if (!apiKey || phaseRef.current !== "recording") return;
    if (!liveChunkBuffer.current.length) return;

    const slice = liveChunkBuffer.current.slice();
    liveChunkBuffer.current = [];
    const blob = new Blob(slice, { type: mimeRef.current });
    if (blob.size < 2000) {
      // too small / likely incomplete — put back and wait
      liveChunkBuffer.current = slice.concat(liveChunkBuffer.current);
      return;
    }

    try {
      const text = await transcribeBlob(blob);
      if (phaseRef.current !== "recording") return;
      transcriptAcc.current = `${transcriptAcc.current} ${text}`.trim();
      setTranscript(transcriptAcc.current);
    } catch (e) {
      // Keep recording even if a live STT chunk fails (timeouts, etc.)
      console.warn("Live transcript chunk failed:", e);
      // Restore chunks so final pass can still use them via sessionChunks
    }
  };

  const attachRecorder = (stream: MediaStream, generation: number) => {
    const mime = mimeRef.current;
    const recorder = new MediaRecorder(stream, { mimeType: mime });

    recorder.ondataavailable = (e) => {
      if (e.data.size <= 0) return;
      if (recordingGeneration.current !== generation) return;
      currentSegmentChunks.current.push(e.data);
      liveChunkBuffer.current.push(e.data);
    };

    recorder.onerror = (event) => {
      console.error("MediaRecorder error:", event);
      toast.error("Recorder hiccup — keeping the session alive…");
    };

    recorder.onstop = () => {
      if (recordingGeneration.current !== generation) return;
      finalizeCurrentSegment();
      // Intentional rotate handles restart itself
      if (intentionalRotateRef.current || userStoppingRef.current) return;
      // Unexpected stop while user still wants to record → start a new segment
      if (
        phaseRef.current === "recording" &&
        streamRef.current &&
        streamRef.current.active
      ) {
        void restartRecorderSegment(generation);
      }
    };

    try {
      recorder.start(TIMESLICE_MS);
    } catch (e) {
      console.error("Failed to start MediaRecorder:", e);
      toast.error("Could not start recorder");
      return null;
    }

    mediaRecorder.current = recorder;
    return recorder;
  };

  const restartRecorderSegment = async (generation: number) => {
    if (restartingRef.current) return;
    if (phaseRef.current !== "recording" || userStoppingRef.current) return;
    if (recordingGeneration.current !== generation) return;
    const stream = streamRef.current;
    if (!stream || !stream.active) {
      toast.error("Microphone stream ended. Your audio so far is kept — press Stop & organize.");
      return;
    }

    restartingRef.current = true;
    intentionalRotateRef.current = true;
    try {
      const existing = mediaRecorder.current;
      if (existing && existing.state !== "inactive") {
        await new Promise<void>((resolve) => {
          existing.addEventListener("stop", () => resolve(), { once: true });
          try {
            if (existing.state === "recording") existing.requestData();
            existing.stop();
          } catch {
            finalizeCurrentSegment();
            resolve();
          }
          setTimeout(resolve, 1500);
        });
      }

      await new Promise((r) => setTimeout(r, 50));
      if (
        phaseRef.current !== "recording" ||
        userStoppingRef.current ||
        recordingGeneration.current !== generation
      ) {
        return;
      }
      attachRecorder(stream, generation);
    } finally {
      intentionalRotateRef.current = false;
      restartingRef.current = false;
    }
  };

  const startRecording = async () => {
    if (!apiKey) {
      toast.error("Add your OpenRouter API key in Settings first");
      return;
    }
    try {
      hardCleanup();
      userStoppingRef.current = false;
      recordingGeneration.current += 1;
      const generation = recordingGeneration.current;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      });

      // If a track ends unexpectedly, try to keep UI honest
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (phaseRef.current === "recording" && !userStoppingRef.current) {
            toast.error("Microphone disconnected. Your audio so far is kept — press Stop & organize.");
          }
        };
      }

      streamRef.current = stream;
      mimeRef.current = pickMimeType();
      sessionSegments.current = [];
      currentSegmentChunks.current = [];
      liveChunkBuffer.current = [];
      transcriptAcc.current = "";
      setTranscript("");
      setPreview(null);
      setElapsed(0);

      startMeter(stream);
      const recorder = attachRecorder(stream, generation);
      if (!recorder) {
        hardCleanup();
        return;
      }

      setPhaseSafe("recording");

      elapsedTimer.current = setInterval(() => {
        setElapsed((s) => s + 1);
      }, 1000);

      // Live transcript is optional preview — never stops the main recording
      liveTimer.current = setInterval(() => {
        void runLiveTranscript();
      }, LIVE_TRANSCRIPT_EVERY_MS);

      // Soft-rotate recorder segments so long sessions stay healthy
      rotateTimer.current = setInterval(() => {
        if (phaseRef.current === "recording" && !userStoppingRef.current) {
          void restartRecorderSegment(generation);
        }
      }, SEGMENT_ROTATE_EVERY_MS);
    } catch (e) {
      hardCleanup();
      toast.error(e instanceof Error ? e.message : "Microphone access denied");
    }
  };

  const stopAndStructure = async () => {
    if (phaseRef.current !== "recording") return;

    userStoppingRef.current = true;
    clearTimers();

    const recorder = mediaRecorder.current;
    if (recorder && recorder.state !== "inactive") {
      await new Promise<void>((resolve) => {
        const done = () => resolve();
        recorder.addEventListener("stop", done, { once: true });
        try {
          // Flush any pending timeslice data before stop
          if (recorder.state === "recording") recorder.requestData();
          recorder.stop();
        } catch {
          resolve();
        }
        // Safety timeout so we never hang
        setTimeout(resolve, 1500);
      });
    }

    stopVisual();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    mediaRecorder.current = null;

    setPhaseSafe("transcribing");

    try {
      finalizeCurrentSegment();
      const segments = sessionSegments.current.slice();
      sessionSegments.current = [];
      liveChunkBuffer.current = [];

      if (!segments.length && !transcriptAcc.current.trim()) {
        toast.error("No audio captured");
        setPhaseSafe("idle");
        return;
      }

      let full = transcriptAcc.current.trim();

      // Transcribe each segment separately (concatenated webm blobs are often invalid)
      if (segments.length && apiKey) {
        const parts: string[] = [];
        for (const segment of segments) {
          try {
            const text = await transcribeBlob(segment);
            if (text.trim()) parts.push(text.trim());
          } catch (e) {
            console.warn("Segment transcription failed:", e);
          }
        }
        if (parts.length) {
          full = parts.join(" ").trim();
        } else if (!full) {
          throw new Error("Transcription failed for the recording");
        }
      }

      if (!full) {
        toast.error("No speech detected");
        setPhaseSafe("idle");
        return;
      }

      setTranscript(full);
      transcriptAcc.current = full;
      setPhaseSafe("structuring");
      if (!apiKey) throw new Error("Missing API key");

      const note = await structureNoteFromTranscript({
        apiKey,
        transcript: full,
        model: llmModel ?? DEFAULT_LLM_MODEL,
      });
      setPreview(note);
      setPhaseSafe("preview");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Voice processing failed");
      setPhaseSafe("idle");
    } finally {
      userStoppingRef.current = false;
    }
  };

  const handleClose = () => {
    hardCleanup();
    setPhaseSafe("idle");
    onClose();
  };

  if (!open) return null;

  return (
    <div className="absolute inset-x-0 bottom-0 z-40 flex justify-center p-6">
      <div className="floating-sheet w-full max-w-2xl rounded-[20px] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-ink-bright">
            <Sparkles className="h-4 w-4 text-accent" />
            Voice to note
            {phase === "recording" && (
              <span className="rounded-[8px] bg-red-500/15 px-2 py-0.5 font-mono text-[11px] text-red-300">
                REC {formatElapsed(elapsed)}
              </span>
            )}
          </div>
          <Button variant="ghost" className="h-8 w-8 p-0" onClick={handleClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="mb-4 flex h-12 items-end justify-center gap-1">
          {levels.map((level, i) => (
            <div
              key={i}
              className="w-1.5 rounded-full bg-accent/80 transition-all"
              style={{ height: `${Math.max(8, level * 48)}px` }}
            />
          ))}
        </div>

        <p className="mb-3 min-h-[3rem] text-sm text-ink-muted">
          {phase === "idle" &&
            "Press record and speak as long as you want. Recording only stops when you press Stop."}
          {phase === "recording" &&
            (transcript || "Listening… (live transcript updates in the background)")}
          {phase === "transcribing" && "Transcribing full recording…"}
          {phase === "structuring" && "Organizing your note…"}
          {phase === "preview" && transcript}
        </p>

        {preview && phase === "preview" && (
          <div className="mb-4 max-h-48 overflow-y-auto rounded-[16px] bg-black/25 p-4">
            <div className="font-display text-lg font-semibold tracking-tight text-ink-bright">
              {preview.title}
            </div>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-ink-muted">
              {structuredNoteToMarkdown(preview)}
            </pre>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {phase === "idle" || phase === "preview" ? (
            <Button
              className={cn(phase === "idle" && "mic-recording")}
              onClick={() => void startRecording()}
            >
              <Mic className="h-4 w-4" />
              {phase === "preview" ? "Record again" : "Start recording"}
            </Button>
          ) : phase === "recording" ? (
            <Button variant="danger" onClick={() => void stopAndStructure()}>
              <Square className="h-4 w-4" />
              Stop & organize
            </Button>
          ) : (
            <Button variant="secondary" disabled>
              Working…
            </Button>
          )}

          {phase === "preview" && preview && (
            <>
              <Button
                onClick={async () => {
                  await onCreateNote(preview);
                  handleClose();
                }}
              >
                Create note
              </Button>
              {hasCurrentNote && (
                <Button
                  variant="secondary"
                  onClick={async () => {
                    await onAppendNote(preview);
                    handleClose();
                  }}
                >
                  Append to current
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
