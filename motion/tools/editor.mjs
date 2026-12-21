// node tools/editor.mjs <film dir> [port]: the film with its graph editor, in a browser.
// Drag keys and bezier handles, change springs, hear it against the recordings. Save writes score.edits.json
// next to score.js; the renderer uses it on top of the score, and deleting the file undoes everything.
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, relative, resolve } from "node:path";
import { ROOT } from "./host.mjs";
const dir = resolve(process.argv[2] ?? "films/freedom"), port = Number(process.argv[3] ?? 4800), base = "/" + relative(ROOT, dir).replaceAll("\\", "/");
if (base.startsWith("/..")) throw new Error("the film must be inside " + ROOT);
const TYPE = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html; charset=utf-8", ".json": "application/json", ".wav": "audio/wav", ".ttf": "font/ttf" };
createServer((q, r) => {
  const url = decodeURIComponent(new URL(q.url, "http://x").pathname), edits = resolve(dir, "score.edits.json");
  if (url === "/edits" && q.method === "POST") {
    if (q.headers["content-type"] !== "application/json") return r.writeHead(415).end(); // keeps other sites from posting here
    let b = ""; q.on("data", (d) => (b += d)).on("end", () => { try { const v = JSON.parse(b); writeFileSync(edits, JSON.stringify(v, null, 1)); r.end("saved"); } catch (e) { r.writeHead(400).end(String(e)); } }); return;
  }
  if (url === "/edits") return r.writeHead(200, { "content-type": "application/json" }).end(existsSync(edits) ? readFileSync(edits) : "{}");
  if (url === "/film") return r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ base }));
  const f = resolve(ROOT, "." + (url === "/" ? "/tools/editor.html" : url));
  if (!f.startsWith(ROOT + "/") || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": TYPE[extname(f)] ?? "application/octet-stream", "content-length": statSync(f).size, "cache-control": "no-store" }); createReadStream(f).pipe(r);
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
