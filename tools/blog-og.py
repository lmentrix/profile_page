"""Renders a 1200x630 share card (blog/<slug>/og.png) for each post that lacks one.
Usage: python3 tools/blog-og.py   (needs Python Playwright with Chromium), then bash build.sh
"""
import html, pathlib, re
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
fonts = (root / "fonts").as_uri()

def meta(md):
    fm = re.match(r"^---\n(.*?)\n---\n", md, re.S).group(1)
    d = {}
    for line in fm.splitlines():
        k, _, v = line.partition(":")
        d[k.strip()] = v.strip().strip('"')
    return d

CARD = """<!doctype html><html><head><style>
@font-face{{font-family:Syncopate;src:url({f}/syncopate-latin-700-normal.woff2);font-weight:700}}
@font-face{{font-family:JBM;src:url({f}/jetbrains-mono-latin-400-normal.woff2)}}
@font-face{{font-family:Courier Prime;src:url({f}/courier-prime-latin-700-normal.woff2);font-weight:700}}
body{{margin:0;width:1200px;height:630px;background:#05070a;color:#e6ecf1;font-family:JBM,monospace;overflow:hidden;position:relative}}
.g{{position:absolute;inset:0;background-image:linear-gradient(rgba(159,220,255,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(159,220,255,.06) 1px,transparent 1px);background-size:40px 40px}}
.f{{position:absolute;inset:36px;border:1px solid rgba(176,206,230,.22);padding:56px 60px;display:flex;flex-direction:column}}
.e{{font-size:18px;letter-spacing:.24em;text-transform:uppercase;color:#f45d50}}
h1{{font-family:'Courier Prime',monospace;font-weight:700;font-size:{size}px;line-height:1.12;margin:34px 0 0;max-width:1000px}}
.t{{margin-top:auto;display:flex;justify-content:space-between;font-size:20px;color:#8a97a3;letter-spacing:.08em}}
.t b{{color:#9fdcff;font-weight:400}}
.s{{position:absolute;right:70px;top:70px;font-family:Syncopate;font-weight:700;font-size:20px;letter-spacing:.1em;color:#f45d50;border:3px double #f45d50;padding:8px 14px 6px;transform:rotate(-6deg);opacity:.85}}
</style></head><body><div class="g"></div><div class="f">
<div class="e">Field notes · {tags}</div><h1>{title}</h1>
<div class="t"><span><b>yifeizhou.com</b>/blog</span><span>Yifei Zhou · {date}</span></div></div>
<div class="s">Declassified</div></body></html>"""

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1200, "height": 630})
    for md in sorted((root / "blog/posts").glob("*.md")):
        out = root / "blog" / md.stem / "og.png"
        if out.exists():
            continue
        m = meta(md.read_text())
        title = m["title"]
        size = 58 if len(title) < 60 else 48 if len(title) < 90 else 40
        tags = " · ".join(t.strip() for t in m.get("tags", "").split(",")[:3])
        page.set_content(CARD.format(f=fonts, size=size, title=html.escape(title), tags=html.escape(tags), date=m["date"]))
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(300)
        out.parent.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(out))
        print("rendered", out.relative_to(root))
    b.close()
