import { contextBridge, ipcRenderer } from "electron";

export interface TitleBarOverlayOpts {
  color: string;
  symbolColor: string;
  height?: number;
}

export interface NoteTakerAPI {
  getOpenRouterKey: () => Promise<string | null>;
  setOpenRouterKey: (key: string) => Promise<boolean>;
  clearOpenRouterKey: () => Promise<boolean>;
  setTitleBarOverlay: (opts: TitleBarOverlayOpts) => Promise<boolean>;
  exportNotePdf: (opts: {
    html: string;
    defaultFileName: string;
  }) => Promise<
    { ok: true; path: string } | { ok: false; canceled?: boolean; error?: string }
  >;
  onShortcut: (channel: string, callback: () => void) => () => void;
}

const api: NoteTakerAPI = {
  getOpenRouterKey: () => ipcRenderer.invoke("openrouter:get-key"),
  setOpenRouterKey: (key: string) => ipcRenderer.invoke("openrouter:set-key", key),
  clearOpenRouterKey: () => ipcRenderer.invoke("openrouter:clear-key"),
  setTitleBarOverlay: (opts) => ipcRenderer.invoke("window:set-titlebar-overlay", opts),
  exportNotePdf: (opts) => ipcRenderer.invoke("notes:export-pdf", opts),
  onShortcut: (channel: string, callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  },
};

contextBridge.exposeInMainWorld("notetaker", api);
