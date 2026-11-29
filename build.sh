#!/usr/bin/env bash
# Builds the deployable site from page.html (the editable source):
#   index.html  = page.html + SEO head (title, meta, structured data)
#   sitemap.xml, robots.txt
# Change SITE_URL if the site moves to another address (keep the trailing slash).
set -e
cd "$(dirname "$0")"
SITE_URL="https://profile-page.synaptik.workers.dev/"
TODAY="$(date -u +%Y-%m-%d)"

{
  printf '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
  printf '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
  sed -e "s|__SITE_URL__|$SITE_URL|g" -e "s|__DATE__|$TODAY|g" seo-head.html
  # page.html carries its own short <title> and description for previews; the SEO head replaces them
  grep -v -e '^<title>' -e '^<meta name="description"' page.html
  printf '\n</html>\n'
} > index.html

cat > sitemap.xml <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_URL}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
EOF

cat > robots.txt <<EOF
User-agent: *
Allow: /

Sitemap: ${SITE_URL}sitemap.xml
EOF

echo "built index.html, sitemap.xml, robots.txt for $SITE_URL"
