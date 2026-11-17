/**
 * The theme's colours for the Editor, and whether a colour is one of them.
 *
 * A theme colour is often another variable (`muted-foreground: var(--ink-3)`, `background: var(--chalk)`). Those
 * variables live in the component's frame, not in the canvas, so each is followed to the colour it ends at before it
 * is shown or compared. Two names for the same colour (ink, obsidian) are one swatch.
 */

export type ThemeColour = {
  /** The name the swatch sets (the first one listed for the role). */
  name: string
  /** Every listed name with this colour. */
  names: string[]
  /** What an edit writes: the variable, so the edit stays a theme colour. */
  css: string
  /** The colour itself, for showing it. */
  value: string
  hex: string | null
}

/** Follow var(--x) (and var(--x, fallback)) through the tokens to a colour; null for one that never ends in a colour. */
export function resolveToken(value: string | undefined, tokens: Map<string, string>, depth = 0): string | null {
  if (!value || depth > 8) return null
  const m = value.trim().match(/^var\(\s*--([\w-]+)\s*(?:,\s*(.+))?\)$/)
  if (!m) return value.trim()
  const next = tokens.get(m[1])
  return resolveToken(next ?? m[2], tokens, depth + 1)
}

/** The theme colours for a role (text, surface, border), resolved, one per colour. */
export function themeColours(names: string[], tokens: Map<string, string>, hexOf: (css: string) => string | null): ThemeColour[] {
  const out: ThemeColour[] = []
  for (const name of names) {
    const value = name === "white" ? "#ffffff" : resolveToken(tokens.has(name) ? `var(--${name})` : undefined, tokens)
    if (!value) continue
    const hex = hexOf(value)
    const same = hex ? out.find((c) => c.hex === hex) : undefined
    if (same) same.names.push(name)
    else out.push({ name, names: [name], css: name === "white" ? "white" : `var(--${name})`, value, hex })
  }
  return out
}

/**
 * What a colour is, for saying it plainly:
 * - theme: one of the theme's colours (by the name it was set with, or found by its value)
 * - custom: any other colour; `same` is the theme colour it happens to equal (so it can be set as that theme colour)
 * - none: transparent
 * `edited`: it is your edit, not the component's own.
 */
export type ColourState = { kind: "theme" | "custom" | "none"; name?: string; hex: string | null; edited: boolean; same?: ThemeColour }

export function colourState(edited: string | undefined, computedHex: string | null, colours: ThemeColour[], hexOf: (css: string) => string | null): ColourState {
  if (edited !== undefined) {
    const v = edited.trim()
    if (v === "transparent" || v === "none") return { kind: "none", hex: null, edited: true }
    const token = v.match(/^var\(\s*--([\w-]+)/)?.[1]
    if (token) {
      const c = colours.find((x) => x.names.includes(token))
      return { kind: "theme", name: token, hex: c?.hex ?? computedHex, edited: true }
    }
    if (v === "white") return { kind: "theme", name: "white", hex: "#ffffff", edited: true }
    const hex = hexOf(v)
    return { kind: "custom", hex, edited: true, same: hex ? colours.find((c) => c.hex === hex) : undefined }
  }
  if (!computedHex) return { kind: "none", hex: null, edited: false }
  const c = colours.find((x) => x.hex === computedHex)
  return c ? { kind: "theme", name: c.name, hex: computedHex, edited: false } : { kind: "custom", hex: computedHex, edited: false }
}

/** "#abc", "#aabbcc", "rgb(…)", "rgba(…, a)" → "#aabbcc"; null for transparent or what it cannot read without a browser. */
export function plainHex(css: string): string | null {
  const v = css.trim().toLowerCase()
  if (v === "transparent") return null
  if (v === "white") return "#ffffff"
  if (v === "black") return "#000000"
  const short = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/)
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  if (/^#[0-9a-f]{8}$/.test(v)) return v.endsWith("00") ? null : v.slice(0, 7)
  const m = v.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/)
  if (!m) return null
  const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4])
  if (a === 0) return null
  return "#" + [m[1], m[2], m[3]].map((n) => Math.round(Number(n)).toString(16).padStart(2, "0")).join("")
}
