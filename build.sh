#!/usr/bin/env bash
# Wraps page.html (the editable source) into a standalone index.html for any static host.
cd "$(dirname "$0")"
{
  printf '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
  printf '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
  cat page.html
  printf '\n</html>\n'
} > index.html
echo "built index.html"
