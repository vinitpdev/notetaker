import { useCallback, useEffect, useMemo, useState } from "react";
import { Toaster, toast } from "sonner";
import {
  buildCheckInMap,
  checkInKey,
  dueHabitsOn,
  type NoteContent,
  type StructuredNote,
} from "@notetaker/shared";
import { saveUserSettings, subscribeToUserSettings } from "@notetaker/firebase";
import { DEFAULT_LLM_MODEL, DEFAULT_STT_MODEL, normalizeStructuredNote } from "@notetaker/ai";
import { useAuth } from "@/hooks/useAuth";
import { useNotes } from "@/hooks/useNotes";
import { useHabits } from "@/hooks/useHabits";
import { useTheme } from "@/hooks/useTheme";
import { AuthScreen } from "@/components/AuthScreen";
import { Sidebar, type AppViewMode } from "@/components/Sidebar";
import { NoteEditor } from "@/components/NoteEditor";
import { HabitTracker } from "@/components/HabitTracker";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { SettingsModal } from "@/components/SettingsModal";
import { ConfirmDialog } from "@/components/ConfirmDialog";

export default function App() {
  const { user, loading, firebaseReady, error, login, register, logout } = useAuth();
  const [localMode, setLocalMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [viewMode, setViewMode] = useState<AppViewMode>("notes");
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [sttModel, setSttModel] = useState(DEFAULT_STT_MODEL);
  const [llmModel, setLlmModel] = useState(DEFAULT_LLM_MODEL);
  const [contentRevision, setContentRevision] = useState(0);
  const [confirm, setConfirm] = useState<{
    title: string;
    message: string;
    extra?: string;
    confirmLabel?: string;
    action: () => void;
  } | null>(null);

  const { theme, setTheme, resolved } = useTheme("dark");

  const useCloud = Boolean(firebaseReady && user && !localMode);
  const userId = user?.uid ?? null;

  const {
    allNotes,
    folders,
    searchHits,
    selected,
    selectedId,
    setSelectedId,
    activeFolderId,
    setActiveFolderId,
    search,
    setSearch,
    create,
    persist,
    moveNote,
    placeNote,
    remove,
    createFolderItem,
    renameFolderItem,
    removeFolderItem,
    saving,
  } = useNotes(userId, useCloud);

  const {
    habits,
    checkIns,
    today: habitToday,
    fromDate: habitFromDate,
    stats: habitStats,
    streak: habitStreak,
    create: createHabitItem,
    rename: renameHabitItem,
    remove: removeHabitItem,
    toggleCheckIn,
  } = useHabits(userId, useCloud);

  const habitSidebar = useMemo(() => {
    const due = dueHabitsOn(habits, habitToday);
    const map = buildCheckInMap(checkIns);
    const done = due.filter((h) => map.has(checkInKey(h.id, habitToday))).length;
    return {
      names: habits.map((h) => h.name),
      dueToday: due.length,
      doneToday: done,
    };
  }, [habits, checkIns, habitToday]);

  const refreshKey = useCallback(async () => {
    if (!window.notetaker) return;
    const key = await window.notetaker.getOpenRouterKey();
    setApiKey(key);
  }, []);

  useEffect(() => {
    void refreshKey();
  }, [refreshKey, settingsOpen]);

  useEffect(() => {
    if (!useCloud || !userId) return;
    return subscribeToUserSettings(userId, (settings) => {
      // Keep app dark-first; still honor explicit cloud preference if set
      setTheme(settings.theme ?? "dark");
      if (settings.defaultSttModel) setSttModel(settings.defaultSttModel);
      if (settings.defaultLlmModel) {
        // Migrate previous defaults to DeepSeek V4 Flash
        const legacy = new Set(["openai/gpt-4o-mini", "openai/gpt-4o"]);
        setLlmModel(
          legacy.has(settings.defaultLlmModel)
            ? DEFAULT_LLM_MODEL
            : settings.defaultLlmModel,
        );
      }
    });
  }, [useCloud, userId, setTheme]);

  const handleCreateNote = useCallback(
    async (folderId?: string | null) => {
      setViewMode("notes");
      setSearch("");
      try {
        await create(folderId !== undefined ? { folderId } : undefined);
        toast.success("New note");
      } catch (e) {
        toast.error(
          e instanceof Error
            ? `Note created on this device, but sync failed: ${e.message}`
            : "Note created on this device, but cloud sync failed.",
        );
      }
    },
    [create, setSearch],
  );

  useEffect(() => {
    if (!window.notetaker) return;
    const offs = [
      window.notetaker.onShortcut("shortcut:new-note", () => {
        void handleCreateNote();
      }),
      window.notetaker.onShortcut("shortcut:toggle-voice", () => {
        setVoiceOpen((v) => !v);
      }),
      window.notetaker.onShortcut("shortcut:settings", () => {
        setSettingsOpen(true);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [handleCreateNote]);

  const handleThemeChange = async (next: typeof theme) => {
    setTheme(next);
    if (useCloud && userId) {
      await saveUserSettings(userId, { theme: next });
    }
  };

  const handleModelsChange = async (stt: string, llm: string) => {
    setSttModel(stt);
    setLlmModel(llm);
    await refreshKey();
    if (useCloud && userId) {
      await saveUserSettings(userId, {
        defaultSttModel: stt,
        defaultLlmModel: llm,
      });
    }
  };

  const applyStructured = async (structured: StructuredNote, mode: "create" | "append") => {
    const cleaned = normalizeStructuredNote(structured);
    const content = cleaned.blocks as NoteContent;
    if (mode === "create") {
      await create({ title: cleaned.title, content });
      setContentRevision((n) => n + 1);
      toast.success("Voice note created");
      return;
    }
    if (!selected) {
      await create({ title: cleaned.title, content });
      setContentRevision((n) => n + 1);
      toast.success("Voice note created");
      return;
    }
    const merged = [...(selected.content ?? []), ...content] as NoteContent;
    persist(selected.id, {
      title: selected.title || cleaned.title,
      content: merged,
    });
    setContentRevision((n) => n + 1);
    toast.success("Appended to note");
  };

  if (loading && !localMode) {
    return (
      <div className="flex h-full items-center justify-center font-display text-xl tracking-tight text-ink-bright">
        Loading…
      </div>
    );
  }

  if (!user && !localMode) {
    return (
      <>
        <AuthScreen
          firebaseReady={firebaseReady}
          error={error}
          onLogin={login}
          onRegister={register}
          onContinueLocal={() => setLocalMode(true)}
        />
        <Toaster richColors theme="dark" position="top-center" />
      </>
    );
  }

  return (
    <div className="app-shell flex h-full min-h-0 overflow-hidden">
      <Sidebar
        allNotes={allNotes}
        folders={folders}
        searchHits={searchHits}
        selectedId={selectedId}
        activeFolderId={activeFolderId}
        search={search}
        onSearch={setSearch}
        onSelect={(id) => setSelectedId(id)}
        onSelectFolder={setActiveFolderId}
        onCreateNote={(folderId) => {
          void handleCreateNote(folderId);
        }}
        onCreateFolder={(parentId) => {
          void createFolderItem({ parentId, name: "New folder" })
            .then(() => toast.success(parentId ? "Subfolder created" : "Folder created"))
            .catch((e) =>
              toast.error(
                e instanceof Error ? e.message : "Could not create folder.",
              ),
            );
        }}
        onRenameFolder={(id, name) => void renameFolderItem(id, name)}
        onRenameNote={(id, title) => persist(id, { title })}
        onDeleteFolder={(id) => {
          const folder = folders.find((f) => f.id === id);
          const label = folder?.name ?? "this folder";
          setConfirm({
            title: "Delete folder?",
            message: `Delete “${label}”? Notes and subfolders inside will move up to the parent.`,
            extra: "This cannot be undone.",
            confirmLabel: "Delete folder",
            action: () => {
              void removeFolderItem(id).then(() => toast.success("Folder deleted"));
            },
          });
        }}
        onMoveNote={(noteId, folderId) => void moveNote(noteId, folderId)}
        onPlaceNote={(draggedId, targetNoteId, position) => {
          void placeNote(draggedId, targetNoteId, position);
        }}
        onDeleteNote={(id) => {
          const note = allNotes.find((n) => n.id === id);
          const label = note?.title?.trim() || "Untitled";
          setConfirm({
            title: "Delete note?",
            message: `Delete “${label}”?`,
            extra: "This cannot be undone.",
            confirmLabel: "Delete note",
            action: () => {
              void remove(id).then(() => toast.success("Note deleted"));
            },
          });
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleVoice={() => setVoiceOpen(true)}
        focusMode={focusMode}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        habitNames={habitSidebar.names}
        habitsDueToday={habitSidebar.dueToday}
        habitsDoneToday={habitSidebar.doneToday}
      />

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {viewMode === "habits" ? (
          <HabitTracker
            habits={habits}
            checkIns={checkIns}
            today={habitToday}
            fromDate={habitFromDate}
            stats={habitStats}
            streak={habitStreak}
            onCreate={async (opts) => {
              const id = await createHabitItem(opts);
              toast.success("Habit created");
              return id;
            }}
            onRename={(id, name) => renameHabitItem(id, name)}
            onDelete={(id) => {
              const habit = habits.find((h) => h.id === id);
              const label = habit?.name?.trim() || "this habit";
              setConfirm({
                title: "Delete habit?",
                message: `Delete “${label}”?`,
                extra: "This cannot be undone.",
                confirmLabel: "Delete habit",
                action: () => {
                  void removeHabitItem(id).then(() => toast.success("Habit deleted"));
                },
              });
            }}
            onToggle={(habitId, date, completed) => {
              void toggleCheckIn(habitId, date, completed);
            }}
          />
        ) : (
          <NoteEditor
            note={selected}
            resolvedTheme={resolved}
            focusMode={focusMode}
            onToggleFocus={() => setFocusMode((f) => !f)}
            onChange={(patch) => {
              if (selected) persist(selected.id, patch);
            }}
            canUploadImages={useCloud}
            userId={userId}
            saving={saving}
            contentRevision={contentRevision}
          />
        )}

        <VoiceRecorder
          open={voiceOpen}
          onClose={() => setVoiceOpen(false)}
          apiKey={apiKey}
          sttModel={sttModel}
          llmModel={llmModel}
          hasCurrentNote={Boolean(selected)}
          onCreateNote={(n) => applyStructured(n, "create")}
          onAppendNote={(n) => applyStructured(n, "append")}
        />
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onThemeChange={(t) => void handleThemeChange(t)}
        sttModel={sttModel}
        llmModel={llmModel}
        onModelsChange={(stt, llm) => void handleModelsChange(stt, llm)}
        showLogout={Boolean(user)}
        onLogout={() => {
          setLocalMode(false);
          void logout();
        }}
      />

      <Toaster richColors theme="dark" position="top-center" />
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        extra={confirm?.extra}
        confirmLabel={confirm?.confirmLabel}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const action = confirm?.action;
          setConfirm(null);
          action?.();
        }}
      />
    </div>
  );
}
