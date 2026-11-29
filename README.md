# Yifei Zhou · personal site

One-page sci-fi "case file" portfolio: a 3D point-cloud UFO that morphs and moves the camera through seven scenes, with ASCII and flat-graphic HUD layers.

## Files
- `page.html` — the editable source (styles, markup, script).
- `index.html` — the standalone page for hosting. Regenerate after editing: `bash build.sh`.
- `resume.pdf` — linked from the site.

## Edit your links
At the top of the `<script>` in `page.html`, change `CFG`:

```js
const CFG = {
  github:   "https://github.com/lmentrix",
  githubUser: "lmentrix",
  linkedin: "https://www.linkedin.com/in/YOUR-LINKEDIN-ID/",
  resume:   "resume.pdf"
};
```

Your LinkedIn public URL is shown at LinkedIn → Me → View profile → "Public profile & URL" (it looks like `linkedin.com/in/your-name`).

## Publish on GitHub Pages
Repo: `lmentrix/profile_page`. In the repo go to Settings → Pages → Build and deployment → Source: "Deploy from a branch", Branch: `main`, folder `/ (root)`, Save.
After a minute the site is live at `https://lmentrix.github.io/profile_page/`.

On GitHub Pages, the "Live index" panel also lists your latest public repositories automatically.

## Libraries
three.js r128 (cdnjs) and Lenis 1.1.13 (jsDelivr). Fonts: Syncopate, Manrope, JetBrains Mono (Google Fonts).
