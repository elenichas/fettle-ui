/**
 * The agent writes the app's way: colours from the theme's tokens, sizes from its scales. What it writes is checked
 * here before it is kept, so "fix the contrast following the theme" can never make the card neon pink: a colour or
 * size the code did not already have, and the theme does not name, is refused with the tokens it could use instead.
 */

const UTIL = "(?:bg|text|border(?:-[trblxy])?|ring|ring-offset|fill|stroke|from|via|to|outline|decoration|shadow|accent|caret|divide|placeholder)"
const PALETTE = "(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)"
const SIZE_UTIL = "(?:text|p[trblxy]?|m[trblxy]?|w|h|min-w|min-h|max-w|max-h|size|gap(?:-[xy])?|rounded(?:-[trbl]{1,2})?|leading|tracking|top|left|right|bottom|inset)"

/** Colours and sizes in code that come from neither the theme nor its scales: literal colours, palette colours, values in brackets. */
export function offTheme(code: string, tokens: string[]): string[] {
  const known = new Set(tokens)
  const found: string[] = []
  for (const m of code.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\([^)]*\)/g)) found.push(m[0])
  for (const m of code.matchAll(new RegExp(`(?<![\\w-])${UTIL}-(${PALETTE}-\\d{2,3})(?:/\\d+)?(?![\\w-])`, "g"))) if (!known.has(m[1])) found.push(m[0])
  for (const m of code.matchAll(new RegExp(`(?<![\\w-])${UTIL}-\\[[^\\]]+\\]`, "g"))) found.push(m[0])
  for (const m of code.matchAll(new RegExp(`(?<![\\w-])${SIZE_UTIL}-\\[-?\\d+(?:\\.\\d+)?(?:px|rem|em)\\]`, "g"))) found.push(m[0])
  return found
}

/** What the new code adds that is off the theme: each value counted, so the ones the code already had stay allowed. */
export function newOffTheme(before: string, after: string, tokens: string[]): string[] {
  const had = new Map<string, number>()
  for (const x of offTheme(before, tokens)) had.set(x, (had.get(x) ?? 0) + 1)
  const out: string[] = []
  for (const x of offTheme(after, tokens)) {
    const n = had.get(x) ?? 0
    if (n > 0) had.set(x, n - 1)
    else out.push(x)
  }
  return [...new Set(out)]
}

const COLOUR_PROPS = /^(color|background|background-color|backgroundColor|border-color|borderColor|border(-(top|right|bottom|left))?-color|fill|stroke|outline-color|outlineColor|text-decoration-color|caret-color|accent-color)$/i

/** A colour an edit action sets that is not the theme's: why, or null. */
export function offThemeStyle(prop: string, value: string, tokens: Array<{ name: string; value: string }>): string | null {
  if (!COLOUR_PROPS.test(prop)) return null
  const v = value.trim().toLowerCase()
  // (white and black are every theme's: the app's own code writes text-white and bg-black)
  if (/^(transparent|currentcolor|inherit|initial|unset|white|black|#fff|#ffffff|#000|#000000)$/.test(v)) return null
  const names = new Set(tokens.map((t) => t.name))
  const vars = [...v.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1])
  if (vars.length && vars.every((n) => names.has(n))) return null
  if (names.has(v) || tokens.some((t) => t.value.toLowerCase() === v)) return null
  return `${prop}: ${value} is not one of the theme's colours`
}
