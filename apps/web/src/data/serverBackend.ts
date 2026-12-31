import {
  KINDS,
  StaleWriteError,
  type Backend,
  type BackendEvents,
  type Items,
  type Kind,
  type Write,
} from "./backend";

type Change = { kind: Kind; id: string; rev: number; doc: Items[Kind] };

/** Notes stored by our own server (SQLite), kept live through a change stream. */
export class ServerBackend implements Backend {
  accountLabel = null;
  private events: BackendEvents | null = null;
  private rev = 0;
  private loaded = false;
  private revs = new Map<string, number>();
  private items: Record<Kind, Map<string, Items[Kind]>> = {
    notes: new Map(),
    folders: new Map(),
    habits: new Map(),
    checkins: new Map(),
  };
  private pulling = false;
  private pullAgain = false;

  start(events: BackendEvents) {
    this.events = events;
    const stream = new EventSource("/api/events");
    stream.onmessage = (e) => {
      if (!this.loaded || Number(e.data) > this.rev) void this.pull();
    };
    void this.pull();
    // Phones drop the stream in the background; catch up when they come back.
    const onVisible = () => {
      if (document.visibilityState === "visible") void this.pull();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      stream.close();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      this.events = null;
    };
  }

  private async request(path: string, init?: RequestInit) {
    const res = await fetch(path, init);
    if (res.ok) return res.json();
    if (res.status === 401) this.events?.onSignedOut();
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 409) throw new StaleWriteError(error);
    throw new Error(error ?? `Request failed (${res.status})`);
  }

  private async pull() {
    if (this.pulling) {
      this.pullAgain = true;
      return;
    }
    this.pulling = true;
    try {
      const data = (await this.request(`/api/changes?since=${this.rev}`)) as {
        rev: number;
        items: Change[];
      };
      this.rev = Math.max(this.rev, data.rev);
      const touched = new Set<Kind>(this.loaded ? [] : KINDS);
      for (const c of data.items) {
        const key = `${c.kind}/${c.id}`;
        // Our own write may already have moved past what this response saw.
        if ((this.revs.get(key) ?? 0) > c.rev) continue;
        this.revs.set(key, c.rev);
        this.items[c.kind].set(c.id, c.doc);
        touched.add(c.kind);
      }
      this.loaded = true;
      for (const kind of touched) this.emit(kind);
    } catch (error) {
      if (!this.loaded) {
        this.events?.onError(error instanceof Error ? error.message : "Can’t reach the server");
        setTimeout(() => this.events && void this.pull(), 3000);
      }
    } finally {
      this.pulling = false;
      if (this.pullAgain) {
        this.pullAgain = false;
        void this.pull();
      }
    }
  }

  private emit(kind: Kind) {
    this.events?.onItems(kind, [...this.items[kind].values()] as never);
  }

  async write({ kind, id, patch, writeId, replay }: Write & { replay?: boolean }) {
    const body = JSON.stringify({ patch, writeId, replay });
    const { rev, duplicate } = (await this.request(`/api/items/${kind}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body,
      // Lets the last edit finish while the tab closes; browsers cap this at 64 KB.
      keepalive: body.length < 60_000,
    })) as { rev: number; duplicate?: boolean };
    if (duplicate) return;
    this.revs.set(`${kind}/${id}`, rev);
    this.items[kind].set(id, { ...this.items[kind].get(id), ...patch, id } as never);
  }

  async upload(file: File) {
    const { url } = (await this.request("/api/files", {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
    })) as { url: string };
    return url;
  }

  async signOut() {
    await this.request("/api/logout", { method: "POST" });
  }
}
