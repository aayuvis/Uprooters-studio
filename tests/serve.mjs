import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" }, root = process.cwd(), base = "/Uprooters-studio/";
createServer(async (q, r) => {
  const p = decodeURIComponent(new URL(q.url, "http://x").pathname), f = normalize(join(root, p.slice(base.length) || "index.html"));
  try { if (!p.startsWith(base) || !f.startsWith(root)) throw 0; const b = await readFile(f); r.writeHead(200, { "content-type": T[extname(f)] ?? "application/octet-stream" }).end(b); } catch { r.writeHead(404).end(); }
}).listen(3188);
