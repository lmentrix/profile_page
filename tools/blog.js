// Builds the blog from Markdown.
//   blog/posts/<slug>.md   -> blog/<slug>/index.html   (images live next to it in blog/<slug>/)
//   blog/index.html, blog/feed.xml, plus blog entries in sitemap.xml and llms.txt
// Usage: SITE_URL=https://yifeizhou.com/ node blog.js   (run by build.sh)
//
// Post format: front matter between --- lines, then Markdown.
//   title, description (<=160 chars), date (YYYY-MM-DD), updated (optional), tags (comma list),
//   published (optional, YYYY-MM-DDTHH:MM, orders several posts on one day),
//   tldr (one or two sentences, shown first: the answer AI search quotes), image (optional hero file in blog/<slug>/)
// A "## FAQ" section with "### Question" headings becomes FAQPage structured data.
// ![alt](file.svg "caption") becomes a <figure> with a caption.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Marked } from "marked";
import hljs from "highlight.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = process.env.SITE_URL || "https://yifeizhou.com/";
const BLOG = path.join(root, "blog");
const SRC = path.join(BLOG, "posts");
const AUTHOR = { "@id": SITE + "#person" };

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const strip = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const slugify = s => strip(s).toLowerCase().replace(/[`'’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const longDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

function frontMatter(text, file) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(file + ": missing front matter");
  const meta = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, "$1");
  }
  for (const k of ["title", "description", "date", "tldr"]) if (!meta[k]) throw new Error(`${file}: front matter needs "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) throw new Error(file + ": date must be YYYY-MM-DD");
  if (meta.description.length > 165) throw new Error(file + ": description over 165 characters");
  meta.tags = (meta.tags || "").split(",").map(t => t.trim()).filter(Boolean);
  meta.updated = meta.updated || meta.date;
  return { meta, body: m[2] };
}

function svgSize(file) {
  if (!file.endsWith(".svg") || !fs.existsSync(file)) return null;
  const vb = fs.readFileSync(file, "utf8").match(/viewBox="[\d.\-]+ [\d.\-]+ ([\d.]+) ([\d.]+)"/);
  return vb ? [Math.round(+vb[1]), Math.round(+vb[2])] : null;
}

function render(post) {
  const toc = [];
  const used = new Set();
  const md = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        let id = slugify(html) || "section";
        while (used.has(id)) id += "-x";
        used.add(id);
        if (depth === 2) toc.push({ id, text: strip(html) });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${html}</h${depth}>\n`;
      },
      code({ text, lang }) {
        const [language, ...rest] = (lang || "").split(/\s+/);
        const name = rest.join(" ");
        const hl = language && hljs.getLanguage(language) ? hljs.highlight(text, { language }).value : esc(text);
        const label = name || language || "code";
        return `<figure class="code"><figcaption><span>${esc(label)}</span><button class="copy" type="button" aria-label="Copy code">Copy</button></figcaption><pre><code class="hljs language-${esc(language || "plaintext")}">${hl}</code></pre></figure>\n`;
      },
      image({ href, title, text }) {
        const size = svgSize(path.join(BLOG, post.slug, href));
        const dims = size ? ` width="${size[0]}" height="${size[1]}"` : "";
        const img = `<img src="${esc(href)}" alt="${esc(text)}"${dims} loading="lazy" decoding="async">`;
        return title ? `<figure class="fig">${img}<figcaption>${esc(title)}</figcaption></figure>` : img;
      },
      paragraph({ tokens }) {
        // a paragraph that is only a figure must not be wrapped in <p>
        const html = this.parser.parseInline(tokens);
        return html.startsWith("<figure") ? html + "\n" : `<p>${html}</p>\n`;
      },
      table(token) {
        // wrap tables so wide ones scroll on phones
        const head = token.header.map(c => `<th scope="col">${this.parser.parseInline(c.tokens)}</th>`).join("");
        const rows = token.rows.map(r => "<tr>" + r.map(c => `<td>${this.parser.parseInline(c.tokens)}</td>`).join("") + "</tr>").join("\n");
        return `<div class="table"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>\n`;
      }
    }
  });
  const html = md.parse(post.body);

  // FAQ: "### Question" + following paragraphs inside the "## FAQ" section
  const faq = [];
  const sec = post.body.split(/^## FAQ\s*$/m)[1];
  if (sec) {
    const part = sec.split(/^## /m)[0];
    for (const block of part.split(/^### /m).slice(1)) {
      const [q, ...a] = block.split("\n");
      const answer = a.join("\n").trim();
      if (q.trim() && answer) faq.push([q.trim(), strip(new Marked().parseInline(answer.replace(/\n+/g, " ")))]);
    }
  }
  const words = strip(html).split(/\s+/).filter(Boolean).length;
  return { html, toc, faq, words, minutes: Math.max(1, Math.round(words / 220)) };
}

function head({ title, description, url, image, type, jsonld, extra = "" }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="author" content="Yifei Zhou">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#05070a">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="Yifei Zhou — Blog" href="${SITE}blog/feed.xml">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Yifei Zhou">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="en_CA">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${image}">
${extra}<link rel="preload" href="/fonts/syncopate-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/fonts/fonts.css">
<link rel="stylesheet" href="/blog/blog.css">
<script type="application/ld+json">
${JSON.stringify(jsonld, null, 1)}
</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<nav class="bar" aria-label="Site" data-nosnippet>
  <a href="/">← Yifei Zhou · Case file YZ-01</a>
  <span><a href="/blog/">Field notes</a> · <a href="/resume/">Resume</a></span>
</nav>
`;
}

const foot = `<footer data-nosnippet>
  <span>© Yifei Zhou · Burnaby, BC</span>
  <span><a href="/blog/feed.xml">RSS</a> · <a href="https://github.com/lmentrix" rel="me">GitHub</a> · <a href="https://www.linkedin.com/in/yifei-zhou-b4b707184/" rel="me">LinkedIn</a></span>
</footer>
<script>
document.querySelectorAll("button.copy").forEach(b => b.addEventListener("click", () => {
  const code = b.closest("figure").querySelector("code").innerText;
  navigator.clipboard.writeText(code).then(() => { b.textContent = "Copied"; setTimeout(() => b.textContent = "Copy", 1400); });
}));
</script>
</body>
</html>
`;

// ---------- load posts ----------
if (!fs.existsSync(SRC)) { console.log("blog: no posts"); process.exit(0); }
const posts = fs.readdirSync(SRC).filter(f => f.endsWith(".md")).map(f => {
  const { meta, body } = frontMatter(fs.readFileSync(path.join(SRC, f), "utf8"), f);
  const slug = f.replace(/\.md$/, "");
  const url = `${SITE}blog/${slug}/`;
  const ogFile = path.join(BLOG, slug, "og.png");
  const image = fs.existsSync(ogFile) ? url + "og.png" : SITE + "og-image.png";
  return { ...meta, slug, url, image, body };
}).sort((a, b) => (b.published || b.date).localeCompare(a.published || a.date) || a.slug.localeCompare(b.slug));

const person = {
  "@type": "Person", "@id": SITE + "#person", name: "Yifei Zhou", url: SITE,
  sameAs: ["https://github.com/lmentrix", "https://www.linkedin.com/in/yifei-zhou-b4b707184/"]
};

// ---------- post pages ----------
posts.forEach((p, i) => {
  const r = render(p);
  Object.assign(p, { words: r.words, minutes: r.minutes, faq: r.faq });
  const newer = posts[i - 1], older = posts[i + 1];
  const graph = [
    {
      "@type": "TechArticle", "@id": p.url + "#article", headline: p.title, description: p.description,
      abstract: p.tldr, url: p.url, mainEntityOfPage: p.url, image: p.image,
      datePublished: p.date, dateModified: p.updated, author: AUTHOR, publisher: AUTHOR,
      keywords: p.tags.join(", "), wordCount: r.words, inLanguage: "en",
      isPartOf: { "@id": SITE + "blog/#blog" }
    },
    {
      "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Yifei Zhou", item: SITE },
        { "@type": "ListItem", position: 2, name: "Field notes", item: SITE + "blog/" },
        { "@type": "ListItem", position: 3, name: p.title, item: p.url }
      ]
    },
    person
  ];
  if (r.faq.length) graph.push({
    "@type": "FAQPage", "@id": p.url + "#faq",
    mainEntity: r.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } }))
  });
  const extra = `<meta property="article:published_time" content="${p.date}">\n<meta property="article:modified_time" content="${p.updated}">\n<meta property="article:author" content="${SITE}">\n` +
    p.tags.map(t => `<meta property="article:tag" content="${esc(t)}">\n`).join("");
  const toc = r.toc.length > 2 ? `<nav class="toc" aria-label="On this page"><p>On this page</p><ol>${r.toc.map(t => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}</ol></nav>` : "";
  const out = head({ title: `${p.title} | Yifei Zhou`, description: p.description, url: p.url, image: p.image, type: "article", jsonld: { "@context": "https://schema.org", "@graph": graph }, extra }) + `<main id="main">
<article class="post">
  <header class="post-head">
    <p class="eyebrow"><a href="/blog/">Field notes</a> · ${p.tags.map(esc).join(" · ")}</p>
    <h1>${esc(p.title)}</h1>
    <p class="meta">By <a href="/" rel="author">Yifei Zhou</a> · <time datetime="${p.date}">${longDate(p.date)}</time>${p.updated !== p.date ? ` · updated <time datetime="${p.updated}">${longDate(p.updated)}</time>` : ""} · ${r.minutes} min read</p>
    <aside class="tldr" aria-label="Short answer"><strong>TL;DR</strong> ${esc(p.tldr)}</aside>
  </header>
  ${toc}
  <div class="prose">
${r.html}
  </div>
  <section class="author" aria-label="About the author">
    <p><strong>Yifei Zhou</strong> is a Simon Fraser University economics graduate in Burnaby, BC, who builds iOS and web apps and AI automation. More on the <a href="/">case file</a> or <a href="https://github.com/lmentrix" rel="me">GitHub</a>.</p>
  </section>
  <nav class="pager" aria-label="More posts">
    ${older ? `<a href="/blog/${older.slug}/"><span>← Older</span>${esc(older.title)}</a>` : "<span></span>"}
    ${newer ? `<a class="next" href="/blog/${newer.slug}/"><span>Newer →</span>${esc(newer.title)}</a>` : "<span></span>"}
  </nav>
</article>
</main>
` + foot;
  fs.mkdirSync(path.join(BLOG, p.slug), { recursive: true });
  fs.writeFileSync(path.join(BLOG, p.slug, "index.html"), out);
});

// ---------- index ----------
const blogUrl = SITE + "blog/";
const indexLd = {
  "@context": "https://schema.org", "@graph": [
    {
      "@type": "Blog", "@id": blogUrl + "#blog", url: blogUrl, name: "Yifei Zhou — Field notes",
      description: "Practical notes on SwiftUI, iOS, web development, Python and AI automation by Yifei Zhou.",
      author: AUTHOR, publisher: AUTHOR, inLanguage: "en", isPartOf: { "@id": SITE + "#website" },
      blogPost: posts.map(p => ({ "@type": "TechArticle", "@id": p.url + "#article", headline: p.title, url: p.url, datePublished: p.date, dateModified: p.updated, author: AUTHOR }))
    },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Yifei Zhou", item: SITE },
      { "@type": "ListItem", position: 2, name: "Field notes", item: blogUrl }] },
    person
  ]
};
const list = posts.map(p => `  <li>
    <a href="/blog/${p.slug}/">
      <span class="when"><time datetime="${p.date}">${longDate(p.date)}</time> · ${p.minutes} min</span>
      <strong>${esc(p.title)}</strong>
      <small>${esc(p.description)}</small>
      <span class="tags">${p.tags.map(esc).join(" · ")}</span>
    </a>
  </li>`).join("\n");
fs.writeFileSync(path.join(BLOG, "index.html"),
  head({ title: "Field notes — SwiftUI, iOS, Web & AI Automation | Yifei Zhou", description: "Practical, code-first notes on SwiftUI, iOS, web development, Python and AI automation by Yifei Zhou. A new post most days.", url: blogUrl, image: SITE + "og-image.png", type: "website", jsonld: indexLd }) +
  `<main id="main" class="index">
<header class="post-head">
  <p class="eyebrow">Case file YZ-01 · Appendix</p>
  <h1>Field notes</h1>
  <p class="meta">Practical, code-first notes on SwiftUI, iOS, web development, Python and AI automation, written by Yifei Zhou. Every post opens with the short answer, then the working code.</p>
</header>
<ol class="posts" reversed>
${list}
</ol>
</main>
` + foot);

// ---------- RSS ----------
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>Yifei Zhou — Field notes</title>
  <link>${blogUrl}</link>
  <atom:link href="${blogUrl}feed.xml" rel="self" type="application/rss+xml"/>
  <description>Practical notes on SwiftUI, iOS, web development, Python and AI automation.</description>
  <language>en</language>
${posts.slice(0, 30).map(p => `  <item>
    <title>${esc(p.title)}</title>
    <link>${p.url}</link>
    <guid isPermaLink="true">${p.url}</guid>
    <pubDate>${new Date(p.date + "T16:00:00Z").toUTCString()}</pubDate>
    <description>${esc(p.tldr)}</description>
${p.tags.map(t => `    <category>${esc(t)}</category>`).join("\n")}
  </item>`).join("\n")}
</channel>
</rss>
`;
fs.writeFileSync(path.join(BLOG, "feed.xml"), rss);

// ---------- sitemap + llms.txt ----------
const smFile = path.join(root, "sitemap.xml");
let sm = fs.readFileSync(smFile, "utf8").replace(/\s*<url>\s*<loc>[^<]*\/blog\/[\s\S]*?<\/url>/g, "");
const latest = posts.length ? posts.map(p => p.updated).sort().pop() : null;
const smEntries = [
  latest && `  <url>\n    <loc>${blogUrl}</loc>\n    <lastmod>${latest}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>`,
  ...posts.map(p => `  <url>\n    <loc>${p.url}</loc>\n    <lastmod>${p.updated}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`)
].filter(Boolean).join("\n");
sm = sm.replace("</urlset>", smEntries + "\n</urlset>");
fs.writeFileSync(smFile, sm);

const llmsFile = path.join(root, "llms.txt");
let llms = fs.readFileSync(llmsFile, "utf8").replace(/## Blog[\s\S]*?(?=## Sources)/, "");
const llmsBlog = `## Blog\nField notes by Yifei Zhou: practical, code-first articles. Feed: ${blogUrl}feed.xml\n\n` +
  posts.map(p => `- [${p.title}](${p.url}) (${p.date}): ${p.tldr}`).join("\n") + "\n\n";
llms = llms.replace("## Sources", llmsBlog + "## Sources").replace(/(## Sources\n)/, `$1- [Blog](${blogUrl}): field notes on SwiftUI, iOS, web and AI automation\n`);
llms = llms.replace(/(- \[Blog\]\([^)]*\)[^\n]*\n)(- \[Blog\][^\n]*\n)+/, "$1");
fs.writeFileSync(llmsFile, llms);

console.log(`blog: ${posts.length} post(s) -> blog/, feed.xml, sitemap.xml, llms.txt`);
