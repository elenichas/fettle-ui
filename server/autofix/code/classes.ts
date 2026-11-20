/** Tailwind arbitrary values: hex colours become the token for their role, pixel text sizes the type scale. */
import { hexToRgb } from "../colour.ts"
import type { Element, Note } from "./element.ts"
import type { Palette } from "./palette.ts"

export function classesRules(el: Element, t: Palette, note: Note) {
  let { attrs, bg } = el
  const { label, own, parentBg } = el
  const { on, SURFACE, BORDER, nearest, textOn, snapType, cfg } = t
  const surfaces = () => (own.length ? own : [parentBg])
  /* brand: hex colours in Tailwind arbitrary classes */
  attrs = attrs.replace(/\b(bg|text|border)-\[(#[0-9a-f]{3,6})\]/gi, (s, kind: string, h: string) => {
    const rgb = hexToRgb(h)
    const tok = kind === "bg" ? nearest(rgb, SURFACE) : kind === "text" ? textOn(rgb, surfaces()) : nearest(rgb, BORDER)
    if (!tok || !on(kind === "text" ? "text-contrast" : "colour-tokens")) return s
    if (kind === "bg") {
      bg = tok.rgb
      own.push(tok.rgb)
    }
    note(kind === "text" ? "Accessibility" : "Tokens and brand", `${label} ${kind}-[${h}] → ${kind}-${tok.name}`, kind === "text" ? "text-contrast" : "colour-tokens")
    return `${kind}-${tok.name}`
  })
  attrs = attrs.replace(/\btext-\[(\d+(?:\.\d+)?)px\]/g, (s, n) => {
    const v = snapType(Number(n))
    const name = Object.entries(cfg.typeSteps ?? {}).find(([, px]) => px === v)?.[0]
    if ((v === Number(n) && !name) || !on("type-size")) return s
    const to = name ? `text-${name}` : `text-[${v}px]`
    note(Number(n) < cfg.minText ? "Accessibility" : "Tokens and brand", `${label} text-[${n}px] → ${to}${v === Number(n) ? " (same size, on the scale)" : ""}`, "type-size")
    return to
  })
  Object.assign(el, { attrs, bg })
}
