/** Inline styles onto the theme's scales: font size, radius and the 4px grid; a large fixed width fits a phone. */
import type { Element, Note } from "./element.ts"
import type { Palette } from "./palette.ts"

export function scaleRules(el: Element, t: Palette, note: Note) {
  let { attrs } = el
  const { label } = el
  const { pol, on, snapType, snapRadius, snapGrid, cfg } = t
  /* type scale, radius, spacing in inline styles */
  attrs = attrs.replace(/fontSize\s*:\s*(\d+(?:\.\d+)?)/g, (s, n) => {
    const v = snapType(Number(n))
    if (v === Number(n) || !on("type-size")) return s
    note(Number(n) < cfg.minText ? "Accessibility" : "Tokens and brand", `${label} font size ${n}px → ${v}px`, "type-size")
    return `fontSize: ${v}`
  })
  /* responsive: a large fixed width becomes "full width, up to that size", so it fits a phone */
  attrs = attrs.replace(/(?<![\w-])width\s*:\s*(\d{3,})(?=\s*[,}])/g, (s, n) => {
    if (Number(n) < 320 || !on()) return s
    note("Responsive", `${label} fixed width ${n}px → full width, up to ${n}px`)
    return `width: "100%", maxWidth: ${n}`
  })
  attrs = attrs.replace(/borderRadius\s*:\s*(\d+)/g, (s, n) => {
    if (pol("shape") === "keep" || !on("shape")) return s
    const v = snapRadius(Number(n))
    if (v === Number(n)) return s
    note("Tokens and brand", `${label} radius ${n}px → ${v}px`, "shape")
    return `borderRadius: ${v}`
  })
  attrs = attrs.replace(/\b(padding|margin|gap|paddingInline|paddingBlock)\s*:\s*(\d+)(?=\s*[,}])/g, (s, prop, n) => {
    if (pol("shape") === "keep" || !on("shape")) return s
    const v = Number(n) === 0 ? 0 : snapGrid(Number(n))
    if (v === Number(n)) return s
    note("Tokens and brand", `${label} ${prop} ${n}px → ${v}px (4px grid)`, "shape")
    return `${prop}: ${v}`
  })
  Object.assign(el, { attrs })
}
