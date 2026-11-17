/** The design-system linter's findings (raw palette colours, one-off values), swapped for the theme's tokens. */
import { chosen, type PolicyChoices } from "../../src/project/fixes/policies.ts"
import { hexToRgb } from "./colour.ts"
import { Change } from "./types.ts"

/** A shadcn lint finding (scripts/ui-lint.mjs), as the scan saves it. */
export type LintFinding = { file: string; line: number; rule: string; message: string }

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
/** The policy a class's value is governed by: text sizes by type-size, the rest (radii, sizes, spacing) by shape. */
export const lintPolicy = (cls: string) => (/(^|:)text-\[/.test(cls) ? "type-size" : "shape")

/**
 * The linter's own replacements for arbitrary values (no-arbitrary-values):
 * - "Use X instead (same value, on the scale)": always swapped, it looks exactly the same;
 * - "Nearest on the scale: A (n px), B (m px)": swapped to the nearer one (the larger on a tie, for readability) when
 *   the policy for that value (type-size, shape) is "snap"; left as it is under "keep".
 * Values with no step on the scale (z-[var(--z-nav)], calc and env values) are left for a person to settle.
 */
export const PALETTE_HUE: Record<string, number> = { red: 0, orange: 25, amber: 38, yellow: 48, lime: 85, green: 142, emerald: 160, teal: 173, cyan: 190, sky: 200, blue: 217, indigo: 239, violet: 258, purple: 270, fuchsia: 292, pink: 330, rose: 350 }
/** What a hue says when it is used for meaning, and the token names themes give that meaning. */
export const MEANING: Array<{ hues: string[]; tokens: string[] }> = [
  { hues: ["red", "rose"], tokens: ["destructive", "danger", "error"] },
  { hues: ["green", "emerald"], tokens: ["success", "positive"] },
  { hues: ["amber", "yellow"], tokens: ["warning", "caution"] },
  { hues: ["blue", "sky"], tokens: ["info"] },
]
export const BRAND = ["primary", "accent", "brand"]
/** A token's hue in degrees and how colourful it is (0 to 1), from hex, hsl() or shadcn's bare "H S% L%"; null otherwise. */
export function hueOf(value: string): { h: number; s: number } | null {
  const v = value.trim().toLowerCase()
  const hsl = /^(?:hsla?\(\s*)?(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(v)
  if (hsl) return { h: ((+hsl[1] % 360) + 360) % 360, s: +hsl[2] / 100 }
  if (!/^#[0-9a-f]{3,8}$/.test(v)) return null
  const [r, g, b] = hexToRgb(v.slice(0, v.length === 4 || v.length === 5 ? 4 : 7)).map((x) => x / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max === min) return { h: 0, s: 0 }
  const d = max - min
  const l = (max + min) / 2
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60
  return { h, s: d / (1 - Math.abs(2 * l - 1)) }
}
export const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
/**
 * The theme's token for a raw hue class (text-red-500, bg-green-100), or null. A hue is only replaced by a token
 * that means the same thing:
 * - a hue that carries a meaning (red: an error; green: success; amber: a warning; blue: information) goes to the
 *   theme's token for that meaning, when the theme has one and it really is that hue;
 * - any hue goes to the theme's brand colour (primary, accent, brand) when that is the same hue: then it IS the brand.
 * A pale shade (100, 200) becomes the token at low strength (bg-destructive/10), since a tint is not the solid colour.
 * Anything else (an orange where the theme has no orange) is left: the nearest token would mean something else.
 */
export function hueToken(cls: string, tokenNames: string[], tokenValues: Record<string, string>): string | null {
  const m = /^((?:[\w-]+:)*)([a-z-]+?)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(\d+)(?:\/\d+)?$/.exec(cls)
  if (!m) return null
  const [, variant, utility, hue, shadeText] = m
  const shade = +shadeText
  const sameHue = (token: string, within: number) => {
    const t = tokenValues[token] ? hueOf(tokenValues[token]) : null
    // a value that cannot be read as a colour (oklch, a variable) is trusted for a meaning token, never for the brand
    return t ? t.s > 0.3 && hueGap(t.h, PALETTE_HUE[hue]) <= within : null
  }
  const meaning = MEANING.find((x) => x.hues.includes(hue))?.tokens.find((t) => tokenNames.includes(t) && sameHue(t, 30) !== false)
  const brand = BRAND.find((t) => tokenNames.includes(t) && sameHue(t, 18) === true)
  const token = brand ?? meaning
  if (!token) return null
  // text and borders in a pale shade are unusual enough to leave; a pale fill is the token at low strength
  if (shade <= 200) return utility === "bg" ? `${variant}${utility}-${token}/10` : null
  if (shade <= 400 && utility === "bg") return `${variant}${utility}-${token}/40`
  return `${variant}${utility}-${token}`
}

export function lintSwaps(code: string, findings: LintFinding[], choices: PolicyChoices = {}, /** the theme's token names, for a general token when the nearest one belongs to one part of the UI */ themeTokens?: string[], /** their values, to tell which hue a token is */ tokenValues?: Record<string, string>): { code: string; changes: Change[]; /** raw colours left as they are: a hue the theme has no token for */ left: string[] } {
  const changes: Change[] = []
  let out = code
  const done = new Set<string>()
  const left = new Set<string>()
  const swap = (from: string, to: string) => {
    const re = new RegExp(`(^|[\\s"'\`:])${escapeRe(from)}(?=[\\s"'\`]|$)`, "gm")
    if (!re.test(out)) return false
    out = out.replace(re, (_m, pre: string) => `${pre}${to}`)
    return true
  }
  for (const f of findings) {
    // Raw palette colours (no-raw-colors), under the colour-tokens policy. A grey has a token for the same job in
    // every theme (text, muted text, border, surface), so it goes to the nearest one the linter names. A hue (orange,
    // blue) is a brand colour or a meaning; the nearest token may mean something else ("destructive"), so it is left
    // for a person: add a token for it to the theme, or choose.
    const raw = f.rule === "no-raw-colors" ? /^"([^"]+)" uses the raw Tailwind palette\. Nearest theme tokens: ([^.]+)\./.exec(f.message) : null
    if (raw) {
      const from = raw[1]
      if (done.has(from) || left.has(from)) continue
      const grey = /(?:^|[-:])(?:gray|slate|zinc|neutral|stone)-(\d+)(?:\/\d+)?$/.exec(from)
      const present = new RegExp(`(^|[\\s"'\`:])${escapeRe(from)}(?=[\\s"'\`]|$)`, "m").test(out)
      if (!present) continue
      if (!grey) {
        // a hue: only to a token that means the same thing (hueToken), otherwise left for a person
        const to = hueToken(from, themeTokens ?? [], tokenValues ?? {})
        if (to && swap(from, to)) {
          done.add(from)
          changes.push({ rule: "Design-system lint", detail: `${from} → ${to} (the theme's colour for this meaning)`, policy: "colour-tokens" })
        } else left.add(from)
        continue
      }
      const options = raw[2].split(",").map((x) => x.trim()).filter(Boolean)
      const shade = Number(grey[1])
      const isText = /(^|:)text-/.test(from)
      // for text, the theme's own two steps when the linter offers them: body text for dark greys, muted for mid ones
      const prefer = isText ? (shade >= 700 ? "text-foreground" : shade >= 400 ? "text-muted-foreground" : null) : null
      // a token that belongs to one part of the UI (the sidebar, a chart, a card) is not "the grey for this job"
      // elsewhere, however near its value: a general token is used instead, when the theme has one
      const general = options.filter((o) => !/(sidebar|chart|popover|card|destructive|ring)/.test(o))
      const variant0 = /^((?:[\w-]+:)+)/.exec(from)?.[1] ?? ""
      const utility = from.slice(variant0.length).replace(/-(?:gray|slate|zinc|neutral|stone)-\d+(?:\/\d+)?$/, "")
      const role = isText || utility === "placeholder" ? (shade >= 700 ? "foreground" : "muted-foreground") : utility === "border" || utility === "divide" ? "border" : utility === "bg" && shade <= 200 ? "muted" : null
      const fallback = role && themeTokens?.includes(role) ? `${utility}-${role}` : null
      let to = (prefer && general.find((o) => o === prefer)) || general[0] || fallback
      if (!to) {
        left.add(from)
        continue
      }
      const variant = /^((?:[\w-]+:)+)/.exec(from)?.[1] ?? ""
      if (variant && !to.includes(":")) to = variant + to
      if (swap(from, to)) {
        done.add(from)
        changes.push({ rule: "Design-system lint", detail: `${from} → ${to} (the theme's token for this grey)`, policy: "colour-tokens" })
      }
      continue
    }
    if (f.rule !== "no-arbitrary-values") continue
    const same = /^"([^"]+)" hardcodes an off-token value\. Use "([^"]+)" instead \(same value/.exec(f.message)
    const near = /^"([^"]+)" hardcodes an off-token value\. Nearest on the scale: ([^\s,]+) \(([\d.]+)px\), ([^\s,]+) \(([\d.]+)px\)/.exec(f.message)
    let from: string, to: string, detail: string
    if (same) [from, to, detail] = [same[1], same[2], `${same[1]} → ${same[2]} (same value, on the scale)`]
    else if (near) {
      from = near[1]
      const policy = lintPolicy(from)
      if (chosen(choices, policy) !== "snap") continue
      const px = Number(/\[([\d.]+)px\]/.exec(from)?.[1])
      if (!Number.isFinite(px)) continue
      const [a, an, b, bn] = [near[2], Number(near[3]), near[4], Number(near[5])]
      const da = Math.abs(an - px)
      const db = Math.abs(bn - px)
      to = da < db ? a : db < da ? b : an >= bn ? a : b
      detail = `${from} → ${to} (nearest on the scale)`
    } else continue
    if (done.has(from)) continue
    if (!swap(from, to)) continue
    done.add(from)
    changes.push({ rule: "Design-system lint", detail, policy: lintPolicy(from) })
  }
  return { code: out, changes, left: [...left] }
}
