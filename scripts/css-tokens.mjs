/**
 * The app's CSS tokens, as the scanner reads them: its global stylesheet with the repo's own stylesheets it imports
 * (@import "./design-system/tokens.css") in place, as the browser reads them, and every variable on :root, also when
 * :root is one of a list (":root, [data-theme=x]"). The first value of a name wins.
 */
import fs from "node:fs"
import path from "node:path"

export function readCss(file, seen = new Set()) {
  if (!file || seen.has(file) || !fs.existsSync(file)) return ""
  seen.add(file)
  return fs.readFileSync(file, "utf8").replace(/@import\s+(?:url\()?["'](\.{1,2}\/[^"']+\.css)["']\)?[^;]*;/g, (_, rel) => readCss(path.resolve(path.dirname(file), rel), seen))
}

export function rootTokens(css) {
  const tokens = []
  for (const [, , body] of css.matchAll(/(?:^|[}\n])\s*((?:[^{}]*,\s*)?:root(?:\s*,[^{}]*)?)\s*{([\s\S]*?)}/g))
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) if (!tokens.some((t) => t.name === name)) tokens.push({ name, value: value.trim() })
  return tokens
}
