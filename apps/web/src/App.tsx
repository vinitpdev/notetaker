import { useCallback, useEffect, useMemo, useState } from "react";
import { Home, Inbox, Menu as MenuIcon, Plus, Search } from "lucide-react";
import { Toaster, toast } from "sonner";
import type { NoteContent, Para, StructuredNote } from "@notetaker/shared";
import type { Backend, RuntimeConfig } from "./data/backend";
import { ServerBackend } from "./data/serverBackend";
import { getStore, setActiveStore, Store, useData } from "./data/store";
import { captureToNote } from "./lib/blocks";
import { loadVoicePrefs, saveVoicePrefs, useTheme } from "./lib/prefs";
import { go, href, useRoute } from "./lib/router";
import { cn } from "./lib/utils";
import { HabitsPage } from "./components/Habits";
import { HomePage } from "./components/Home";
import { InboxPage } from "./components/Inbox";
import { Login } from "./components/Login";
import { DailyPage, NotePage } from "./components/NotePages";
import { MoveDialog, SearchPalette } from "./components/Palette";
import { ReviewPage } from "./components/Review";
import { SettingsDialog } from "./components/Settings";
import { Sidebar } from "./components/Sidebar";
import { NewSpaceDialog, ShelfPage, SpacePage } from "./components/Spaces";
import { Button } from "./components/ui";
import { UiContext, type Ui } from "./components/uiContext";
import { VoiceRecorder } from "./components/VoiceRecorder";

type Overlay =
  | { kind: "palette" }
  | { kind: "settings" }
  | { kind: "voice" }
  | { kind: "move"; noteId: string }
  | { kind: "space"; para: Para; parentId?: string };

/** Text sent from another app's share menu (installed PWA) goes straight to the inbox. */
function takeSharedText(): string | null {
  const params = new URLSearchParams(location.search);
  const parts = ["share-title", "share-text", "share-url"].map((k) => params.get(k)?.trim()).filter(Boolean);
  if (!parts.length) return null;
  history.replaceState(null, "", location.pathname + location.hash);
  return parts.join("\n");
}

function Workspace({ canSignOut, onSignOut }: { canSignOut: boolean; onSignOut: () => void }) {
  const { ready, sync } = useData();
  const route = useRoute();
  const { theme, setTheme, dark } = useTheme();
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [voice, setVoice] = useState(loadVoicePrefs);
  const close = useCallback(() => setOverlay(null), []);
  const openNote = route.page === "note" ? route.id : null;

  const ui = useMemo<Ui>(
    () => ({
      openPalette: () => setOverlay({ kind: "palette" }),
      openSettings: () => setOverlay({ kind: "settings" }),
      openVoice: () => setOverlay({ kind: "voice" }),
      move: (noteId) => setOverlay({ kind: "move", noteId }),
      newSpace: (para, parentId) => setOverlay({ kind: "space", para, parentId }),
      newNote: (opts) => go({ page: "note", id: getStore().createNote(opts) }),
    }),
    [],
  );

  useEffect(() => setDrawer(false), [route]);

  useEffect(() => {
    const shared = takeSharedText();
    if (shared) {
      getStore().createNote(captureToNote(shared));
      toast("Saved to your inbox");
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "k") {
        // In the editor with text selected, this is BlockNote's "add link".
        if (!window.getSelection()?.isCollapsed && (e.target as HTMLElement).isContentEditable) return;
        e.preventDefault();
        setOverlay((o) => (o?.kind === "palette" ? null : { kind: "palette" }));
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      if ((e.target as HTMLElement).closest?.("input,textarea,select,[contenteditable=true]")) return;
      const key = e.key.toLowerCase();
      if (key === "n") ui.newNote();
      else if (key === "/") ui.openPalette();
      else if (key === "m" && openNote) ui.move(openNote);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ui, openNote]);

  const appendVoice = (n: StructuredNote) => {
    const note = getStore().get().notes.find((x) => x.id === openNote);
    if (note) getStore().updateNote(note.id, { content: [...note.content, ...n.blocks] as NoteContent });
  };

  const tab = "flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-soft [&_svg]:size-5";
  return (
    <UiContext.Provider value={ui}>
      <div className="flex h-full print:block">
        {drawer && <div className="no-print fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setDrawer(false)} />}
        <aside
          className={cn(
            "no-print fixed inset-y-0 left-0 z-50 w-[272px] bg-canvas transition-transform md:static md:z-auto md:w-[256px] md:shrink-0 md:translate-x-0 md:border-r md:border-line",
            drawer ? "translate-x-0 shadow-float" : "invisible -translate-x-full md:visible",
          )}
        >
          <Sidebar />
        </aside>
        <main className="min-w-0 flex-1">
          {sync === "offline" && (
            <p role="status" className="no-print bg-danger px-4 py-1.5 text-center text-[13px] text-[var(--sheet)]">
              Can’t reach the server. Your changes are kept on this device and will be saved when it’s back.
            </p>
          )}
          {!ready ? (
            <div className="grid h-full place-items-center text-soft">Opening your notes…</div>
          ) : route.page === "note" ? (
            <NotePage id={route.id} dark={dark} />
          ) : route.page === "daily" ? (
            <DailyPage day={route.day} dark={dark} />
          ) : route.page === "inbox" ? (
            <InboxPage />
          ) : route.page === "habits" ? (
            <HabitsPage />
          ) : route.page === "review" ? (
            <ReviewPage />
          ) : route.page === "shelf" ? (
            <ShelfPage key={route.shelf} shelf={route.shelf} />
          ) : route.page === "space" ? (
            <SpacePage key={route.id} id={route.id} />
          ) : (
            <HomePage />
          )}
        </main>
        <nav aria-label="Quick" className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] md:hidden">
          <a href={href({ page: "home" })} className={cn(tab, route.page === "home" && "text-ink")}><Home />Home</a>
          <a href={href({ page: "inbox" })} className={cn(tab, route.page === "inbox" && "text-ink")}><Inbox />Inbox</a>
          <button type="button" aria-label="New note" className="grid h-14 flex-1 place-items-center" onClick={() => ui.newNote()}>
            <span className="grid size-10 place-items-center rounded-full bg-solid text-on-solid"><Plus className="size-5" /></span>
          </button>
          <button type="button" className={tab} onClick={ui.openPalette}><Search />Search</button>
          <button type="button" className={tab} onClick={() => setDrawer(true)}><MenuIcon />Spaces</button>
        </nav>
      </div>

      {overlay?.kind === "palette" && <SearchPalette onClose={close} />}
      {overlay?.kind === "move" && <MoveDialog noteId={overlay.noteId} onClose={close} />}
      {overlay?.kind === "space" && <NewSpaceDialog para={overlay.para} parentId={overlay.parentId} onClose={close} />}
      {overlay?.kind === "voice" && (
        <VoiceRecorder
          onClose={close}
          apiKey={voice.apiKey || null}
          sttModel={voice.sttModel}
          llmModel={voice.llmModel}
          hasCurrentNote={Boolean(openNote)}
          onCreateNote={(n) => ui.newNote({ title: n.title, content: n.blocks as NoteContent })}
          onAppendNote={appendVoice}
        />
      )}
      {overlay?.kind === "settings" && (
        <SettingsDialog
          theme={theme}
          onTheme={setTheme}
          voice={voice}
          onVoice={(v) => {
            saveVoicePrefs(v);
            setVoice(v);
          }}
          onSignOut={canSignOut ? onSignOut : null}
          onClose={close}
        />
      )}
      <Toaster theme={dark ? "dark" : "light"} position="bottom-center" mobileOffset={{ bottom: 72 }} />
    </UiContext.Provider>
  );
}

export default function App() {
  const [config, setConfig] = useState<RuntimeConfig | null>(null);
  const [failed, setFailed] = useState(false);
  const [store, setStore] = useState<Store | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  useTheme();

  const load = useCallback(() => {
    setFailed(false);
    fetch("/config.json")
      .then((r) => (r.ok ? (r.json() as Promise<RuntimeConfig>) : Promise.reject(new Error())))
      .then(setConfig)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const open = useCallback((backend: Backend) => {
    const next = new Store(backend, {
      onError: (message) => toast.error(message, { id: message }),
      onSignedOut: () => {
        setStore(null);
        setSignedOut(true);
      },
    });
    setActiveStore(next);
    setSignedOut(false);
    setStore(next);
  }, []);

  useEffect(() => {
    if (!store) return;
    store.start();
    return () => store.stop();
  }, [store]);

  useEffect(() => {
    if (!config) return;
    if (config.mode === "server") {
      if (config.signedIn) open(new ServerBackend());
      else setSignedOut(true);
      return;
    }
    let stop: (() => void) | undefined;
    let cancelled = false;
    void Promise.all([import("@notetaker/firebase"), import("./data/firebaseBackend")]).then(
      ([fb, { FirebaseBackend }]) => {
        if (cancelled) return;
        fb.initFirebase(config.firebase, { persistentCache: true, durableAuth: true });
        stop = fb.subscribeToAuth((user) => {
          if (user) open(new FirebaseBackend(user));
          else {
            setStore(null);
            setSignedOut(true);
          }
        });
      },
    );
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [config, open]);

  if (failed) {
    return (
      <main className="grid h-full place-items-center p-6 text-center">
        <div>
          <p className="mb-4 text-[15px]">Can’t reach your notes server.</p>
          <Button onClick={load}>Try again</Button>
        </div>
      </main>
    );
  }
  if (store) {
    return (
      <Workspace
        canSignOut={config?.mode === "firebase" || Boolean(config?.needsPassword)}
        onSignOut={() => {
          void store
            .flush()
            .then(() => store.backend.signOut())
            .then(() => {
              setStore(null);
              setSignedOut(true);
            });
        }}
      />
    );
  }
  if (config && signedOut) {
    return (
      <Login
        withEmail={config.mode === "firebase"}
        onSubmit={async ({ email, password, register }) => {
          if (config.mode === "firebase") {
            const fb = await import("@notetaker/firebase");
            await (register ? fb.signUp : fb.signIn)(email, password).catch((error: { code?: string }) => {
              throw new Error(
                {
                  "auth/invalid-credential": "That email and password don’t match.",
                  "auth/email-already-in-use": "There’s already an account with that email.",
                  "auth/too-many-requests": "Too many attempts. Wait a few minutes.",
                  "auth/network-request-failed": "Can’t reach Firebase. Check your connection.",
                }[error.code ?? ""] ?? `Couldn’t sign in (${error.code ?? "unknown error"}).`,
              );
            });
            return;
          }
          const res = await fetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password }),
          });
          if (!res.ok) throw new Error(((await res.json()) as { error: string }).error);
          open(new ServerBackend());
        }}
      />
    );
  }
  return null;
}
