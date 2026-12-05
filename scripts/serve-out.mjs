// Minimal static server for the exported site (used by Playwright). No deps.
// Mirrors GitHub Pages: /path/ serves /path/index.html, unknown paths get 404.html.
// Usage: node scripts/serve-out.mjs [port] [basePath]
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const port = Number(process.argv[2] ?? 4321);
const basePath = process.argv[3] ?? "";
const root = join(process.cwd(), "out");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

async function resolveFile(urlPath) {
  const safe = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, "");
  let file = join(root, safe);
  try {
    const s = await stat(file);
    if (s.isDirectory()) file = join(file, "index.html");
    await stat(file);
    return file;
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  let path = new URL(req.url ?? "/", "http://x").pathname;
  if (basePath) {
    if (!path.startsWith(basePath)) {
      res.writeHead(404).end("Not found");
      return;
    }
    path = path.slice(basePath.length) || "/";
  }
  // GitHub Pages redirects /dir to /dir/
  const file = await resolveFile(path);
  if (!file && !path.endsWith("/") && !extname(path) && (await resolveFile(`${path}/`))) {
    res.writeHead(301, { Location: `${basePath}${path}/` }).end();
    return;
  }
  const target = file ?? join(root, "404.html");
  try {
    const body = await readFile(target);
    res.writeHead(file ? 200 : 404, { "Content-Type": types[extname(target)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(500).end("Server error");
  }
}).listen(port, () => console.log(`Serving out/ at http://localhost:${port}${basePath}/`));
