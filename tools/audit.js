// Serves the built site locally and runs Google Lighthouse (mobile + desktop).
// Usage: npm run audit            -> prints category scores and every failing audit
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import lighthouse from "lighthouse";
import * as chromeLauncher from "chrome-launcher";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8", ".pdf": "application/pdf", ".woff2": "font/woff2", ".json": "application/json" };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("not found"); }
  const type = TYPES[path.extname(f)] || "application/octet-stream";
  // compress text like Cloudflare does in production
  const zip = /text|javascript|json|xml|svg|css/.test(type) && /\bbr\b/.test(req.headers["accept-encoding"] || "");
  res.writeHead(200, { "content-type": type, "cache-control": "public, max-age=31536000", ...(zip ? { "content-encoding": "br" } : {}) });
  zip ? res.end(zlib.brotliCompressSync(fs.readFileSync(f))) : fs.createReadStream(f).pipe(res);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const chrome = await chromeLauncher.launch({
  chromePath: process.env.CHROME_PATH || "/opt/pw-browsers/chromium",
  chromeFlags: ["--headless=new", "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
});
const out = {};
for (const page of ["", "resume/"]) for (const form of ["mobile", "desktop"]) {
  const flags = { port: chrome.port, output: "json", logLevel: "error", onlyCategories: ["performance", "accessibility", "best-practices", "seo"] };
  const config = form === "desktop" ? (await import("lighthouse/core/config/desktop-config.js")).default : undefined;
  const { lhr } = await lighthouse(url + page, flags, config);
  const scores = Object.fromEntries(Object.values(lhr.categories).map(c => [c.id, Math.round(c.score * 100)]));
  const fails = Object.values(lhr.audits)
    .filter(a => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== "informative" && a.scoreDisplayMode !== "manual")
    .map(a => `  - [${a.score}] ${a.id}: ${a.title}${a.displayValue ? " (" + a.displayValue + ")" : ""}`);
  const m = lhr.audits;
  out[(page || "home") + " " + form] = scores;
  console.log(`\n=== /${page} ${form.toUpperCase()} ===`, JSON.stringify(scores));
  console.log(`  LCP ${m["largest-contentful-paint"]?.displayValue}  CLS ${m["cumulative-layout-shift"]?.displayValue}  TBT ${m["total-blocking-time"]?.displayValue}  FCP ${m["first-contentful-paint"]?.displayValue}`);
  console.log(fails.join("\n") || "  (no failing audits)");
}
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "audit-last.json"), JSON.stringify(out, null, 2));
await chrome.kill();
server.close();
