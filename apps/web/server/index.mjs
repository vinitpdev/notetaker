/** Production server: the API plus the built single-page app. */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createApi } from "./api.mjs";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "../dist");
const PORT = Number(process.env.PORT) || 8080;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://openrouter.ai https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join("; ");

let api;
try {
  api = await createApi(process.env);
} catch (error) {
  console.error(`\n${error.message}\n`);
  process.exit(1);
}

async function serveStatic(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
  let path;
  try {
    path = normalize(decodeURIComponent(new URL(req.url, "http://localhost").pathname));
  } catch {
    return res.writeHead(400).end();
  }
  let file = join(DIST, path);
  let info = file.startsWith(DIST) ? await stat(file).catch(() => null) : null;
  if (!info?.isFile()) {
    // A missing asset is a real 404; anything else is the app.
    if (path.startsWith("/assets/")) return res.writeHead(404).end();
    file = join(DIST, "index.html");
    info = await stat(file).catch(() => null);
    if (!info) return res.writeHead(500).end("Run the build first.");
  }
  res.writeHead(200, {
    "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
    "Content-Length": info.size,
    "Cache-Control": path.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "no-cache",
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
  if (req.method === "HEAD") return res.end();
  createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
  try {
    if (!(await api.handle(req, res))) await serveStatic(req, res);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});
server.listen(PORT, () => {
  console.log(`My Notes is running on port ${PORT} (${api.storage} storage)`);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close();
    setTimeout(() => process.exit(0), 5000).unref();
    void api.close().finally(() => process.exit(0));
  });
}
