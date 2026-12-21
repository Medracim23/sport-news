#!/usr/bin/env node
/**
 * خادم محلي بسيط (بدون أي حزم خارجية) لعرض النسخة الثابتة المبنية في مجلد out/
 * لعرض الموقع كما يراه القارئ وGoogle تماماً.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const portIdx = args.findIndex((a) => a === "-p" || a === "--port" || a.startsWith("--port="));
const portArg = portIdx >= 0 ? args[portIdx].split("=")[1] || args[portIdx + 1] : null;
const port = Number(process.env.PORT || portArg || 3000) || 3000;

const outDir = path.join(process.cwd(), "out");

if (!fs.existsSync(outDir)) {
  console.error('مجلد out/ غير موجود! شغّل "npm run build" أولاً ثم "npm run start".');
  process.exit(1);
}

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const safeRel = path.normalize(decoded).replace(/^(\.\.[\\/])+/, "");
  const base = path.join(outDir, safeRel);
  if (!base.startsWith(outDir)) return null;

  const candidates = [
    base,
    path.join(base, "index.html"),
    `${base}.html`,
  ];

  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch {
      // ignore
    }
  }
  return null;
}

const server = http.createServer((req, res) => {
  const filePath = resolveFile(req.url || "/");
  if (filePath) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mime[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  const notFoundFile = path.join(outDir, "404.html");
  if (fs.existsSync(notFoundFile)) {
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    fs.createReadStream(notFoundFile).pipe(res);
  } else {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404 Not Found");
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`الموقع يعمل الآن على http://0.0.0.0:${port}`);
});
