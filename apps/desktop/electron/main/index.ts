import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  MenuItem,
  safeStorage,
  globalShortcut,
  session,
  shell,
} from "electron";
import { join } from "path";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  unlinkSync,
} from "fs";

const OPENROUTER_KEY_FILE = "openrouter.key";

const DARK_BG = "#141416";
const DARK_SYMBOL = "#f3f0ea";

function secretsDir(): string {
  const dir = join(app.getPath("userData"), "secrets");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function keyPath(): string {
  return join(secretsDir(), OPENROUTER_KEY_FILE);
}

function saveApiKey(key: string): void {
  if (!safeStorage.isEncryptionAvailable()) {
    writeFileSync(keyPath(), key, "utf8");
    return;
  }
  const encrypted = safeStorage.encryptString(key);
  writeFileSync(keyPath(), encrypted);
}

function loadApiKey(): string | null {
  const path = keyPath();
  if (!existsSync(path)) return null;
  const raw = readFileSync(path);
  if (!safeStorage.isEncryptionAvailable()) {
    return raw.toString("utf8");
  }
  try {
    return safeStorage.decryptString(raw);
  } catch {
    return null;
  }
}

function clearApiKey(): void {
  const path = keyPath();
  if (existsSync(path)) writeFileSync(path, "");
}

let mainWindow: BrowserWindow | null = null;

function attachWindowBehaviors(win: BrowserWindow): void {
  win.webContents.on("context-menu", (_event, params) => {
    const menu = new Menu();
    const suggestions = params.dictionarySuggestions ?? [];

    if (params.misspelledWord) {
      if (suggestions.length === 0) {
        menu.append(
          new MenuItem({
            label: "No spelling suggestions",
            enabled: false,
          }),
        );
      }
      for (const suggestion of suggestions) {
        menu.append(
          new MenuItem({
            label: suggestion,
            click: () => win.webContents.replaceMisspelling(suggestion),
          }),
        );
      }
      menu.append(
        new MenuItem({
          label: `Add “${params.misspelledWord}” to dictionary`,
          click: () =>
            win.webContents.session.addWordToSpellCheckerDictionary(
              params.misspelledWord,
            ),
        }),
      );
      menu.append(new MenuItem({ type: "separator" }));
    }

    menu.append(new MenuItem({ role: "cut" }));
    menu.append(new MenuItem({ role: "copy" }));
    menu.append(new MenuItem({ role: "paste" }));
    menu.append(new MenuItem({ type: "separator" }));
    menu.append(new MenuItem({ role: "selectAll" }));
    menu.popup({ window: win });
  });
}

function enableSpellcheck(): void {
  const ses = session.fromPartition("persist:mynotes");
  ses.setSpellCheckerEnabled(true);
  const available = ses.availableSpellCheckerLanguages ?? [];
  const preferred = ["en-US", "en-GB", "en-IN"].filter((lang) =>
    available.includes(lang),
  );
  if (preferred.length > 0) {
    ses.setSpellCheckerLanguages(preferred);
  }
}

async function exportNotePdf(opts: {
  html: string;
  defaultFileName: string;
}): Promise<{ ok: true; path: string } | { ok: false; canceled?: boolean; error?: string }> {
  const parent =
    mainWindow && !mainWindow.isDestroyed()
      ? mainWindow
      : BrowserWindow.getFocusedWindow();
  const defaultName = (opts.defaultFileName || "Untitled.pdf").replace(
    /[<>:"/\\|?*\u0000-\u001f]/g,
    "",
  );
  const { canceled, filePath } = parent
    ? await dialog.showSaveDialog(parent, {
        title: "Save note as PDF",
        defaultPath: join(app.getPath("documents"), defaultName),
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      })
    : await dialog.showSaveDialog({
        title: "Save note as PDF",
        defaultPath: join(app.getPath("documents"), defaultName),
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
  if (canceled || !filePath) {
    return { ok: false, canceled: true };
  }

  const tmpHtml = join(
    app.getPath("temp"),
    `mynotes-export-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`,
  );
  const pdfWindow = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      images: true,
    },
  });

  try {
    writeFileSync(tmpHtml, opts.html, "utf8");
    await pdfWindow.loadFile(tmpHtml);
    // Give remote images a brief moment to settle when present.
    await new Promise((resolve) => setTimeout(resolve, 250));
    const pdf = await pdfWindow.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      pageSize: "A4",
      margins: {
        marginType: "none",
      },
    });
    writeFileSync(filePath, pdf);
    return { ok: true, path: filePath };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not create PDF.",
    };
  } finally {
    if (!pdfWindow.isDestroyed()) pdfWindow.destroy();
    try {
      if (existsSync(tmpHtml)) unlinkSync(tmpHtml);
    } catch {
      // ignore temp cleanup failures
    }
  }
}

function createWindow(): void {
  const iconPath = join(__dirname, "../../build/icon.ico");
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: "My Notes",
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    backgroundColor: DARK_BG,
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: DARK_BG,
      symbolColor: DARK_SYMBOL,
      height: 40,
    },
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: true,
      // Persist IndexedDB / localStorage so Firebase Auth + note cache survive restarts.
      partition: "persist:mynotes",
    },
  });

  const reveal = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isVisible()) {
      mainWindow.show();
      mainWindow.focus();
    }
  };

  mainWindow.once("ready-to-show", reveal);
  // Fallback if ready-to-show never fires (blank/hung renderer).
  setTimeout(reveal, 1500);

  mainWindow.webContents.on("did-fail-load", (_e, code, desc, url) => {
    console.error("Renderer failed to load:", code, desc, url);
    reveal();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const key = input.key.toLowerCase();
    const mod = process.platform === "darwin" ? input.meta : input.control;
    if (mod && !input.alt && !input.shift && key === "n") {
      event.preventDefault();
      mainWindow?.webContents.send("shortcut:new-note");
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }

  attachWindowBehaviors(mainWindow);
}

function registerShortcuts(): void {
  globalShortcut.register("CommandOrControl+Shift+V", () => {
    mainWindow?.webContents.send("shortcut:toggle-voice");
  });
  globalShortcut.register("CommandOrControl+,", () => {
    mainWindow?.webContents.send("shortcut:settings");
  });
}

app.whenReady().then(() => {
  enableSpellcheck();
  ipcMain.handle("openrouter:get-key", () => loadApiKey());
  ipcMain.handle("openrouter:set-key", (_event, key: string) => {
    saveApiKey(key);
    return true;
  });
  ipcMain.handle("openrouter:clear-key", () => {
    clearApiKey();
    return true;
  });
  ipcMain.handle(
    "window:set-titlebar-overlay",
    (_event, opts: { color: string; symbolColor: string; height?: number }) => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      mainWindow.setTitleBarOverlay({
        color: opts.color,
        symbolColor: opts.symbolColor,
        height: opts.height ?? 40,
      });
      return true;
    },
  );
  ipcMain.handle(
    "notes:export-pdf",
    async (_event, opts: { html: string; defaultFileName: string }) => {
      if (!opts?.html || typeof opts.html !== "string") {
        return { ok: false, error: "Missing note HTML." };
      }
      return exportNotePdf({
        html: opts.html,
        defaultFileName:
          typeof opts.defaultFileName === "string"
            ? opts.defaultFileName
            : "Untitled.pdf",
      });
    },
  );

  createWindow();
  registerShortcuts();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
