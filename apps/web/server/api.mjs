/**
 * JSON API for the web app: runtime config, password sign-in, item storage (SQLite),
 * image uploads and a change stream. No dependencies beyond Node itself.
 *
 * With FIREBASE_* set, the app talks to Firebase directly and only /config.json is served.
 */
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const KINDS = new Set(["notes", "folders", "habits", "checkins"]);
const ID = /^[\w-]{1,128}$/;
const IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};
const EXT_TYPES = Object.fromEntries(Object.entries(IMAGE_TYPES).map(([t, e]) => [e, t]));
const MAX_JSON = 10 * 1024 * 1024;
const MAX_IMAGE = 15 * 1024 * 1024;
const SESSION_DAYS = 90;
const COOKIE = "notetaker_session";

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(JSON.stringify(body));
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "Too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  // Requiring a JSON content type keeps cross-site HTML forms out.
  if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) {
    throw new HttpError(415, "Expected application/json");
  }
  try {
    const value = JSON.parse((await readBody(req, MAX_JSON)).toString("utf8"));
    if (value && typeof value === "object") return value;
  } catch (error) {
    if (error instanceof HttpError) throw error;
  }
  throw new HttpError(400, "Invalid JSON");
}

export function firebaseConfigFromEnv(env) {
  const get = (name) => env[`FIREBASE_${name}`] || env[`VITE_FIREBASE_${name}`] || "";
  const config = {
    apiKey: get("API_KEY"),
    authDomain: get("AUTH_DOMAIN"),
    projectId: get("PROJECT_ID"),
    storageBucket: get("STORAGE_BUCKET"),
    messagingSenderId: get("MESSAGING_SENDER_ID"),
    appId: get("APP_ID"),
  };
  const complete =
    config.apiKey && config.authDomain && config.projectId && config.storageBucket && config.appId;
  return complete ? config : null;
}

function openStorage(dataDir) {
  const filesDir = join(dataDir, "files");
  mkdirSync(filesDir, { recursive: true });

  const db = new DatabaseSync(join(dataDir, "notes.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS items (
      kind TEXT NOT NULL,
      id   TEXT NOT NULL,
      rev  INTEGER NOT NULL,
      doc  TEXT NOT NULL,
      PRIMARY KEY (kind, id)
    );
    CREATE INDEX IF NOT EXISTS items_rev ON items (rev);
    -- Edits already applied, so one resent after a lost reply is recognised.
    CREATE TABLE IF NOT EXISTS writes (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
  `);

  const secretPath = join(dataDir, "session.key");
  if (!existsSync(secretPath)) writeFileSync(secretPath, randomBytes(32), { mode: 0o600 });
  const secret = readFileSync(secretPath);

  const maxRev = db.prepare("SELECT COALESCE(MAX(rev), 0) AS rev FROM items");
  const since = db.prepare("SELECT kind, id, rev, doc FROM items WHERE rev > ? ORDER BY rev");
  const one = db.prepare("SELECT doc FROM items WHERE kind = ? AND id = ?");
  const upsert = db.prepare(`
    INSERT INTO items (kind, id, rev, doc) VALUES (?, ?, ?, ?)
    ON CONFLICT (kind, id) DO UPDATE SET rev = excluded.rev, doc = excluded.doc
  `);

  const seen = db.prepare("SELECT 1 FROM writes WHERE id = ?");
  const remember = db.prepare("INSERT OR IGNORE INTO writes (id, at) VALUES (?, ?)");
  db.prepare("DELETE FROM writes WHERE at < ?").run(Date.now() - 90 * 86_400_000);

  return {
    applied: (id) => Boolean(seen.get(id)),
    filesDir,
    secret,
    close: () => db.close(),
    rev: () => maxRev.get().rev,
    changes: (rev) =>
      since.all(rev).map((r) => ({ kind: r.kind, id: r.id, rev: r.rev, doc: JSON.parse(r.doc) })),
    get: (kind, id) => {
      const row = one.get(kind, id);
      return row ? JSON.parse(row.doc) : null;
    },
    put: (kind, id, doc, writeId) => {
      const rev = maxRev.get().rev + 1;
      db.exec("BEGIN IMMEDIATE");
      try {
        upsert.run(kind, id, rev, JSON.stringify(doc));
        if (writeId) remember.run(writeId, Date.now());
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return rev;
    },
  };
}

export function createApi(env) {
  const firebase = firebaseConfigFromEnv(env);
  const password = env.APP_PASSWORD || "";
  const open = !password && env.ALLOW_NO_PASSWORD === "true";
  if (!firebase && !password && !open) {
    throw new Error(
      "Set APP_PASSWORD to protect your notes (or FIREBASE_* to sync through Firebase). " +
        "For a private machine only, ALLOW_NO_PASSWORD=true turns sign-in off.",
    );
  }

  const store = firebase ? null : openStorage(env.DATA_DIR || "./data");
  const streams = new Set();
  const heartbeat = setInterval(() => {
    for (const res of streams) res.write(": ping\n\n");
  }, 25_000);
  heartbeat.unref();

  // The password is part of the key, so changing it signs every device out.
  const sign = (value) =>
    createHmac("sha256", Buffer.concat([store.secret, Buffer.from(password)]))
      .update(value)
      .digest("base64url");
  const same = (a, b) => {
    const x = createHmac("sha256", store.secret).update(a).digest();
    const y = createHmac("sha256", store.secret).update(b).digest();
    return timingSafeEqual(x, y);
  };
  const signedIn = (req) => {
    if (open) return true;
    const raw = (req.headers.cookie ?? "")
      .split(/;\s*/)
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1);
    const [expires, mac] = (raw ?? "").split(".");
    return Boolean(expires && mac && Number(expires) > Date.now() && same(mac, sign(expires)));
  };
  const cookie = (req, value, maxAge) => {
    const https = req.headers["x-forwarded-proto"] === "https" || req.socket.encrypted;
    return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? "; Secure" : ""}`;
  };

  // One shared budget of failed sign-ins: slows guessing without tracking addresses.
  let failures = [];

  async function route(req, res, url) {
    const path = url.pathname;
    const method = req.method;

    if (path === "/healthz") return send(res, 200, { ok: true });
    if (path === "/config.json") {
      return send(
        res,
        200,
        firebase
          ? { mode: "firebase", firebase }
          : { mode: "server", needsPassword: !open, signedIn: signedIn(req) },
      );
    }
    if (!store) throw new HttpError(404, "Not found");

    if (path === "/api/login" && method === "POST") {
      const body = await readJson(req);
      failures = failures.filter((t) => t > Date.now() - 60_000);
      if (failures.length >= 10) throw new HttpError(429, "Too many attempts. Wait a minute.");
      if (!same(String(body.password ?? ""), password)) {
        failures.push(Date.now());
        throw new HttpError(401, "That password isn’t right.");
      }
      const expires = String(Date.now() + SESSION_DAYS * 86_400_000);
      return send(res, 200, { ok: true }, {
        "Set-Cookie": cookie(req, `${expires}.${sign(expires)}`, SESSION_DAYS * 86_400),
      });
    }

    if (!signedIn(req)) throw new HttpError(401, "Signed out");

    if (path === "/api/logout" && method === "POST") {
      return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) });
    }

    if (path === "/api/changes" && method === "GET") {
      const rev = Number(url.searchParams.get("since")) || 0;
      return send(res, 200, { rev: store.rev(), items: store.changes(rev) });
    }

    if (path === "/api/events" && method === "GET") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      });
      res.write(`data: ${store.rev()}\n\n`);
      streams.add(res);
      res.on("close", () => streams.delete(res));
      return;
    }

    const item = path.match(/^\/api\/items\/([^/]+)\/([^/]+)$/);
    if (item && method === "PATCH") {
      const [, kind, id] = item;
      if (!KINDS.has(kind) || !ID.test(id)) throw new HttpError(400, "Bad item");
      const { patch, replay, writeId } = await readJson(req);
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
        throw new HttpError(400, "Bad patch");
      }
      if (writeId !== undefined && !(typeof writeId === "string" && ID.test(writeId))) {
        throw new HttpError(400, "Bad write id");
      }
      if (writeId && store.applied(writeId)) return send(res, 200, { duplicate: true });
      const current = store.get(kind, id);
      // A replayed edit was queued before the page closed; never let it undo newer work.
      if (replay && current && new Date(current.updatedAt) > new Date(patch.updatedAt)) {
        throw new HttpError(409, "A newer version exists");
      }
      const rev = store.put(kind, id, { ...current, ...patch, id }, writeId);
      for (const stream of streams) stream.write(`data: ${rev}\n\n`);
      return send(res, 200, { rev });
    }

    if (path === "/api/files" && method === "POST") {
      const ext = IMAGE_TYPES[req.headers["content-type"]];
      if (!ext) throw new HttpError(415, "Only PNG, JPEG, GIF and WebP images can be added.");
      const body = await readBody(req, MAX_IMAGE);
      const name = `${randomUUID()}.${ext}`;
      await writeFile(join(store.filesDir, name), body);
      return send(res, 200, { url: `/files/${name}` });
    }

    const file = path.match(/^\/files\/([\w-]+)\.(\w+)$/);
    if (file && method === "GET" && EXT_TYPES[file[2]]) {
      const full = join(store.filesDir, `${file[1]}.${file[2]}`);
      const info = await stat(full).catch(() => null);
      if (!info) throw new HttpError(404, "Not found");
      res.writeHead(200, {
        "Content-Type": EXT_TYPES[file[2]],
        "Content-Length": info.size,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      });
      createReadStream(full).pipe(res);
      return;
    }

    throw new HttpError(404, "Not found");
  }

  return {
    mode: firebase ? "firebase" : "server",
    /** Resolves to false when the request is not an API request. */
    async handle(req, res) {
      const url = new URL(req.url, "http://localhost");
      if (!/^\/(api|files)\/|^\/(config\.json|healthz)$/.test(url.pathname)) return false;
      try {
        await route(req, res, url);
      } catch (error) {
        const status = error instanceof HttpError ? error.status : 500;
        if (status === 500) console.error(error);
        if (!res.headersSent) {
          send(res, status, { error: status === 500 ? "Server error" : error.message });
        } else res.end();
      }
      return true;
    },
    close() {
      clearInterval(heartbeat);
      for (const res of streams) res.end();
      store?.close();
    },
  };
}
