import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import {
  DEFAULT_LLM_MODEL,
  DEFAULT_STT_MODEL,
  structuredNoteToMarkdown,
  voiceToStructuredNote,
} from "@notetaker/ai";
import type { StructuredNote } from "@notetaker/shared";
import { useRouter } from "expo-router";
import { useApp } from "@/context/AppContext";
import { GhostButton, Muted, PrimaryButton, Screen } from "@/components/ui";
import { getOpenRouterKey } from "@/lib/openRouterKey";
import { colors } from "@/theme/colors";

type Phase = "idle" | "recording" | "processing" | "preview";

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function VoiceScreen() {
  const { notes } = useApp();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [preview, setPreview] = useState<StructuredNote | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState("Working…");
  const recordingRef = useRef<Audio.Recording | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    void getOpenRouterKey().then(setApiKey);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      void recordingRef.current?.stopAndUnloadAsync().catch(() => undefined);
    };
  }, []);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startRecording = async () => {
    if (!apiKey) {
      Alert.alert(
        "OpenRouter key needed",
        "Add your OpenRouter API key in Settings to transcribe voice notes.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Settings", onPress: () => router.push("/(app)/settings") },
        ],
      );
      return;
    }

    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Microphone permission", "Allow microphone access to record.");
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const recording = new Audio.Recording();
      await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      await recording.startAsync();
      recordingRef.current = recording;
      setElapsed(0);
      setTranscript("");
      setPreview(null);
      setPhase("recording");
      clearTimer();
      timerRef.current = setInterval(() => setElapsed((n) => n + 1), 1000);
    } catch (e) {
      Alert.alert(
        "Could not start recording",
        e instanceof Error ? e.message : "Try again.",
      );
    }
  };

  const stopAndProcess = async () => {
    const recording = recordingRef.current;
    if (!recording || !apiKey) return;

    clearTimer();
    setPhase("processing");
    setBusyLabel("Transcribing…");

    try {
      await recording.stopAndUnloadAsync();
      recordingRef.current = null;
      const uri = recording.getURI();
      if (!uri) throw new Error("No recording file");

      const audioBase64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      setBusyLabel("Structuring note…");
      const result = await voiceToStructuredNote({
        apiKey,
        audioBase64,
        format: "m4a",
        sttModel: DEFAULT_STT_MODEL,
        llmModel: DEFAULT_LLM_MODEL,
      });

      setTranscript(result.transcript);
      setPreview(result.note);
      setPhase("preview");

      try {
        await FileSystem.deleteAsync(uri, { idempotent: true });
      } catch {
        // ignore cleanup errors
      }
    } catch (e) {
      setPhase("idle");
      Alert.alert(
        "Voice note failed",
        e instanceof Error ? e.message : "Transcription failed. Check your API key.",
      );
    } finally {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => undefined);
    }
  };

  const createNote = async () => {
    if (!preview) return;
    try {
      const id = await notes.create({
        title: preview.title,
        content: preview.blocks,
        folderId: null,
      });
      router.replace(`/(app)/note/${id}`);
    } catch (e) {
      Alert.alert("Could not create note", e instanceof Error ? e.message : "Try again.");
    }
  };

  const appendToLatest = async () => {
    if (!preview) return;
    const latest = notes.notes[0];
    if (!latest) {
      await createNote();
      return;
    }
    notes.persist(latest.id, {
      content: [...(latest.content ?? []), ...preview.blocks],
    });
    router.replace(`/(app)/note/${latest.id}`);
  };

  return (
    <Screen scroll keyboardOffset={88} style={styles.pad}>
      <Text style={styles.heading}>Voice note</Text>
      <Muted>
        Record a thought, then we’ll transcribe it with OpenRouter and turn it into a
        structured note — same pipeline as desktop.
      </Muted>

      {!apiKey && (
        <Pressable
          style={styles.warn}
          onPress={() => router.push("/(app)/settings")}
        >
          <Text style={styles.warnText}>
            OpenRouter API key not set. Tap to open Settings.
          </Text>
        </Pressable>
      )}

      <View style={styles.stage}>
        {phase === "idle" && (
          <>
            <Text style={styles.timer}>0:00</Text>
            <PrimaryButton label="Start recording" onPress={() => void startRecording()} />
          </>
        )}

        {phase === "recording" && (
          <>
            <Text style={styles.recordingLabel}>Recording</Text>
            <Text style={styles.timer}>{formatElapsed(elapsed)}</Text>
            <PrimaryButton label="Stop & transcribe" onPress={() => void stopAndProcess()} />
            <GhostButton
              label="Cancel"
              onPress={() => {
                clearTimer();
                void recordingRef.current?.stopAndUnloadAsync().catch(() => undefined);
                recordingRef.current = null;
                setPhase("idle");
                setElapsed(0);
              }}
            />
          </>
        )}

        {phase === "processing" && (
          <>
            <Text style={styles.timer}>{formatElapsed(elapsed)}</Text>
            <Muted>{busyLabel}</Muted>
          </>
        )}

        {phase === "preview" && preview && (
          <>
            <Text style={styles.previewTitle}>{preview.title}</Text>
            {transcript ? (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Transcript</Text>
                <Text style={styles.blockBody}>{transcript}</Text>
              </View>
            ) : null}
            <View style={styles.block}>
              <Text style={styles.blockLabel}>Structured note</Text>
              <Text style={styles.blockBody}>
                {structuredNoteToMarkdown(preview)}
              </Text>
            </View>
            <PrimaryButton label="Create note" onPress={() => void createNote()} />
            <GhostButton
              label="Append to latest note"
              onPress={() => void appendToLatest()}
            />
            <GhostButton
              label="Record again"
              onPress={() => {
                setPreview(null);
                setTranscript("");
                setPhase("idle");
                setElapsed(0);
              }}
            />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 40, gap: 14 },
  heading: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  warn: {
    borderRadius: 12,
    padding: 12,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: "rgba(240,113,120,0.35)",
  },
  warnText: { color: colors.danger, fontSize: 13, lineHeight: 18 },
  stage: { gap: 14, marginTop: 8 },
  recordingLabel: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  timer: {
    color: colors.ink,
    fontSize: 48,
    fontWeight: "700",
    letterSpacing: -1,
    fontVariant: ["tabular-nums"],
  },
  previewTitle: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: "700",
  },
  block: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  blockLabel: {
    color: colors.inkMuted,
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  blockBody: { color: colors.inkSoft, fontSize: 14, lineHeight: 21 },
});
