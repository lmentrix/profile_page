// Copies third-party runtime files into the site so it loads with zero third-party requests:
//   vendor/three.min.js, vendor/lenis.min.js, fonts/*.woff2 + fonts/fonts.css (latin subsets only)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const nm = p => path.join(here, "node_modules", p);
const mk = d => fs.mkdirSync(path.join(root, d), { recursive: true });

mk("vendor"); mk("fonts");
fs.copyFileSync(nm("three/build/three.min.js"), path.join(root, "vendor/three.min.js"));
fs.copyFileSync(nm("lenis/dist/lenis.min.js"), path.join(root, "vendor/lenis.min.js"));

// family name -> [fontsource package, weights]
const FONTS = {
  "Syncopate": ["syncopate", [400, 700]],
  "Manrope": ["manrope", [300, 400, 500, 600]],
  "JetBrains Mono": ["jetbrains-mono", [300, 400, 500]],
  "Special Elite": ["special-elite", [400]],
  "Courier Prime": ["courier-prime", [400, 700]]
};
// Basic Latin + Latin-1 + common punctuation/arrows used on the page; CJK falls back to system fonts.
const RANGE = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
let css = "/* Self-hosted fonts (from @fontsource, SIL Open Font License) */\n";
for (const [family, [pkg, weights]] of Object.entries(FONTS)) {
  for (const w of weights) {
    const file = `${pkg}-latin-${w}-normal.woff2`;
    fs.copyFileSync(nm(`@fontsource/${pkg}/files/${file}`), path.join(root, "fonts", file));
    css += `@font-face{font-family:"${family}";font-style:normal;font-weight:${w};font-display:swap;src:url(${file}) format("woff2");unicode-range:${RANGE}}\n`;
  }
}
fs.writeFileSync(path.join(root, "fonts/fonts.css"), css);
console.log("vendored three.js, lenis and", Object.values(FONTS).reduce((n, [, w]) => n + w.length, 0), "font files");
