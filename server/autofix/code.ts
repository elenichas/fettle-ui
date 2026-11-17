/**
 * Autofix for a React component: it walks the JSX opening and closing tags with a small scanner (not a full parser),
 * keeping a stack so it knows each element's ancestors: the background a text sits on, and which closing tag belongs
 * to a renamed element.
 */
import { chosen, type PolicyChoices } from "../../src/project/fixes/policies.ts"
import { RGB, contrast, distance, hexToRgb } from "./colour.ts"
import { TAG, addClassTo, tagEnd } from "./jsx.ts"
import { AutofixConfig, Change } from "./types.ts"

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
