/**
 * Autofix: standard, rule-based code fixes for a component draft. No AI: every change follows a rule,
 * so the same input always gives the same output, and each change is reported.
 *
 * It walks the JSX opening and closing tags with a small scanner (not a full parser), keeping a stack so it
 * knows each element's ancestors: the background a text sits on, and which closing tag belongs to a renamed element.
 */

import { chosen, type PolicyChoices } from "../src/project/fixes/policies.ts"

export type AutofixConfig = {
  /**
   * How the project styles components. The rules below are written for Tailwind classes and CSS-variable tokens;
   * for CSS-in-JS (style objects, theme constants) only the rule that is safe there runs: see autofixCssInJs.
   */
  styling?: "tailwind" | "css-in-js"
  /** Token names allowed per role. Values come from the scan. */
  text: string[]
  surface: string[]
  border: string[]
  /** Type scale steps in px; text snaps to the nearest step, never below minText. */
  typeScale: number[]
  /** Tailwind: the theme's named text steps (sm: 14): a snapped size is written as its name (text-sm), as the
   *  design-system linter wants, not as another arbitrary value. */
  typeSteps?: Record<string, number>
  minText: number
  /** Corner radius steps in px. */
  radius: number[]
  /** Spacing grid in px for inline padding, margin and gap. */
  grid: number
  /** Surface assumed behind the component (the page background token). */
  page: string
  /** How the app styles each role; when set, autofix restyles elements by role (see restyleByRole). */
  recipes?: Recipes
}
export type Change = { rule: string; detail: string; /** The fix policy it followed (src/project/fixes/policies.ts). */ policy?: string }

/** A library component to use for a role, e.g. { component: "Button", from: "components/aspra/ui", props: "block" }. */
export type ComponentRecipe = { component: string; from: string; props?: string; className?: string }
/**
 * How the app styles each role, copied from its own components: the card surface, heading, body and caption
 * text, form fields, repeated choices (and their selected state), the main action and images.
 */
export type Recipes = {
  card?: string
  heading?: string
  body?: string
  caption?: string
  input?: string
  choiceGroup?: string
  choice?: string
  action?: ComponentRecipe
  image?: ComponentRecipe
}

/* ───────────────────────── colour ───────────────────────── */

type RGB = [number, number, number]
const hexToRgb = (h: string): RGB => {
  let x = h.replace("#", "")
  if (x.length === 3) x = [...x].map((c) => c + c).join("")
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as RGB
}
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const luminance = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
export const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** OKLab, for "nearest colour" that matches what people see. */
const oklab = ([r, g, b]: RGB) => {
  const [R, G, B] = [lin(r), lin(g), lin(b)]
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const distance = (a: RGB, b: RGB) => {
  const [p, q] = [oklab(a), oklab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

/**
 * A tag's attributes with classes added, without ever writing a second className: a string gets them appended, a
 * class-merging call (cn, clsx, twMerge…) takes them as one more argument (on its own line when the call is written
 * over several), and any other expression is wrapped in a template so its result keeps them.
 */
export function addClassTo(attrs: string, cls: string): string {
  if (/className="/.test(attrs)) return attrs.replace(/className="([^"]*)"/, (_s, c) => `className="${c} ${cls}"`)
  const at = attrs.indexOf("className={")
  if (at < 0) return ` className="${cls}"` + attrs
  let depth = 0
  for (let i = at + "className=".length; i < attrs.length; i++) {
    if (attrs[i] === "{") depth++
    else if (attrs[i] === "}" && --depth === 0) {
      const expr = attrs.slice(at + "className={".length, i)
      const call = /^(\s*(?:cn|clsx|cx|twMerge|classNames)\()([\s\S]*?)(,?)(\s*)\)\s*$/.exec(expr)
      const merged = call ? (/\n/.test(call[4]) ? `${call[1]}${call[2]},${call[4]}  "${cls}"${call[3]}${call[4]})` : `${call[1]}${call[2]}, "${cls}")`) : `\`\${${expr}} ${cls}\``
      return attrs.slice(0, at) + `className={${merged}}` + attrs.slice(i + 1)
    }
  }
  return attrs
}

/**
 * Policy "touch-target", from what the live check measured: the links and buttons it found too small to tap, by the
 * name it read for each ("Case study", "Reset demo"). The rule reads no sizes from the code (a link may get its size
 * from a stylesheet, or have no class at all), so it only touches the controls a measurement says are too small:
 * the one with that label, or with that text inside it. Each gets a minimum size (44px under "grow", 24px under
 * "wcag") or a larger hit area that leaves its look alone ("hit-area").
 */
export function growTargets(code: string, names: string[], choices: PolicyChoices = {}): { code: string; changes: Change[] } {
  const changes: Change[] = []
  const policy = chosen(choices, "touch-target")
  const wanted = [...new Set(names.map((n) => n.trim()).filter(Boolean))]
  if (!wanted.length) return { code, changes }
  const done = new Set<string>()
  let out = ""
  let from = 0
  const open = /<(a|Link|NavLink|button|Button)\b/g
  for (let m = open.exec(code); m; m = open.exec(code)) {
    const { end, selfClosing } = tagEnd(code, m.index)
    const attrs = code.slice(m.index + m[0].length, end - (selfClosing ? 2 : 1))
    const close = selfClosing ? -1 : code.indexOf(`</${m[1]}>`, end)
    const inner = close < 0 ? "" : code.slice(end, close)
    const label = /aria-label=["']([^"']+)["']/.exec(attrs)?.[1]
    // its words: plain text, and the strings an expression may show ({open ? "Hide" : "Show"})
    const text = inner.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")
    const name = wanted.find((n) => !done.has(n) && (label === n || (!label && (text.trim() === n || text.includes(`"${n}"`) || text.includes(`'${n}'`) || new RegExp(`(^|[>}\\s])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([<{\\s]|$)`).test(inner)))))
    if (!name || /\bmin-h-(6|11)\b|after:absolute/.test(attrs)) continue
    done.add(name)
    const iconOnly = !!label && !text.trim()
    const cls =
      policy === "hit-area"
        ? "relative after:absolute after:top-1/2 after:left-1/2 after:size-full after:min-h-11 after:min-w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']"
        : `inline-flex ${policy === "wcag" ? "min-h-6 min-w-6" : "min-h-11 min-w-11"} items-center${iconOnly ? " justify-center" : ""}`
    out += code.slice(from, m.index + m[0].length) + addClassTo(attrs, cls)
    from = end - (selfClosing ? 2 : 1)
    changes.push({ rule: "Accessibility", detail: `${m[1] === "a" || /Link/.test(m[1]) ? "link" : "button"} “${name}” ${policy === "hit-area" ? "keeps its size, with a 44px hit area" : `gets a ${policy === "wcag" ? "24px" : "44px"} minimum size`} (the live check measured it too small)`, policy: "touch-target" })
  }
  return { code: out + code.slice(from), changes }
}

/* ───────────────────────── JSX scanning ───────────────────────── */

/** Index just past the ">" that ends the opening tag starting at `start`, skipping braces and strings. */
export function tagEnd(code: string, start: number): { end: number; selfClosing: boolean } {
  let depth = 0
  let quote: string | null = null
  for (let i = start; i < code.length; i++) {
    const c = code[i]
    if (quote) {
      if (c === quote && code[i - 1] !== "\\") quote = null
      continue
    }
    if (c === '"' || c === "'" || c === "`") quote = c
    else if (c === "{") depth++
    else if (c === "}") depth--
    else if (c === ">" && depth === 0) return { end: i + 1, selfClosing: code[i - 1] === "/" }
  }
  return { end: code.length, selfClosing: false }
}

const TAG = /<(\/?)([a-zA-Z][\w.]*)/g

/* ───────────────────────── the rules ───────────────────────── */

export function autofixCode(code: string, tokens: Array<{ name: string; value: string }>, cfg: AutofixConfig, choices: PolicyChoices = {}): { code: string; changes: Change[] } {
  const pol = (id: string) => chosen(choices, id)
  const hex = new Map(tokens.filter((t) => /^#[0-9a-f]{3,6}$/i.test(t.value)).map((t) => [t.name, hexToRgb(t.value)]))
  hex.set("white", [255, 255, 255])
  const pal = (names: string[]) => names.filter((n) => hex.has(n)).map((n) => ({ name: n, rgb: hex.get(n)! }))
  const TEXT = pal(cfg.text)
  const SURFACE = pal(cfg.surface)
  const BORDER = pal(cfg.border)
  const nearest = (rgb: RGB, list: typeof TEXT) => list.reduce((a, b) => (distance(rgb, b.rgb) < distance(rgb, a.rgb) ? b : a))
  const changes: Change[] = []
  const note = (rule: string, detail: string, policy?: string) => changes.push({ rule, detail, policy })
  const cssVar = (name: string) => (name === "white" ? "white" : `var(--${name})`)

  /**
   * Text colour: the token closest to the original that reaches AA on every surface it can sit on
   * (a ternary background has several); if none does, the one whose worst case is most legible.
   */
  const worst = (t: RGB, bgs: RGB[]) => Math.min(...bgs.map((b) => contrast(t, b)))
  const strongest = (bgs: RGB[]) => TEXT.reduce((a, b) => (worst(b.rgb, bgs) > worst(a.rgb, bgs) ? b : a))
  const textOn = (rgb: RGB, bgs: RGB[]) => {
    // policy "text-contrast": the nearest passing token, the strongest token, or keep the look (surface changes by hand)
    if (pol("text-contrast") === "strongest-token") return strongest(bgs)
    if (pol("text-contrast") === "darken-surface") return nearest(rgb, TEXT)
    const ok = TEXT.filter((t) => worst(t.rgb, bgs) >= 4.5)
    return ok.length ? nearest(rgb, ok) : strongest(bgs)
  }
  const snapType = (px: number) => (pol("type-size") === "keep" ? Math.max(px, cfg.minText) : snapTypeStep(px))
  // halfway between two steps: the larger, so text never gets harder to read
  const snapTypeStep = (px: number) => [...cfg.typeScale].sort((x, y) => x - y).filter((s) => s >= cfg.minText).reduce((a, b) => (Math.abs(b - px) <= Math.abs(a - px) ? b : a))
  // exactly halfway between two steps: the larger, as for type
  const snapRadius = (px: number) => [...cfg.radius].sort((x, y) => x - y).reduce((a, b) => (Math.abs(b - px) <= Math.abs(a - px) ? b : a))
  const snapGrid = (px: number) => Math.max(cfg.grid, Math.round(px / cfg.grid) * cfg.grid)

  /** photo: a photo was drawn in it, so later children sit over it; heading: the last heading text seen in it. */
  type Frame = { name: string; rename?: string; bg: RGB; light: boolean; photo?: boolean; overPhoto?: boolean; heading?: string }
  const stack: Frame[] = []
  const pageBg = hex.get(cfg.page) ?? [255, 255, 255]
  let out = ""
  let last = 0

  for (const m of code.matchAll(TAG)) {
    const at = m.index!
    if (at < last) continue
    const [, closing, name] = m
    if (closing) {
      // closing tag: rename it if its opening tag was renamed
      const idx = stack.map((f) => f.name).lastIndexOf(name)
      if (idx >= 0) {
        const f = stack[idx]
        stack.length = idx
        if (f.rename) {
          out += code.slice(last, at) + `</${f.rename}`
          last = at + 2 + name.length
        }
      }
      continue
    }
    // TypeScript generics like Array<string> or useState<number>: not JSX
    if (/[\w)\]]$/.test(code.slice(Math.max(0, at - 1), at))) continue
    const { end, selfClosing } = tagEnd(code, at)
    let attrs = code.slice(at + 1 + name.length, end - (selfClosing ? 2 : 1))
    const host = /^[a-z]/.test(name)
    const parent = stack[stack.length - 1] as Frame | undefined
    // Over a photo: an absolutely positioned layer placed after a photo in the same box (a scrim, a caption), or
    // anything inside one. Content that merely follows a photo (a card's text under its image) is not over it.
    const overPhoto = !!parent && (!!parent.overPhoto || (!!parent.photo && /\babsolute\b/.test(code.slice(at, end))))
    if (/^(Photo|img)$/.test(name) && parent) parent.photo = true
    // a heading's own text names what follows it (a scroller's region label)
    if (/^h[1-4]$/.test(name) && parent && !selfClosing) {
      const text = code.slice(end, code.indexOf("<", end)).trim()
      if (text && !/[{}]/.test(text)) parent.heading = text
    }
    const parentBg = stack.length ? stack[stack.length - 1].bg : pageBg
    // light text set here or inherited: a see-through white surface would wash it out
    const light = /(?:^|[\s"'`])text-white(?![\w/-])/.test(attrs) || (!/(?:^|[\s"'`])text-(?!white|\[|xs|sm|base|lg|\dxl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)[a-z]/.test(attrs) && !!stack[stack.length - 1]?.light)
    let bg = parentBg
    const own: RGB[] = []
    const surfaces = () => (own.length ? own : [parentBg])
    let rename: string | undefined
    const label = `<${name}>`

    if (host) {
      /* brand: gradients become one surface token */
      attrs = attrs.replace(/(background(?:Image)?)\s*:\s*(["'])linear-gradient\(([^)]*)\)\2/g, (_s, prop, q, inner) => {
        const first = inner.match(/#[0-9a-f]{3,6}\b/i)?.[0]
        const tok = first ? nearest(hexToRgb(first), SURFACE) : SURFACE[0]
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
          own.push(tok.rgb)
          if (pre === "" || bg === parentBg) bg = tok.rgb
          note("Tokens and brand", `${label} background ${h} → ${tok.name}`, "colour-tokens")
          return `${prop}: ${pre}${q}${cssVar(tok.name)}${q}`
        }
        if (prop === "color") {
          const tok = textOn(rgb, surfaces())
          const ratio = worst(tok.rgb, surfaces())
          note("Accessibility", `${label} text ${h} → ${tok.name} (${ratio.toFixed(1)}:1${ratio < 4.5 ? (pol("text-contrast") === "darken-surface" ? ", the surface needs darkening by hand" : ", best available, still under AA") : ""})`, "text-contrast")
          return `${prop}: ${pre}${q}${cssVar(tok.name)}${q}`
        }
        if (/^(borderColor|outlineColor)$/.test(prop)) {
          const tok = nearest(rgb, BORDER)
          note("Tokens and brand", `${label} border ${h} → ${tok.name}`, "colour-tokens")
          return `${prop}: ${pre}${q}${cssVar(tok.name)}${q}`
        }
        return s
      })
      /* brand: border shorthands: one thin solid line in a border token */
      attrs = attrs.replace(/border\s*:\s*(["'])(\d+)px\s+(solid|dotted|dashed|double)\s+(#[0-9a-f]{3,6})\1/gi, (_s, q, _w, _style, h) => {
        const tok = nearest(hexToRgb(h), BORDER)
        note("Tokens and brand", `${label} border → 1px solid ${tok.name}`, "colour-tokens")
        return `border: ${q}1px solid ${cssVar(tok.name)}${q}`
      })
      /* brand: decorative effects the system does not use */
      const strip = (re: RegExp, what: string) => {
        if (re.test(attrs)) {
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

      /* type scale, radius, spacing in inline styles */
      attrs = attrs.replace(/fontSize\s*:\s*(\d+(?:\.\d+)?)/g, (s, n) => {
        const v = snapType(Number(n))
        if (v === Number(n)) return s
        note(Number(n) < cfg.minText ? "Accessibility" : "Tokens and brand", `${label} font size ${n}px → ${v}px`, "type-size")
        return `fontSize: ${v}`
      })
      /* responsive: a large fixed width becomes "full width, up to that size", so it fits a phone */
      attrs = attrs.replace(/(?<![\w-])width\s*:\s*(\d{3,})(?=\s*[,}])/g, (s, n) => {
        if (Number(n) < 320) return s
        note("Responsive", `${label} fixed width ${n}px → full width, up to ${n}px`)
        return `width: "100%", maxWidth: ${n}`
      })
      attrs = attrs.replace(/borderRadius\s*:\s*(\d+)/g, (s, n) => {
        if (pol("shape") === "keep") return s
        const v = snapRadius(Number(n))
        if (v === Number(n)) return s
        note("Tokens and brand", `${label} radius ${n}px → ${v}px`, "shape")
        return `borderRadius: ${v}`
      })
      attrs = attrs.replace(/\b(padding|margin|gap|paddingInline|paddingBlock)\s*:\s*(\d+)(?=\s*[,}])/g, (s, prop, n) => {
        if (pol("shape") === "keep") return s
        const v = Number(n) === 0 ? 0 : snapGrid(Number(n))
        if (v === Number(n)) return s
        note("Tokens and brand", `${label} ${prop} ${n}px → ${v}px (4px grid)`, "shape")
        return `${prop}: ${v}`
      })

      /* brand: hex colours in Tailwind arbitrary classes */
      attrs = attrs.replace(/\b(bg|text|border)-\[(#[0-9a-f]{3,6})\]/gi, (_s, kind: string, h: string) => {
        const rgb = hexToRgb(h)
        const tok = kind === "bg" ? nearest(rgb, SURFACE) : kind === "text" ? textOn(rgb, surfaces()) : nearest(rgb, BORDER)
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
        if (v === Number(n) && !name) return s
        const to = name ? `text-${name}` : `text-[${v}px]`
        note(Number(n) < cfg.minText ? "Accessibility" : "Tokens and brand", `${label} text-[${n}px] → ${to}${v === Number(n) ? " (same size, on the scale)" : ""}`, "type-size")
        return to
      })

      /* accessibility: things you click are buttons, at least 44px */
      // Adds classes without ever writing a second className: a string gets them appended, an expression
      // (cn(...), a condition) is wrapped so its result keeps them.
      const addClass = (cls: string) => void (attrs = addClassTo(attrs, cls))
      const target = pol("touch-target") === "hit-area" ? "relative after:absolute after:-inset-1 after:content-['']" : "min-h-11 min-w-11"
      if ((name === "div" || name === "span") && /\bonClick=/.test(attrs) && !/\brole=/.test(attrs)) {
        rename = "button"
        attrs = ` type="button"` + attrs
        addClass(target)
        note("Accessibility", `clickable <${name}> → <button> with a 44px ${pol("touch-target") === "hit-area" ? "hit area" : "minimum size"}`, "touch-target")
      }
      /* policy "touch-target": buttons sized under 44px */
      if (name === "button" && /\b(?:h|size|min-h)-(?:7|8|9|10)\b/.test(attrs)) {
        if (pol("touch-target") === "grow") {
          attrs = attrs.replace(/\b(h|size|min-h)-(?:7|8|9|10)\b/g, "$1-11")
          note("Accessibility", `${label} grown to 44px`, "touch-target")
        } else if (!/after:absolute/.test(attrs)) {
          addClass(target)
          note("Accessibility", `${label} keeps its size, with a 44px hit area`, "touch-target")
        }
      }
      // Only a button that can be disabled (it takes `disabled`, or passes its props on) gets a disabled look: on one
      // that never is, the classes would do nothing and the missing state would look handled. Those stay for AI fix.
      const canDisable = /\bdisabled\b(?!:)/.test(attrs) || /\{\.\.\.\w+\}/.test(attrs)
      if ((name === "button" || rename === "button") && !/disabled:/.test(attrs) && canDisable) {
        const muted = ["ink-3", "muted-foreground"].find((t) => cfg.text?.includes(t))
        addClass(pol("disabled-state") === "muted" && muted ? `disabled:cursor-not-allowed disabled:text-${muted} disabled:opacity-70` : "disabled:opacity-45 disabled:cursor-not-allowed")
        note("States", `${rename ? "<button>" : label} gets a disabled style`, "disabled-state")
      }
      if (name === "img" && !/\balt=/.test(attrs) && pol("images") === "decorative") {
        attrs = ` alt=""` + attrs
        note("Accessibility", "<img> gets alt=\"\" (decorative). Describe it instead if it carries meaning", "images")
      }
      // A field with no label gets one from its own placeholder. With no placeholder there is nothing true to say,
      // so nothing is invented (the finding stays, for AI fix or a person); a hidden field needs no label at all.
      if (/^(textarea|input|select)$/.test(name) && !/\baria-label|\bid=/.test(attrs) && !/\btype=["']hidden["']/.test(attrs)) {
        const ph = attrs.match(/placeholder="([^"]*)"/)?.[1]?.replace(/\.+$/, "")
        if (ph) {
          const text = ph.charAt(0).toUpperCase() + ph.slice(1)
          attrs = ` aria-label="${text}"` + attrs
          note("Accessibility", `<${name}> gets a label: "${text}"`)
        }
      }
      /* policy "photo-text": text over a photo is white, and its scrim is strong enough */
      if (overPhoto && pol("photo-text") !== "keep") {
        attrs = attrs.replace(/(^|[\s"'`])((?:[\w-]+:)*)text-([a-z][\w-]*)(?=[\s"'`])/g, (m, pre: string, variant: string, tok: string) => {
          if (tok === "white" || !hex.has(tok) || variant) return m
          note("Accessibility", `${label} text-${tok} over a photo → text-white`, "photo-text")
          return `${pre}text-white`
        })
        if (pol("photo-text") === "white-and-scrim" && /\babsolute\b/.test(attrs) && /\binset-0\b/.test(attrs) && (selfClosing || /photo-scrim|from-|bg-(obsidian|black|ink)\//.test(attrs))) {
          const weak = attrs.match(/\bbg-(obsidian|black|ink)\/(\d{1,2})\b/)
          if (weak && Number(weak[2]) < 40) {
            attrs = attrs.replace(weak[0], `bg-${weak[1]}/40`)
            note("Accessibility", `${label} scrim ${weak[0]} → bg-${weak[1]}/40`, "photo-text")
          } else if (!weak && /photo-scrim/.test(attrs)) {
            addClass("bg-obsidian/40")
            note("Accessibility", `${label} scrim gets bg-obsidian/40 under it`, "photo-text")
          }
        }
      }
      /* policy "scroll-region": a horizontal scroller the keyboard can reach */
      if (pol("scroll-region") === "region" && /\boverflow-x-auto\b/.test(attrs) && !/\btabIndex=|\brole=/.test(attrs)) {
        const named = parent?.heading ?? "More to see"
        attrs = ` tabIndex={0} role="region" aria-label="${named.replace(/"/g, "")}"` + attrs
        addClass("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sea")
        note("Accessibility", `${label} scroller → focusable region “${named}”`, "scroll-region")
      }
      /* policy "glass-surface": a see-through white surface under light text */
      if (light && pol("glass-surface") !== "keep")
        attrs = attrs.replace(/\b((?:[\w-]+:)*)bg-white\/(\d{1,2})\b/g, (m, variant: string, n: string) => {
          if (Number(n) > 40) return m
          const to = pol("glass-surface") === "solid" ? `${variant}bg-ink` : `${variant}bg-ink/${Math.min(60, Number(n) + 25)}`
          note("Accessibility", `${label} ${m} → ${to} under light text`, "glass-surface")
          return to
        })
      /* policy "translucent-text": faded text colour classes (text-white/70) */
      if (pol("translucent-text") !== "keep")
        attrs = attrs.replace(/\b((?:[\w-]+:)*text-(?!\[)[a-z]+(?:-[a-z0-9]+)*)\/(\d{1,2})\b/g, (m, cls: string, n: string) => {
          if (Number(n) >= 90 || /^text-(xs|sm|base|lg|\dxl)$/.test(cls)) return m
          const to = pol("translucent-text") === "solid" ? cls : `${cls}/90`
          note("Accessibility", `${label} ${m} → ${to}`, "translucent-text")
          return to
        })
      // tidy commas left behind by removals
      attrs = attrs.replace(/\{\{\s*,/g, "{{ ").replace(/,\s*,/g, ",").replace(/,\s*\}\}/g, " }}").replace(/style=\{\{\s*\}\}/g, "")
    }

    out += code.slice(last, at) + `<${rename ?? name}${attrs}${selfClosing ? "/>" : ">"}`
    last = end
    if (!selfClosing) stack.push({ name, rename, bg, light, overPhoto })
  }
  out += code.slice(last)
  return { code: out, changes }
}

/* ───────────────────────── restyle by role ───────────────────────── */

/** The `style={{ … }}` attribute: its text and where it sits in the attribute string. */
function styleAttr(attrs: string): { start: number; end: number; body: string } | null {
  const at = attrs.search(/\bstyle=\{\{/)
  if (at < 0) return null
  let depth = 0
  for (let i = attrs.indexOf("{", at); i < attrs.length; i++) {
    if (attrs[i] === "{") depth++
    else if (attrs[i] === "}" && --depth === 0) return { start: at, end: i + 1, body: attrs.slice(attrs.indexOf("{{", at) + 2, i - 1) }
  }
  return null
}

/**
 * Second pass: give each element the app's own styling for its role, instead of patched values.
 * Inline styles go; classes come from the project's recipes; the main action and images become the
 * library's components; repeated choices get a real selected state (aria-pressed) styled by the recipe.
 */
export function restyleByRole(code: string, r: Recipes, projectId: string): { code: string; changes: Change[] } {
  const changes: Change[] = []
  const note = (detail: string) => changes.push({ rule: "App styles", detail, policy: "theme-alignment" })
  const imports = new Map<string, Set<string>>()
  const use = (c: ComponentRecipe) => imports.set(c.from, (imports.get(c.from) ?? new Set()).add(c.component))
  const stack: Array<{ name: string; rename?: string }> = []
  let out = ""
  let last = 0
  let rootDone = false

  for (const m of code.matchAll(TAG)) {
    const at = m.index!
    if (at < last) continue
    const [, closing, name] = m
    if (closing) {
      const idx = stack.map((f) => f.name).lastIndexOf(name)
      if (idx >= 0) {
        const f = stack[idx]
        stack.length = idx
        if (f.rename) {
          out += code.slice(last, at) + `</${f.rename}`
          last = at + 2 + name.length
        }
      }
      continue
    }
    if (/[\w)\]]$/.test(code.slice(Math.max(0, at - 1), at))) continue
    const { end, selfClosing } = tagEnd(code, at)
    let attrs = code.slice(at + 1 + name.length, end - (selfClosing ? 2 : 1))
    if (!/^[a-z]/.test(name)) {
      out += code.slice(last, at) + `<${name}${attrs}${selfClosing ? "/>" : ">"}`
      last = end
      if (!selfClosing) stack.push({ name })
      continue
    }
    const style = styleAttr(attrs)
    const s = style?.body ?? ""
    const dropStyle = () => {
      const st = styleAttr(attrs)
      if (st) attrs = attrs.slice(0, st.start).trimEnd() + attrs.slice(st.end)
    }
    const setClass = (cls: string) => {
      attrs = attrs.replace(/\s*className="[^"]*"/, "")
      attrs = ` className="${cls}"` + attrs
    }
    const label = `<${name}>`
    let rename: string | undefined
    let tagName = name

    const isRoot = !rootDone && stack.every((f) => !/^[a-z]/.test(f.name))
    if (isRoot) rootDone = true
    const repeated = /\bkey=/.test(attrs)
    // Never restyle what the rules cannot read safely: classes computed in code (cn(...), a condition), or
    // inline styles that carry layout or position (a grid, an overlay, a sliding track). Those keep working as written.
    const dynamicClass = /\bclassName=\{/.test(attrs)
    const layoutStyle = !!style && /\b(display|grid\w*|position|inset|top|left|right|bottom|width|height|minHeight|maxHeight|flex\w*|transform|translate|zIndex|overflow)\s*:/.test(style.body)
    if (dynamicClass || layoutStyle || isRoot) {
      out += code.slice(last, at) + `<${name}${attrs}${selfClosing ? "/>" : ">"}`
      last = end
      if (!selfClosing) stack.push({ name })
      continue
    }
    // Only restyle what is off the system: inline styles, hard-coded values, or no styling at all.
    // Elements already styled with the app's classes (by you or an AI fix) are left as they are.
    const offSystem = !!style || /\b(?:bg|text|border)-\[#|\btext-\[\d+(?:\.\d+)?px\]/.test(attrs.replace(/text-\[(?:12|13|13\.5|14|14\.5|15|16|17|22|26|38|56|64)px\]/g, "")) || !/\bclassName=/.test(attrs)

    if (!offSystem && name !== "img") {
      // keep it
    } else if (isRoot && r.card && /^(div|section|article|form|aside)$/.test(name)) {
      const max = s.match(/maxWidth\s*:\s*(\d+)/)?.[1]
      dropStyle()
      setClass(max ? r.card.replace(/max-w-\[\d+px\]/, `max-w-[${max}px]`) : r.card)
      note(`${label} → the app's card surface`)
    } else if (/^h[1-4]$/.test(name) && r.heading) {
      dropStyle()
      setClass(r.heading)
      note(`${label} → the app's heading style`)
    } else if (name === "p" && r.body) {
      dropStyle()
      setClass(r.body)
      note(`${label} → the app's body text`)
    } else if (/^(span|small)$/.test(name) && r.caption && /display\s*:\s*["']block|fontSize/.test(s)) {
      dropStyle()
      setClass(r.caption)
      note(`${label} → the app's caption text`)
    } else if (/^(textarea|input)$/.test(name) && r.input) {
      dropStyle()
      setClass(r.input + (name === "textarea" ? " min-h-24" : ""))
      note(`${label} → the app's text field`)
    } else if (name === "img" && r.image) {
      dropStyle()
      attrs = attrs.replace(/\s*className=("[^"]*"|\{[^}]*\})/, "")
      if (r.image.className) attrs += ` className="${r.image.className}"`
      tagName = r.image.component
      use(r.image)
      note(`<img> → the library's ${r.image.component}`)
    } else if (name === "button" && repeated && r.choice) {
      // a repeated toggle: its "selected" background becomes a real state the app styles
      const cond = s.match(/background(?:Color)?\s*:\s*([^?,{}]+?)\s*\?/)?.[1]?.trim()
      dropStyle()
      setClass(r.choice)
      if (cond && !/\baria-pressed=/.test(attrs)) attrs += ` aria-pressed={${cond}}`
      if (!/\btype=/.test(attrs)) attrs = ` type="button"` + attrs
      note(`repeated <button> → the app's choice style${cond ? `, selected when ${cond} (aria-pressed)` : ""}`)
    } else if (name === "button" && !repeated && r.action) {
      dropStyle()
      attrs = attrs.replace(/\s*className=("[^"]*"|\{[^}]*\})/, "").replace(/\s*type="button"/, "")
      if (r.action.props) attrs += ` ${r.action.props}`
      tagName = r.action.component
      rename = r.action.component
      use(r.action)
      note(`<button> → the library's ${r.action.component}`)
    } else if (name === "div" && style) {
      // layout containers keep their layout, as the app's classes
      const cls = [/display\s*:\s*["']flex/.test(s) ? (stack.length && r.choiceGroup && /\.map\(/.test(code.slice(end, end + 400)) ? r.choiceGroup : "flex gap-2") : ""].filter(Boolean).join(" ")
      dropStyle()
      if (cls) setClass(cls)
      note(`${label} inline layout → classes`)
    }

    out += code.slice(last, at) + `<${tagName}${attrs}${selfClosing ? "/>" : ">"}`
    last = end
    if (!selfClosing) stack.push({ name, rename })
  }
  out += code.slice(last)

  // import the library components the recipes used
  for (const [from, names] of imports) {
    const spec = `@repo/${projectId}/${from}`
    const existing = out.match(new RegExp(`import \\{([^}]*)\\} from "${spec.replace(/[/.]/g, "\\$&")}"`))
    if (existing) {
      const have = new Set(existing[1].split(",").map((x) => x.trim()).filter(Boolean))
      for (const n of names) have.add(n)
      out = out.replace(existing[0], `import { ${[...have].join(", ")} } from "${spec}"`)
    } else {
      const lastImport = [...out.matchAll(/^import .*$/gm)].pop()
      const line = `import { ${[...names].join(", ")} } from "${spec}"`
      out = lastImport ? out.slice(0, lastImport.index! + lastImport[0].length) + "\n" + line + out.slice(lastImport.index! + lastImport[0].length) : line + "\n" + out
    }
  }
  return { code: out, changes }
}

/* ───────────────────────── CSS-in-JS ───────────────────────── */

/**
 * The one rule that is safe in a CSS-in-JS codebase: a hard-coded colour that is exactly a theme constant's value
 * becomes that constant (imported from the theme module). Anything that needs a different colour is a design
 * choice: AI fix, following the same policies.
 */
export function autofixCssInJs(code: string, tokens: Array<{ name: string; value: string; export?: string; module?: string }>, projectId: string): { code: string; changes: Change[] } {
  const changes: Change[] = []
  // when two constants share a value, the first declared wins, and the change says which others it could have been
  const byValue = new Map<string, (typeof tokens)[number]>()
  const twins = new Map<string, string[]>()
  for (const t of tokens.filter((t) => t.export && t.module && /^#[0-9a-f]{3,8}$/i.test(t.value))) {
    const k = t.value.toLowerCase()
    if (byValue.has(k)) twins.set(k, [...(twins.get(k) ?? []), t.export!])
    else byValue.set(k, t)
  }
  const used = new Map<string, Set<string>>()
  // only inside style objects: `prop: "#hex"`, never in JSX text or other strings
  const out = code.replace(/(\b[a-zA-Z]+\s*:\s*)(["'`])(#[0-9a-fA-F]{3,8})\2/g, (m, pre: string, _q: string, hex: string) => {
    const t = byValue.get(hex.toLowerCase())
    if (!t) return m
    used.set(t.module!, (used.get(t.module!) ?? new Set()).add(t.export!))
    const also = twins.get(hex.toLowerCase())
    changes.push({ rule: "Tokens and brand", detail: `${hex} → ${t.export} (the theme's constant with that value${also ? `; ${also.join(", ")} has it too` : ""})`, policy: "colour-tokens" })
    return `${pre}${t.export}`
  })
  let result = out
  for (const [module, names] of used) {
    const spec = `@repo/${projectId}/${module}`
    const existing = result.match(new RegExp(`import \\{([^}]*)\\} from ["']${spec.replace(/[/.]/g, "\\$&")}["']`))
    if (existing) {
      const have = new Set(existing[1].split(",").map((x) => x.trim()).filter(Boolean))
      names.forEach((n) => have.add(n))
      result = result.replace(existing[0], `import { ${[...have].join(", ")} } from "${spec}"`)
    } else {
      const lastImport = [...result.matchAll(/^import [^\n]*$/gm)].pop()
      const line = `import { ${[...names].join(", ")} } from "${spec}"`
      result = lastImport ? result.slice(0, lastImport.index! + lastImport[0].length) + "\n" + line + result.slice(lastImport.index! + lastImport[0].length) : line + "\n" + result
    }
  }
  return { code: result, changes }
}

/* ───────────────────────── plain CSS (page projects) ───────────────────────── */

type Theme = { id: string; name: string; scope: string; appearances: Array<{ id: string; name: string; selector: string; tokens: Array<{ name: string; value: string }> }> }

/** A colour as "r,g,b,a" (hex or rgb()/rgba()), or null for anything else (variables, keywords, gradients). */
export function colourKey(v: string): string | null {
  const s = v.trim().toLowerCase()
  let m = s.match(/^#([0-9a-f]{3,8})$/)
  if (m) {
    let h = m[1]
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("")
    if (h.length !== 6 && h.length !== 8) return null
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
    return `${n(0)},${n(2)},${n(4)},${h.length === 8 ? Math.round((n(6) / 255) * 100) / 100 : 1}`
  }
  m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/)
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    return `${Math.round(+m[1])},${Math.round(+m[2])},${Math.round(+m[3])},${Math.round(a * 100) / 100}`
  }
  return null
}
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g

/** Every rule in a stylesheet (innermost blocks, so rules inside @media count), with where it is. */
export function cssRules(css: string): Array<{ selector: string; body: string; start: number; bodyStart: number; line: number }> {
  const out = []
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (c) => " ".repeat(c.length))
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim()
    if (selector.startsWith("@")) continue
    const start = m.index! + m[1].length - m[1].trimStart().length
    out.push({ selector, body: m[2], start, bodyStart: m.index! + m[1].length + 1, line: css.slice(0, start).split("\n").length })
  }
  return out
}

/** The class names a component is made of: those in its selector (".stat-card" → stat-card). */
export const classesOf = (selector: string) => [...new Set([...selector.matchAll(/\.([\w-]+)/g)].map((m) => m[1]))]
/** Does a rule style the component: its selector names one of the component's classes. */
export const stylesComponent = (ruleSelector: string, classes: string[]) => classes.some((c) => new RegExp(`\\.${c.replace(/[-]/g, "\\-")}(?![\\w-])`).test(ruleSelector))

/**
 * Is a component inside its theme's scope on the page, so the theme's variables reach it? Its root is the scope
 * itself or written inside it (".developer-panel .inspector-card"). A root named on its own (".developer-peek") is
 * taken to be outside: the canvas checks that on the running page and says so when it is.
 */
export function inScope(rootSelector: string, theme: Theme) {
  if (/^:root\b|^html\b/.test(theme.scope)) return true
  const scopes = theme.scope.split(",").map((s) => s.trim())
  return rootSelector.split(",").every((part) => scopes.some((sc) => part.trim() === sc || part.trim().startsWith(`${sc} `) || part.includes(` ${sc} `)))
}

/** The job a theme variable's name says it does: a surface to draw on, a line, or (anything else that is a colour) text and marks. */
export function cssTokenRole(name: string): "text" | "surface" | "border" {
  if (/(border|separator|divider|line|outline|ring|stroke)/.test(name)) return "border"
  if (/(background|(^|-)bg($|-)|surface|canvas|card|panel|paper|soft|material|popover|solid|wash|fill)/.test(name) || name === "muted") return "surface"
  return "text"
}
/** Is a selector about something you press: a button, a link, a tab, a field (by its element or its class's name)? */
export function cssControl(selector: string): boolean {
  const last = selector.trim().split(/\s+|>/).pop() ?? ""
  return /^(button|a|select|input|summary|textarea)\b/.test(last) || /(button|btn|link|tab|chip|toggle|nav-item|control|trigger|action|close|pill)/.test(last)
}

/**
 * Autofix for an app styled with plain CSS, on one component's rules, within its own theme:
 * - a hard-coded colour that is exactly one of the theme's variables becomes that variable (policy: colour-tokens),
 *   and one that is near a variable doing the same job (text, surface, border) becomes that one;
 * - text too faint to read on the theme's surfaces becomes the nearest text colour that can be read (text-contrast),
 *   unless the component draws its own surface, which the rule cannot see through;
 * - a control held under 44px by its own min-height gets 44px (touch-target), and text under 12px gets 12px (type-size).
 * Only where the variable reaches the element (the rule is inside the theme's scope), and never with another
 * theme's variables. In a theme with several appearances (light, dark), the literal must be the variable's value in
 * the first one: then the component keeps its look there and follows the others.
 */
export function autofixCss(css: string, o: { selector: string; rules?: string[]; theme?: Theme; themes: Theme[]; policies: PolicyChoices }): { code: string; changes: Change[]; notes: string[] } {
  const changes: Change[] = []
  const theme = o.theme
  if (!theme || chosen(o.policies, "colour-tokens") !== "nearest") return { code: css, changes, notes: [] }
  const classes = classesOf(o.selector)
  const byValue = new Map<string, string>()
  for (const t of theme.appearances[0]?.tokens ?? []) {
    const k = colourKey(t.value)
    if (k && !byValue.has(k)) byValue.set(k, t.name)
  }
  const edits: Array<{ at: number; len: number; text: string }> = []
  const notes = new Set<string>()
  // the component's rules as the scan found them (its classes, limited to its theme's copy of shared ones)
  const own = o.rules ? new Set(o.rules.map((x) => x.replace(/\s+/g, " ").trim())) : null
  const mine = cssRules(css).filter((r) => (own ? own.has(r.selector.replace(/\s+/g, " ").trim()) : stylesComponent(r.selector, classes)) && r.selector !== theme.scope && !theme.appearances.some((a) => a.selector === r.selector))
  // The theme's colours by the job their name says they do (cssTokenRole), for a literal that is no token's value:
  // a colour is only ever replaced by a token of the same job (text by a text colour, a fill by a surface).
  const roles = { text: [] as Array<{ name: string; rgb: RGB }>, surface: [] as Array<{ name: string; rgb: RGB }>, border: [] as Array<{ name: string; rgb: RGB }> }
  for (const t of theme.appearances[0]?.tokens ?? []) {
    const k = colourKey(t.value)?.split(",").map(Number)
    if (k && k[3] === 1) roles[cssTokenRole(t.name)].push({ name: t.name, rgb: [k[0], k[1], k[2]] })
  }
  // what text sits on, when the component draws no surface of its own: the theme's page and card surfaces
  const pageSurfaces = roles.surface.filter((t) => /^(background|bg|surface|canvas|card|page|paper)$/.test(t.name))
  // (a surface the component draws itself: in the rule the text colour is in, or in its root's own rule. A hover or
  // selected state's fill says nothing about what the resting text sits on.)
  const drawsSurface = (body: string) => /(?:^|[;\s])background(?:-color)?\s*:\s*(?!\s|transparent|none|inherit|initial|unset)/.test(body)
  const rootDraws = mine.some((r) => r.selector.split(",").some((x) => x.trim() === o.selector) && drawsSurface(r.body))
  const contrastPolicy = chosen(o.policies, "text-contrast")
  const nearest = (rgb: RGB, list: Array<{ name: string; rgb: RGB }>) => list.map((t) => ({ t, d: distance(rgb, t.rgb) })).sort((x, y) => x.d - y.d)[0]
  for (const r of mine) {
    const where = r.selector.split(",")[0].trim()
    const ownSurface = rootDraws || drawsSurface(r.body)
    for (const d of r.body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) {
      const prop = d[1]
      if (prop.startsWith("--")) continue
      const valueAt = r.bodyStart + d.index! + d[0].indexOf(d[2])
      // policy "touch-target" (grow): a control whose own rule holds it under 44px is given 44px
      const px = /^(\d+(?:\.\d+)?)px$/.exec(d[2].trim())
      if (prop === "min-height" && px && +px[1] >= 16 && +px[1] < 44 && cssControl(where) && chosen(o.policies, "touch-target") === "grow") {
        edits.push({ at: valueAt, len: d[2].length, text: d[2].replace(px[0], "44px") })
        changes.push({ rule: "Accessibility", detail: `${where} { min-height }: ${px[0]} → 44px, so it is easy to tap`, policy: "touch-target" })
        continue
      }
      // policy "type-size": text under 12px goes up to 12px (both options do this)
      if (prop === "font-size") {
        const rem = /^(0?\.\d+)rem$/.exec(d[2].trim())
        const small = px && +px[1] < 12 ? "12px" : rem && +rem[1] < 0.75 ? ".75rem" : null
        if (small) {
          edits.push({ at: valueAt, len: d[2].length, text: d[2].replace((px ?? rem)![0], small) })
          changes.push({ rule: "Accessibility", detail: `${where} { font-size }: ${(px ?? rem)![0]} → ${small} (the smallest size that reads)`, policy: "type-size" })
          continue
        }
      }
      const role = prop === "color" ? "text" : /^background(-color)?$/.test(prop) ? "surface" : /^(border|outline)(-\w+)*(-color)?$/.test(prop) ? "border" : null
      for (const lit of d[2].matchAll(COLOUR_LITERAL)) {
        const key = colourKey(lit[0])
        const name = key && byValue.get(key)
        if (!name) {
          // not one of the theme's values: its nearest colour for the same job, when it is near, or (for text that
          // cannot be read on the theme's surfaces) the nearest text colour that can
          const k = key?.split(",").map(Number)
          if (!k || k[3] !== 1 || !role || !inScope(o.selector, theme)) continue
          const rgb: RGB = [k[0], k[1], k[2]]
          const at = valueAt + lit.index!
          if (role === "text" && !ownSurface && pageSurfaces.length && contrastPolicy !== "darken-surface" && pageSurfaces.some((sf) => contrast(rgb, sf.rgb) < 4.5)) {
            const readable = roles.text.filter((t) => pageSurfaces.every((sf) => contrast(t.rgb, sf.rgb) >= 4.5))
            const pick = contrastPolicy === "strongest-token" ? readable.map((t) => ({ t, d: -Math.min(...pageSurfaces.map((sf) => contrast(t.rgb, sf.rgb))) })).sort((x, y) => x.d - y.d)[0] : nearest(rgb, readable)
            if (pick) {
              edits.push({ at, len: lit[0].length, text: `var(--${pick.t.name})` })
              changes.push({ rule: "Accessibility", detail: `${where} { color }: ${lit[0]} is too faint on the theme's surfaces → var(--${pick.t.name})`, policy: "text-contrast" })
            }
            continue
          }
          const near = nearest(rgb, roles[role])
          if (near && near.d <= 0.05) {
            edits.push({ at, len: lit[0].length, text: `var(--${near.t.name})` })
            changes.push({ rule: "Theme colour", detail: `${where} { ${prop} }: ${lit[0]} → var(--${near.t.name}) (the theme's nearest ${role} colour)`, policy: "colour-tokens" })
          }
          continue
        }
        if (!inScope(o.selector, theme)) {
          notes.add(`${r.selector.split(",")[0].trim()} is outside ${theme.scope}, where the ${theme.name} theme's variables are defined, so ${lit[0]} cannot become var(--${name}) here. Bring it into the theme's scope (AI fix).`)
          continue
        }
        edits.push({ at: r.bodyStart + d.index! + d[0].indexOf(d[2]) + lit.index!, len: lit[0].length, text: `var(--${name})` })
        changes.push({ rule: "Theme colour", detail: `${r.selector.split(",")[0].trim()} { ${prop} }: ${lit[0]} → var(--${name}) (${theme.name} theme)`, policy: "colour-tokens" })
      }
    }
  }
  let code = css
  for (const e of edits.sort((a, b) => b.at - a.at)) code = code.slice(0, e.at) + e.text + code.slice(e.at + e.len)
  // what the rule could not do is not a change: the scanner's findings say it, and AI fix is offered for it
  return { code, changes, notes: [...notes] }
}

/**
 * Plain HTML (page projects), policy scroll-region: an element the component's CSS makes scroll (overflow auto or
 * scroll) with no tab stop of its own gets tabindex="0", so the keyboard can scroll it. Only where it already has a
 * name (aria-label or aria-labelledby) and a role: naming it needs judgment, which is AI fix's job.
 * Works on the page and on the template strings scripts write markup with.
 */
export function autofixMarkup(code: string, o: { rules: Array<{ selector: string; body: string }>; policies: PolicyChoices }): { code: string; changes: Change[] } {
  const changes: Change[] = []
  if (chosen(o.policies, "scroll-region") !== "region") return { code, changes }
  const scrollers = new Set<string>()
  for (const r of o.rules)
    if (/overflow(-y|-x)?\s*:\s*(auto|scroll)/.test(r.body))
      for (const sel of r.selector.split(","))
        // the element the rule is about: the last compound, when it is a plain class
        { const last = sel.trim().split(/\s+|>/).pop() ?? ""; const m = last.match(/^\.([\w-]+)$/); if (m) scrollers.add(m[1]) }
  let out = code
  for (const cls of scrollers) {
    out = out.replace(new RegExp(`<([a-z]+)\\b([^<>]*\\bclass="[^"]*(?<![\\w-])${cls}(?![\\w-])[^"]*"[^<>]*)>`, "g"), (tag, name: string, attrs: string) => {
      if (/\btabindex=/.test(attrs) || !/\baria-label(ledby)?=/.test(attrs) || !/\brole=/.test(attrs)) return tag
      changes.push({ rule: "Scrolling area", detail: `<${name} class="…${cls}…"> scrolls: tabindex="0" so the keyboard can reach it`, policy: "scroll-region" })
      return `<${name}${attrs} tabindex="0">`
    })
  }
  return { code: out, changes }
}

/* ───────────────────────── consistency (scripts/consistency.mjs) ───────────────────────── */

export type FamilyDeviation = { family: string; label: string; prop: "border" | "shadow" | "ring"; value: string; majority: string; agree: number; of: number; file: string; line: number; cls: string }
const PROP_TOKEN: Record<FamilyDeviation["prop"], RegExp> = {
  border: /^(border(-(?:[trblxy]|[0-9]+|\[[^\]]+\]|[trblxy]-[0-9]+|0|none|solid|dashed|dotted))?|border-(?![trblxy]$|[0-9]+$|collapse$|separate$|spacing)[\w-]+(\/\d+)?)$/,
  shadow: /^shadow(-[\w[\]./-]+)?$/,
  ring: /^ring(-[\w[\]./-]+)?$/,
}
/** A class list with one property set as its family's majority does: its own classes for that property swapped. */
export function alignClasses(cls: string, prop: FamilyDeviation["prop"], majority: string): string {
  const kept = cls.split(/\s+/).filter((t) => t && (t.includes(":") || !PROP_TOKEN[prop].test(t)))
  const add = /^(no |its own )/.test(majority) ? [] : majority.split(/\s+/)
  return [...kept, ...add].join(" ")
}
/** Policy "consistency": the class lists in this code that differ from their family, aligned with the majority. */
export function alignToFamilies(code: string, deviations: FamilyDeviation[]): { code: string; changes: Change[] } {
  const changes: Change[] = []
  let out = code
  // a class list can differ in several properties (no border and no shadow): each alignment starts from what the
  // previous one left
  const now = new Map<string, string>()
  for (const d of deviations) {
    const cls = now.get(d.cls) ?? d.cls
    const from = `"${cls}"`
    if (!out.includes(from)) continue
    const next = alignClasses(cls, d.prop, d.majority)
    if (next === cls) continue
    now.set(d.cls, next)
    out = out.split(from).join(`"${next}"`)
    changes.push({ rule: "Consistency", detail: `${d.label}: ${d.value} → ${d.majority} (as ${d.agree} of ${d.of} have it)`, policy: "consistency" })
  }
  return { code: out, changes }
}

/** A shadcn lint finding (scripts/ui-lint.mjs), as the scan saves it. */
export type LintFinding = { file: string; line: number; rule: string; message: string }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
/** The policy a class's value is governed by: text sizes by type-size, the rest (radii, sizes, spacing) by shape. */
const lintPolicy = (cls: string) => (/(^|:)text-\[/.test(cls) ? "type-size" : "shape")

/**
 * The linter's own replacements for arbitrary values (no-arbitrary-values):
 * - "Use X instead (same value, on the scale)": always swapped, it looks exactly the same;
 * - "Nearest on the scale: A (n px), B (m px)": swapped to the nearer one (the larger on a tie, for readability) when
 *   the policy for that value (type-size, shape) is "snap"; left as it is under "keep".
 * Values with no step on the scale (z-[var(--z-nav)], calc and env values) are left for a person to settle.
 */
const PALETTE_HUE: Record<string, number> = { red: 0, orange: 25, amber: 38, yellow: 48, lime: 85, green: 142, emerald: 160, teal: 173, cyan: 190, sky: 200, blue: 217, indigo: 239, violet: 258, purple: 270, fuchsia: 292, pink: 330, rose: 350 }
/** What a hue says when it is used for meaning, and the token names themes give that meaning. */
const MEANING: Array<{ hues: string[]; tokens: string[] }> = [
  { hues: ["red", "rose"], tokens: ["destructive", "danger", "error"] },
  { hues: ["green", "emerald"], tokens: ["success", "positive"] },
  { hues: ["amber", "yellow"], tokens: ["warning", "caution"] },
  { hues: ["blue", "sky"], tokens: ["info"] },
]
const BRAND = ["primary", "accent", "brand"]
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
const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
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
