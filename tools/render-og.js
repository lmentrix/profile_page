// Renders og-image.png (1200x630), apple-touch-icon.png (180) and favicon-32.png from the templates.
// Usage: node tools/render-og.js   (needs Playwright with Chromium)
const { chromium } = require("playwright");
const path = require("path");
const root = path.resolve(__dirname, "..");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.goto("file://" + path.join(__dirname, "og-card.html"));
  await p.waitForSelector("body[data-ready]");
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.waitForTimeout(600);
  await p.screenshot({ path: path.join(root, "og-image.png") });
  for (const [size, name] of [[180, "apple-touch-icon.png"], [32, "favicon-32.png"]]) {
    const q = await b.newPage({ viewport: { width: size, height: size } });
    const svg = require("fs").readFileSync(path.join(root, "favicon.svg"), "utf8").replace("<svg ", `<svg width="${size}" height="${size}" style="display:block" `);
    await q.setContent(`<html><body style="margin:0;background:#05070a">${svg}</body></html>`);
    await q.waitForTimeout(200);
    await q.screenshot({ path: path.join(root, name) });
  }
  await b.close();
  console.log("rendered og-image.png, apple-touch-icon.png, favicon-32.png");
})();
