/** Default storage: one SQLite file and an image folder in DATA_DIR. */
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export async function openSqliteStorage(dataDir) {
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
    name: "SQLite",
    secret,
    rev: () => maxRev.get().rev,
    applied: async (id) => Boolean(seen.get(id)),
    changes: async (rev) =>
      since.all(rev).map((r) => ({ kind: r.kind, id: r.id, rev: r.rev, doc: JSON.parse(r.doc) })),
    get: async (kind, id) => {
      const row = one.get(kind, id);
      return row ? JSON.parse(row.doc) : null;
    },
    put: async (kind, id, doc, writeId) => {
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
    saveFile: (name, body) => writeFile(join(filesDir, name), body),
    /** Null when there is no such file. */
    openFile: async (name) => {
      const path = join(filesDir, name);
      const info = await stat(path).catch(() => null);
      return info && { size: info.size, stream: () => createReadStream(path) };
    },
    close: async () => db.close(),
  };
}
