/** Brand in inline styles: gradients and hex colours become the theme's tokens for their role, border shorthands one thin line, and decorative effects the system does not use go. */
import { hexToRgb } from "../colour.ts"
import type { Element, Note } from "./element.ts"
import type { Palette } from "./palette.ts"

export function brandRules(el: Element, t: Palette, note: Note) {
  let { attrs, bg } = el
  const { name, label, own, parentBg } = el
  const { pol, on, SURFACE, BORDER, nearest, cssVar, worst, textOn } = t
  const surfaces = () => (own.length ? own : [parentBg])
  /* brand: gradients become one surface token */
  attrs = attrs.replace(/(background(?:Image)?)\s*:\s*(["'])linear-gradient\(([^)]*)\)\2/g, (s, prop, q, inner) => {
    const first = inner.match(/#[0-9a-f]{3,6}\b/i)?.[0]
    const tok = first ? nearest(hexToRgb(first), SURFACE) : SURFACE[0]
    if (!tok || !on("colour-tokens")) return s
    bg = tok.rgb
    own.push(tok.rgb)
    note("Tokens and brand", `${label} gradient → solid ${tok.name}`, "colour-tokens")
    return `${prop === "backgroundImage" ? "background" : prop}: ${q}${cssVar(tok.name)}${q}`
  })
  /* brand: hex colours in inline styles, by the property they belong to */
  const styleHex = /(\w+)\s*:\s*([^,{}]*?)(["'])(#[0-9a-f]{3,6})\3/gi
  // Two phases (backgrounds first, so text sees every surface it can sit on), each repeated
  // because a ternary holds several colours for the same property.
  for (const phase of ["surface", "rest"] as const)
    for (let pass = 0; pass < 4 && styleHex.test(attrs); pass++) attrs = attrs.replace(styleHex, (s, prop: string, pre: string, q: string, h: string) => {
    const rgb = hexToRgb(h)
    const isSurface = /^(background|backgroundColor|fill)$/.test(prop)
    if (isSurface !== (phase === "surface")) return s
    if (isSurface) {
      const tok = nearest(rgb, SURFACE)
      if (!tok || !on("colour-tokens")) return s
      own.push(tok.rgb)
      if (pre === "" || bg === parentBg) bg = tok.rgb
      note("Tokens and brand", `${label} background ${h} → ${tok.name}`, "colour-tokens")
      return `${prop}: ${pre}${q}${cssVar(tok.name)}${q}`
    }
    if (prop === "color") {
      const tok = textOn(rgb, surfaces())
      if (!tok || !on("text-contrast")) return s
      const ratio = worst(tok.rgb, surfaces())
      note("Accessibility", `${label} text ${h} → ${tok.name} (${ratio.toFixed(1)}:1${ratio < 4.5 ? (pol("text-contrast") === "darken-surface" ? ", the surface needs darkening by hand" : ", best available, still under AA") : ""})`, "text-contrast")
      return `${prop}: ${pre}${q}${cssVar(tok.name)}${q}`
    }
    if (/^(borderColor|outlineColor)$/.test(prop)) {
      const tok = nearest(rgb, BORDER)
      if (!tok || !on("colour-tokens")) return s
      note("Tokens and brand", `${label} border ${h} → ${tok.name}`, "colour-tokens")
      return `${prop}: ${pre}${q}${cssVar(tok.name)}${q}`
    }
    return s
  })
  /* brand: border shorthands: one thin solid line in a border token */
  attrs = attrs.replace(/border\s*:\s*(["'])(\d+)px\s+(solid|dotted|dashed|double)\s+(#[0-9a-f]{3,6})\1/gi, (s, q, _w, _style, h) => {
    const tok = nearest(hexToRgb(h), BORDER)
    if (!tok || !on("colour-tokens")) return s
    note("Tokens and brand", `${label} border → 1px solid ${tok.name}`, "colour-tokens")
    return `border: ${q}1px solid ${cssVar(tok.name)}${q}`
  })
  /* brand: decorative effects the system does not use */
  const strip = (re: RegExp, what: string) => {
    if (on() && re.test(attrs)) {
      attrs = attrs.replace(re, "")
      note("Tokens and brand", `${label} ${what} removed`)
    }
  }
  strip(/\s*textShadow\s*:\s*(["'])[^"']*\1\s*,?/g, "text shadow")
  strip(/\s*boxShadow\s*:\s*(["'])\s*-?\d+px\s+-?\d+px\s+0(px)?\s[^"']*\1\s*,?/g, "hard drop shadow")
  strip(/\s*textTransform\s*:\s*(["'])uppercase\1\s*,?/g, "all caps")
  strip(/\s*letterSpacing\s*:\s*(?:[2-9]|\d{2,})\s*,?/g, "wide letter spacing")
  strip(/\s*fontFamily\s*:\s*(["'])[^"']*\1\s*,?/g, "own font (inherits the brand fonts)")
  if (name === "img") strip(/\s*filter\s*:\s*(["'])[^"']*\1\s*,?/g, "image filter")
  strip(/\s*cursor\s*:\s*(["'])pointer\1\s*,?/g, "cursor style (buttons get it from the theme)")
  Object.assign(el, { attrs, bg })
}
