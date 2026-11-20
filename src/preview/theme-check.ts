/**
 * The live render check against the theme (a design rule): what each element actually renders with (text colour,
 * background, border colour, font size, corner radius, padding) compared with the project's own theme, from the scan
 * (scan.theme: its palette, type scale and radius scale; the spacing grid from config.autofix).
 *
 * - The theme's value exactly: fine (it may be the token, or the same value typed; nothing to change on screen).
 * - Very close to a token: typed by hand where the token was meant. An issue; Autofix writes the token.
 * - Near a token, but the swap would visibly change it: a warning; AI fix or you decide.
 * - Nothing close: to decide (add it to the theme, or keep it). Said once per frame, not per element.
 * - Light and dark: when the theme has both, a colour that stays the same in both while its nearest token changes is
 *   hard-coded and does not follow dark mode. An issue.
 *
 * Ownership: on Tailwind projects shadcn lint owns raw colours and one-off values (it points at the exact class), so
 * a property set by an arbitrary value, a raw palette class or an inline style is left to it, and so is spacing
 * (Tailwind's own scale).
 */
import { hex, toRGBA, type RGBA } from "@/lib/a11y"

export type ThemeScan = {
  colours?: { palette?: Array<{ name: string; value: string }> }
  typeScale?: { steps?: Array<{ name: string; px: number }> }
  radii?: { steps?: Array<{ name: string; px: number }> }
}
export type Verdict = "exact" | "token" | "near" | "off"
export type ThemeFinding = { what: string; check: string; value: string; level: "fail" | "warn"; rule: string; severity: "issue" | "warning" | "decide"; el: Element }

/* ---------- pure: distances and verdicts ---------- */

/** sRGB → CIE Lab (D65), for colour differences people see. */
function lab([r, g, b]: RGBA): [number, number, number] {
  const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const [R, G, B] = [lin(r), lin(g), lin(b)]
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047)
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B)
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** ΔE (CIE76): under 1 cannot be seen; about 2–3 only side by side; over 10 is another colour. */
export function deltaE(a: RGBA, b: RGBA): number {
  const [l1, a1, b1] = lab(a)
  const [l2, a2, b2] = lab(b)
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}
export const colourVerdict = (d: number): Verdict => (d < 1 ? "exact" : d < 3 ? "token" : d < 10 ? "near" : "off")
/** A size against a scale's steps (px): the same, 1px off (typed by hand), 2px off (would change), or none close. */
export const sizeVerdict = (d: number): Verdict => (d < 0.25 ? "exact" : d <= 1 ? "token" : d <= 2 ? "near" : "off")

export function nearestColour(c: RGBA, palette: Array<{ name: string; rgba: RGBA }>): { name: string; d: number } | null {
  let best: { name: string; d: number } | null = null
  for (const t of palette) {
    if (t.rgba[3] < 1) continue
    const d = deltaE(c, t.rgba)
    if (!best || d < best.d) best = { name: t.name, d }
  }
  return best
}
export function nearestStep(px: number, steps: Array<{ name: string; px: number }>): { name: string; d: number } | null {
  let best: { name: string; d: number } | null = null
  for (const s of steps) {
    const d = Math.abs(s.px - px)
    if (!best || d < best.d) best = { name: s.name, d }
  }
  return best
}

/** What shadcn lint owns on a Tailwind project: a class list or style that types this kind of value by hand. */
export function lintOwns(cls: string, style: string, kind: "colour" | "size"): boolean {
  if (kind === "colour") return /(?:^|\s)(?:[\w-]+:)*(?:text|bg|border)-(?:\[|(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d|(?:white|black)(?![\w-])))/.test(cls) || /(?:^|;)\s*(?:color|background|border)/.test(style)
  return /(?:^|\s)(?:[\w-]+:)*(?:text|rounded(?:-\w+)?|p[xytrbl]?|gap|m[xytrbl]?)-\[/.test(cls) || /(?:^|;)\s*(?:font-size|border-radius|padding|margin|gap)/.test(style)
}

/* ---------- on the render ---------- */

type Measured = { el: Element; prop: string; value: string; verdict: Verdict; token: string | null }

const COLOUR_PROPS: Array<[string, string]> = [
  ["color", "text colour"],
  ["background-color", "background"],
  ["border-top-color", "border colour"],
]
const label = (el: Element) => {
  const t = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 24)
  return `${el.tagName.toLowerCase()}${t ? ` “${t}”` : ""}`
}
const ownText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())

/** One pass over the roots in the appearance on screen. */
function measure(roots: Element[], theme: ThemeScan, grid: number, tailwind: boolean): Measured[] {
  const root = getComputedStyle(document.documentElement)
  const palette = (theme.colours?.palette ?? []).map((t) => ({ name: t.name, rgba: toRGBA(root.getPropertyValue(`--${t.name}`).trim() || t.value) }))
  const type = theme.typeScale?.steps ?? []
  const radii = theme.radii?.steps ?? []
  const out: Measured[] = []
  let n = 0
  for (const r of roots)
    for (const el of [r, ...r.querySelectorAll("*")]) {
      if (++n > 600) return out
      if (el.closest("[data-canvas-label], [inert], [aria-hidden='true'], svg")) continue
      const box = el.getBoundingClientRect()
      if (!box.width || !box.height) continue
      const cs = getComputedStyle(el)
      if (cs.visibility === "hidden" || cs.opacity === "0") continue
      const cls = el.getAttribute("class") ?? ""
      const style = el.getAttribute("style") ?? ""
      const text = ownText(el)
      // text colour and size are inherited: whoever set them is where the value was typed
      const setter = (prop: string) => {
        let at: Element = el
        for (let p = el.parentElement; p && p !== document.body && getComputedStyle(p).getPropertyValue(prop) === cs.getPropertyValue(prop); p = p.parentElement) at = p
        return lintOwns(at.getAttribute("class") ?? "", at.getAttribute("style") ?? "", prop === "color" ? "colour" : "size")
      }
      if (palette.length && !(tailwind && lintOwns(cls, style, "colour")))
        for (const [prop] of COLOUR_PROPS) {
          if (prop === "color" && (!text || (tailwind && setter("color")))) continue
          if (prop === "border-top-color" && (parseFloat(cs.borderTopWidth) === 0 || cs.borderTopStyle === "none")) continue
          const c = toRGBA(cs.getPropertyValue(prop))
          if (c[3] < 1) continue
          const near = nearestColour(c, palette)
          if (near) out.push({ el, prop, value: hex(c), verdict: colourVerdict(near.d), token: near.name })
        }
      if (tailwind && lintOwns(cls, style, "size")) continue
      if (text && type.length && !(tailwind && setter("font-size"))) {
        const px = parseFloat(cs.fontSize)
        const near = nearestStep(px, type)
        if (near) out.push({ el, prop: "font-size", value: `${Math.round(px * 10) / 10}px`, verdict: sizeVerdict(near.d), token: near.name })
      }
      const radius = parseFloat(cs.borderTopLeftRadius)
      if (radii.length && radius > 0 && radius < Math.min(box.width, box.height) / 2) {
        const near = nearestStep(radius, radii)
        if (near) out.push({ el, prop: "border-radius", value: `${radius}px`, verdict: sizeVerdict(near.d), token: near.name })
      }
      // on Tailwind, spacing is on Tailwind's own scale (p-3.25 is a step there), which shadcn lint judges
      if (grid > 0 && !tailwind)
        for (const prop of ["padding-top", "padding-left"]) {
          const px = parseFloat(cs.getPropertyValue(prop))
          if (!px) continue
          const off = Math.abs(px - Math.round(px / grid) * grid)
          if (off >= 0.25) out.push({ el, prop, value: `${px}px`, verdict: off <= 1 ? "token" : "near", token: `${Math.round(px / grid) * grid}px` })
        }
    }
  return out
}

const PROP_LABEL: Record<string, string> = { color: "text colour", "background-color": "background", "border-top-color": "border colour", "font-size": "text size", "border-radius": "corners", "padding-top": "padding", "padding-left": "padding" }

/**
 * The render check: findings for one frame. `appearances` are the theme's (light, dark) when it has several, each
 * applied in turn with `apply` (and the one on screen put back after).
 */
export function themeCheck(roots: Element[], theme: ThemeScan | undefined, o: { grid?: number; tailwind?: boolean; appearances?: Array<{ name: string; attrs: Record<string, string> }>; apply?: (attrs: Record<string, string>) => void; restore?: () => void } = {}): ThemeFinding[] {
  if (!theme) return []
  const grid = o.grid ?? 0
  const tailwind = !!o.tailwind
  const out: ThemeFinding[] = []
  const seen = new Set<string>()
  const off: string[] = []
  let offEl: Element | null = null
  for (const m of measure(roots, theme, grid, tailwind)) {
    if (m.verdict === "exact") continue
    const what = PROP_LABEL[m.prop] ?? m.prop
    if (m.verdict === "off") {
      if (!off.includes(m.value)) off.push(m.value)
      offEl ??= m.el
      continue
    }
    const key = `${m.prop}|${m.value}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(
      m.verdict === "token"
        ? { el: m.el, what: label(m.el), check: "Theme value", value: `${what} ${m.value} is almost ${m.token}`, level: "fail", rule: "fettle/render-token", severity: "issue" }
        : { el: m.el, what: label(m.el), check: "Theme value", value: `${what} ${m.value} is near ${m.token}`, level: "warn", rule: "fettle/render-near", severity: "warning" },
    )
  }
  if (off.length && offEl) out.push({ el: offEl, what: "this component", check: "Theme value", value: `${off.length} value${off.length > 1 ? "s" : ""} the theme does not have (${off.slice(0, 4).join(", ")})`, level: "warn", rule: "fettle/render-off", severity: "decide" })
  // light and dark: the same colour in every appearance while the theme's nearest token changes
  const apps = o.appearances ?? []
  if (apps.length >= 2 && o.apply && theme.colours?.palette?.length) {
    const runs = apps.map((a) => {
      o.apply!(a.attrs)
      return measure(roots, { colours: theme.colours }, 0, tailwind)
    })
    o.restore?.()
    const at = (run: Measured[]) => new Map(run.map((m) => [`${m.prop}|${pathOf(m.el)}`, m]))
    const [first, ...rest] = runs.map(at)
    for (const [k, m] of first) {
      const others = rest.map((r) => r.get(k))
      if (others.some((x) => !x)) continue
      if (others.every((x) => x!.value === m.value) && others.some((x) => x!.token !== m.token)) {
        const key = `dark|${m.prop}|${m.value}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ el: m.el, what: label(m.el), check: "Theme value", value: `${PROP_LABEL[m.prop]} ${m.value} stays the same in ${apps.map((a) => a.name).join(" and ")}: hard-coded, it does not follow dark mode`, level: "fail", rule: "fettle/render-dark", severity: "issue" })
      }
    }
  }
  return out
}

function pathOf(el: Element): string {
  const parts: number[] = []
  for (let n: Element | null = el; n?.parentElement; n = n.parentElement) parts.unshift([...n.parentElement.children].indexOf(n))
  return parts.join(".")
}
