import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApi } from "./api.mjs";

const dir = mkdtempSync(join(tmpdir(), "notetaker-"));
let api, server, base, cookie;

const call = (path, { method = "GET", body, headers = {}, auth = true } = {}) =>
  fetch(base + path, {
    method,
    headers: {
      ...(body && !headers["Content-Type"] ? { "Content-Type": "application/json" } : {}),
      ...(auth && cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body && (Buffer.isBuffer(body) ? body : JSON.stringify(body)),
  });
const patch = (id, p, extra) =>
  call(`/api/items/notes/${id}`, { method: "PATCH", body: { patch: p, ...extra } });

before(async () => {
  api = createApi({ APP_PASSWORD: "hunter2", DATA_DIR: dir });
  server = createServer((req, res) => void api.handle(req, res));
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(() => {
  api.close();
  server.close();
  rmSync(dir, { recursive: true });
});

test("refuses to start unprotected", () => {
  assert.throws(() => createApi({ DATA_DIR: dir }), /APP_PASSWORD/);
});

test("needs the password for everything but config", async () => {
  assert.equal((await call("/api/changes")).status, 401);
  assert.equal((await call("/files/x.png")).status, 401);
  assert.equal((await (await call("/config.json")).json()).signedIn, false);
  assert.equal((await call("/api/login", { method: "POST", body: { password: "no" } })).status, 401);
  const ok = await call("/api/login", { method: "POST", body: { password: "hunter2" } });
  assert.equal(ok.status, 200);
  cookie = ok.headers.get("set-cookie").split(";")[0];
  assert.equal((await (await call("/config.json")).json()).signedIn, true);
  const forged = cookie.replace(/=\d/, "=9");
  assert.equal((await call("/api/changes", { auth: false, headers: { Cookie: forged } })).status, 401);
});

test("merges patches and reports only what changed", async () => {
  await patch("a", { title: "One", updatedAt: "2026-01-01T00:00:00Z" });
  const { rev } = await (await patch("a", { summary: "S", updatedAt: "2026-01-02T00:00:00Z" })).json();
  await patch("b", { title: "Two" });
  const all = await (await call("/api/changes?since=0")).json();
  assert.deepEqual(all.items.map((i) => i.id), ["a", "b"]);
  assert.equal(all.items[0].doc.title, "One");
  assert.equal(all.items[0].doc.summary, "S");
  const later = await (await call(`/api/changes?since=${rev}`)).json();
  assert.deepEqual(later.items.map((i) => i.id), ["b"]);
});

test("a replayed edit never overwrites newer work", async () => {
  assert.equal((await patch("a", { title: "Old", updatedAt: "2025-01-01T00:00:00Z" }, { replay: true })).status, 409);
  assert.equal((await patch("a", { title: "New", updatedAt: "2026-02-01T00:00:00Z" }, { replay: true })).status, 200);
});

test("an edit resent after a lost reply is applied once", async () => {
  await patch("c", { title: "First", updatedAt: "2026-01-01T00:00:00Z" }, { writeId: "w1" });
  await patch("c", { title: "Second", updatedAt: "2026-01-02T00:00:00Z" }, { writeId: "w2" });
  const again = await patch("c", { title: "First", updatedAt: "2026-01-01T00:00:00Z" }, { writeId: "w1", replay: true });
  assert.deepEqual(await again.json(), { duplicate: true });
  const { items } = await (await call("/api/changes")).json();
  assert.equal(items.find((i) => i.id === "c").doc.title, "Second");
});

test("rejects unknown kinds and non-image uploads, serves images", async () => {
  assert.equal((await call("/api/items/users/a", { method: "PATCH", body: { patch: {} } })).status, 400);
  const svg = await call("/api/files", { method: "POST", body: Buffer.from("<svg/>"), headers: { "Content-Type": "image/svg+xml" } });
  assert.equal(svg.status, 415);
  const png = await call("/api/files", { method: "POST", body: Buffer.from([1, 2, 3]), headers: { "Content-Type": "image/png" } });
  const { url } = await png.json();
  const got = await call(url);
  assert.equal(got.headers.get("content-type"), "image/png");
  assert.deepEqual([...new Uint8Array(await got.arrayBuffer())], [1, 2, 3]);
});
