// Production pass on index.html:
//  - point CDN scripts and Google Fonts at the self-hosted copies, preload the hero fonts
//  - minify the inline <style> and <script> with esbuild
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = path.join(root, "index.html");
let html = fs.readFileSync(file, "utf8");
const before = html.length;

html = html
  .replace(/<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/three\.js\/r128\/three\.min\.js" defer><\/script>/, '<script src="vendor/three.min.js" defer></script>')
  .replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/lenis@1\.1\.13\/dist\/lenis\.min\.js" defer><\/script>/, '<script src="vendor/lenis.min.js" defer></script>')
  .replace(/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\n?/, "")
  .replace(/<link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin>\n?/, "")
  .replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2[^"]*">/,
    '<link rel="preload" href="fonts/syncopate-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>\n' +
    '<link rel="preload" href="fonts/manrope-latin-300-normal.woff2" as="font" type="font/woff2" crossorigin>\n' +
    '<link rel="stylesheet" href="fonts/fonts.css">');

if (/cdnjs\.cloudflare|cdn\.jsdelivr|fonts\.googleapis/.test(html)) throw new Error("a third-party URL was not rewritten");

// minify inline CSS and JS (skip JSON-LD and external scripts)
html = html.replace(/<style>([\s\S]*?)<\/style>/g, (_, css) => `<style>${transformSync(css, { loader: "css", minify: true }).code.trim()}</style>`);
html = html.replace(/<script>([\s\S]*?)<\/script>/g, (_, js) => `<script>${transformSync(js, { loader: "js", minify: true, target: "es2019" }).code.trim()}</script>`);

// the visible transcript must say exactly what the FAQ structured data says
const faq = JSON.parse(fs.readFileSync(path.join(root, "tools/faq.json"), "utf8"));
const plain = html.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'");
for (const [q, a] of faq) if (!plain.includes(q) || !plain.includes(a)) throw new Error("transcript out of sync with FAQ data: " + q);

fs.writeFileSync(file, html);
console.log(`postbuild: index.html ${before} -> ${html.length} bytes, self-hosted assets wired`);
