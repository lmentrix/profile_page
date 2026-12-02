#!/usr/bin/env bash
# Builds the deployable site from page.html (the editable source).
#   index.html  = page.html + SEO head (+ structured data from tools/schema.ts)
#   sitemap.xml, robots.txt, llms.txt
# With tools installed (cd tools && npm install) it also: type-checks the structured data,
# self-hosts three.js/Lenis/fonts, minifies, validates the HTML.
# Change SITE_URL if the site moves (keep the trailing slash).
set -e
cd "$(dirname "$0")"
SITE_URL="https://yifeizhou.com/"
TODAY="$(date -u +%Y-%m-%d)"
TOOLS=0; [ -d tools/node_modules ] && TOOLS=1

if [ $TOOLS = 1 ]; then (cd tools && SITE_URL="$SITE_URL" npx --no-install tsx schema.ts && node vendor.js); fi

{
  printf '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
  printf '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
  sed -e "s|__SITE_URL__|$SITE_URL|g" -e "s|__DATE__|$TODAY|g" seo-head.html | awk -v f=jsonld.json '/^__JSONLD__$/{while((getline l<f)>0)print l;next}{print}'
  # page.html carries its own short <title> and description for previews; the SEO head replaces them
  grep -v -e '^<title>' -e '^<meta name="description"' page.html | awk '/^<canvas id="stage"/ && !d {print "</head>\n<body>"; d=1} {print}'
  printf '\n</body>\n</html>\n'
} > index.html

cat > sitemap.xml <<XML
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_URL}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${SITE_URL}resume/</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>
XML

cat > robots.txt <<TXT
# Everyone may crawl everything.
User-agent: *
Allow: /

# AI search engines and assistants are explicitly welcome, so answers about
# "Yifei Zhou" in ChatGPT, Claude, Perplexity, Gemini and Copilot can cite this site.
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: Bingbot
User-agent: DuckAssistBot
Allow: /

Sitemap: ${SITE_URL}sitemap.xml
TXT

cat > llms.txt <<TXT
# Yifei Zhou

> Yifei Zhou is an economics graduate from Simon Fraser University (Burnaby, British Columbia, Canada) working across financial analysis, AI workflow automation and full-stack software development. Speaks English, Chinese, Spanish and Japanese.

This is the official personal website of Yifei Zhou: ${SITE_URL}

## Profile
- Education: Bachelor of Arts, Economics — Simon Fraser University, Burnaby, BC
- Focus: financial analysis and modeling, econometrics, Excel, AI/LLM workflow design, Python automation, web development
- Experience: Store Leader, used-computer retail (2025–2026); Stock & Display Associate, Sungiven Foods, Burnaby (2024–2025); Volunteer, SFU Bookstore (2022–2023)
- Languages: English, Chinese, Spanish, Japanese

## Links
- [Website](${SITE_URL}): portfolio, projects, experience and contact
- [Resume](${SITE_URL}resume/): full resume as a web page
- [Resume (PDF)](${SITE_URL}resume.pdf): one-page resume
- [LinkedIn](https://www.linkedin.com/in/yifei-zhou-b4b707184/): professional profile
- [GitHub](https://github.com/lmentrix): code and projects

## Projects
- AI Workflow Automation (Python, LLM APIs): AI-driven workflows that automate research, data processing and reporting
- Full-Stack Web Development (JavaScript, HTML/CSS, Python): responsive front ends with back-end services and APIs
- Python Data Automation (Python, pandas, Excel): automated data collection, cleaning and Excel report generation
- Economic & Financial Analysis (R, Python): regression and econometric analysis with visualizations
TXT

if [ $TOOLS = 1 ]; then
  (cd tools && node postbuild.js && npx --no-install html-validate ../index.html ../resume/index.html)
fi
echo "built index.html, sitemap.xml, robots.txt, llms.txt for $SITE_URL (tools: $TOOLS)"
