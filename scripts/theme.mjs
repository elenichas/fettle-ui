/**
 * The app's theme, everything the scanner can tell about it, and where the code departs from it.
 *
 * themeOf(css): what the theme defines, read from the app's stylesheet: its colours (the palette and the roles the
 * components use, each with the colour it resolves to), its type scale and radius scale (the app's own steps, or
 * Tailwind's defaults where the app keeps them), fonts, shadows, easing, layers, the app's own utilities, and its
 * other appearances (.dark). Nothing here is a finding.
 *
 * shapesOf(libraryButtons): what the library's components settle that the CSS does not, such as the corners of a
 * button. The theme in practice.
 *
 * driftOf(...): where the code departs from both, as findings on the Theme entry: text sizes and radii typed by hand,
 * colours outside the theme, hand-written buttons shaped unlike the library's. Each names the values, how often and
 * where, and the theme's nearest step, so aligning it is one decision for the whole app, not one per component.
 */

/* ─── Tailwind v4's defaults: what an app gets for every step it does not set itself ─── */

const TW_TEXT = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30, "4xl": 36, "5xl": 48, "6xl": 60, "7xl": 72, "8xl": 96, "9xl": 128 }
const TW_RADIUS = { xs: 2, sm: 4, md: 6, lg: 8, xl: 12, "2xl": 16, "3xl": 24, "4xl": 32 }
const TW_PALETTE = "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone"

/** Each `selector { … }` block's custom properties, in order (first value of a name wins within a selector). */
function blocks(css) {
  const out = []
  css = css.replace(/\/\*[\s\S]*?\*\//g, "")
  // a block whose body holds no nested braces: :root { … }, .dark { … }, @theme inline { … }
  for (const m of css.matchAll(/(^|[}\n;])\s*([^{}@;]*?|@theme[^{]*)\s*{([^{}]*)}/g)) {
    const selector = m[2].trim().replace(/\s+/g, " ")
    const vars = [...m[3].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => ({ name, value: value.trim() }))
    if (vars.length) out.push({ selector, vars })
  }
  return out
}

/** A CSS length in px, when it can be worked out: 0.875rem, 18px, calc(var(--radius) - 4px). */
export function toPx(value, vars = {}, depth = 0) {
  const v = String(value).trim()
  if (depth > 8) return null
  const ref = v.match(/^var\(--([\w-]+)\)$/)
  if (ref) return vars[ref[1]] != null ? toPx(vars[ref[1]], vars, depth + 1) : null
  const one = v.match(/^(-?[\d.]+)(px|rem|em)?$/)
  if (one) return Number(one[1]) * (one[2] === "rem" || one[2] === "em" ? 16 : 1)
  const calc = v.match(/^calc\((.+)\)$/)
  if (calc) {
    const terms = calc[1].match(/var\(--[\w-]+\)|-?[\d.]+(?:px|rem|em)?|[+-]/g) ?? []
    let total = 0
    let sign = 1
    for (const t of terms) {
      if (t === "+" || t === "-") {
        sign = t === "-" ? -1 : 1
        continue
      }
      const px = toPx(t, vars, depth + 1)
      if (px == null) return null
      total += sign * px
      sign = 1
    }
    return Math.round(total * 100) / 100
  }
  return null
}

const COLOUR = /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|oklab\(|lab\(|lch\(|color\(|white$|black$|transparent$)/i

/** A value with every var() followed to the end: var(--primary) → var(--sea) → #1c57f5. */
function resolve(value, vars, depth = 0) {
  const ref = String(value).trim().match(/^var\(--([\w-]+)\)$/)
  if (!ref || depth > 8 || vars[ref[1]] == null) return value
  return resolve(vars[ref[1]], vars, depth + 1)
}

export function themeOf(css) {
  const all = blocks(css)
  const root = all.filter((b) => /(^|,)\s*:root\b/.test(b.selector))
  const theme = all.filter((b) => b.selector.startsWith("@theme"))
  const vars = {}
  for (const b of [...root, ...theme]) for (const v of b.vars) if (vars[v.name] == null) vars[v.name] = v.value
  const themeVars = theme.flatMap((b) => b.vars)
  const rootVars = root.flatMap((b) => b.vars).filter((v, i, a) => a.findIndex((x) => x.name === v.name) === i)

  // colours: the palette is what is written as a colour; a role points at another variable or names one (white)
  const isColour = (v) => COLOUR.test(String(resolve(v.value, vars)).trim())
  const exposed = new Set(themeVars.filter((v) => v.name.startsWith("color-")).map((v) => v.name.slice(6)))
  const colourVars = rootVars.filter(isColour)
  const palette = colourVars.filter((v) => /^#|^rgb|^hsl|^oklch|^oklab|^lab|^lch|^color\(/i.test(v.value)).map((v) => ({ name: v.name, value: v.value, class: exposed.has(v.name) }))
  const roles = colourVars
    .filter((v) => !palette.some((p) => p.name === v.name))
    .map((v) => ({ name: v.name, value: v.value, resolved: resolve(v.value, vars), ref: v.value.match(/^var\(--([\w-]+)\)$/)?.[1], class: exposed.has(v.name) }))
  // colours set only in @theme (--color-brand: #…), not through :root
  for (const v of themeVars)
    if (v.name.startsWith("color-") && !colourVars.some((c) => c.name === v.name.slice(6)) && isColour(v))
      palette.push({ name: v.name.slice(6), value: resolve(v.value, vars), class: true })

  const scale = (prefix, defaults, unit) => {
    const own = themeVars.filter((v) => v.name.startsWith(prefix) && !v.name.includes("--")).filter((v) => !/--line-height|--letter-spacing|--font-weight/.test(v.name))
    const reset = own.some((v) => v.name === `${prefix}*` && v.value === "initial")
    const steps = new Map(reset ? [] : Object.entries(defaults).map(([k, px]) => [k, { name: `${unit}-${k}`, px, from: "tailwind" }]))
    for (const v of own) {
      const k = v.name.slice(prefix.length)
      if (!k || k === "*") continue
      steps.set(k, { name: `${unit}-${k}`, px: toPx(v.value, vars), value: v.value, from: "app" })
    }
    const list = [...steps.values()].sort((a, b) => (a.px ?? 0) - (b.px ?? 0))
    return { from: own.length ? (list.every((s) => s.from === "app") ? "app" : "both") : "tailwind", steps: list }
  }
  const typeScale = scale("text-", TW_TEXT, "text")
  const radii = scale("radius-", TW_RADIUS, "rounded")
  // the two ends every radius scale has
  radii.steps = [{ name: "rounded-none", px: 0, from: "tailwind" }, ...radii.steps, { name: "rounded-full", px: 9999, from: "tailwind" }]
  const base = rootVars.find((v) => v.name === "radius")
  if (base) radii.base = { value: base.value, px: toPx(base.value, vars) }

  const group = (re) => themeVars.filter((v) => re.test(v.name)).map((v) => ({ name: v.name, value: v.value }))
  const fonts = group(/^font-(?!weight)/)
  const shadows = group(/^(shadow|inset-shadow|drop-shadow)-/)
  const easing = [...group(/^ease-/), ...rootVars.filter((v) => /^ease-/.test(v.name)).map((v) => ({ name: v.name, value: v.value }))]
  const layers = group(/^z-/)
  const spacing = group(/^spacing/)
  const breakpoints = group(/^breakpoint-/)
  const known = /^(color-|text-|radius-|font-|shadow-|inset-shadow-|drop-shadow-|ease-|z-|spacing|breakpoint-)/
  const otherVars = [
    ...themeVars.filter((v) => !known.test(v.name)),
    ...rootVars.filter((v) => !isColour(v) && v.name !== "radius" && !/^ease-/.test(v.name)),
  ].map((v) => ({ name: v.name, value: v.value }))

  const utilities = [...css.matchAll(/(?:\/\*\s*([^*]+?)\s*\*\/\s*)?@utility\s+([\w-]+)\s*{/g)].map(([, note, name]) => ({ name, ...(note ? { note } : {}) }))
  // another appearance: a selector other than :root that sets the same variables (.dark, [data-theme=dark])
  const appearances = all
    .filter((b) => !root.includes(b) && !theme.includes(b) && b.vars.some((v) => vars[v.name] != null))
    .map((b) => ({ selector: b.selector, vars: b.vars.length, colours: b.vars.filter(isColour).map((v) => ({ name: v.name, value: v.value })) }))
  const darkVariant = /@custom-variant\s+dark\b/.test(css)

  return { colours: { palette, roles }, typeScale, radii, fonts, shadows, easing, layers, spacing, breakpoints, other: otherVars, utilities, appearances, darkVariant }
}

const radiusOf = (cls) => cls.match(/(?<![\w-])rounded(?:-(?:none|xs|sm|md|lg|xl|2xl|3xl|4xl|full|\[[^\]]+\]))?(?![\w-])/)?.[0] ?? "rounded-none"

/**
 * What the library's components settle that the CSS does not: the shape of a button (its corners, heights and text
 * sizes per size). From the library's Button when it has one.
 */
export function shapesOf(libraryButtons = []) {
  const b = libraryButtons.find((x) => x.name === "Button") ?? libraryButtons.find((x) => /button/i.test(x.name))
  if (!b) return []
  const sizes = Object.entries(b.props?.size ?? {}).map(([name, s]) => ({ name, height: s.height || null, text: s.cls.match(/(?<![\w-])text-(?:\[[\d.]+px\]|xs|sm|base|lg|xl|\dxl)/)?.[0] ?? null }))
  return [{ component: b.name, where: `${b.file}:${b.line}`, corners: radiusOf(b.base), sizes, variants: Object.keys(b.props?.variant ?? {}) }]
}

/**
 * The step nearest a px value. Exactly halfway between two steps, the larger one (for readability, as the linter's
 * own replacements do); `halfway` names both.
 */
function nearestOf(px, steps) {
  const known = steps.filter((s) => s.px != null && s.px !== 9999)
  if (!known.length) return {}
  const gap = Math.min(...known.map((s) => Math.abs(s.px - px)))
  const at = known.filter((s) => Math.abs(s.px - px) === gap).sort((a, b) => a.px - b.px)
  return { step: at[at.length - 1], ...(at.length > 1 ? { halfway: at.map((s) => s.name) } : {}) }
}
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const fileOf = (at) => at.replace(/:\d+$/, "")
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
/** A class as one token in a class list: md:text-[15px] and !text-[15px] count, text-[15px]/6 does not. */
export const classToken = (cls) => new RegExp(`(?<![\\w\\-\\[\\]#./])${esc(cls)}(?![\\w\\-/\\[\\]])`, "g")

/**
 * Where the code departs from the theme: one finding per kind, on the Theme entry. Each of its `items` is one value
 * typed in the code: how often, every file it is in (`files`), a few places (`at`), and what aligning it with the
 * theme writes instead (`to`, `how`), or why the rules cannot say (`why`). Autofix follows the project's policies
 * from these (src/project/fixes/theme-align.ts); nothing here changes code.
 *
 * how: "same" the theme has this exact value under a name; "nearest" the theme's nearest step; "close" a theme
 * colour close enough to be the one meant; "library" the library component's shape.
 */
export function driftOf({ theme, shapes, typeSizes = [], radii = [], classStrings = [], rawButtons = [], library = [] }) {
  const out = []
  // every place a class is used, file:line (the tally keeps only a few)
  const placesOf = (cls) => {
    const re = classToken(cls)
    return [...new Set(classStrings.filter((c) => ((re.lastIndex = 0), re.test(c.cls))).map((c) => `${c.file}:${c.line}`))]
  }
  const filesWith = (cls) => [...new Set(placesOf(cls).map(fileOf))]
  const usedByLibrary = (files) => files.some((f) => library.includes(f))
  const total = (items) => items.reduce((n, t) => n + t.count, 0)

  // text sizes typed by hand: a size the scale has (written another way), or one it does not
  const steps = theme.typeScale.steps
  const type = typeSizes
    .map((t) => {
      const px = t.px ?? parseFloat(t.value.slice(6))
      const files = filesWith(t.value)
      const same = steps.find((s) => s.px === px)
      const near = nearestOf(px, steps)
      const fix = same
        ? { to: same.name, how: "same" }
        : near.step
          ? { to: near.step.name, how: "nearest", ...(near.halfway ? { halfway: near.halfway } : {}) }
          : { why: "the theme has no type scale to compare it with" }
      return { value: t.value, px, count: t.count, at: placesOf(t.value), files, library: usedByLibrary(files), ...fix }
    })
    .sort((a, b) => b.count - a.count)
  if (type.length)
    out.push({
      level: "warn",
      check: "theme-type-sizes",
      text: `Text sizes off the theme's type scale: ${plural(total(type), "use")} of ${plural(type.length, "size")} typed in px, in ${plural(new Set(type.flatMap((t) => t.files)).size, "file")}.`,
      items: type,
    })

  // corner radii typed by hand; rounded-t-[28px] becomes rounded-t-3xl (the side is kept)
  const rsteps = theme.radii.steps
  const handRadii = radii
    .filter((r) => /\[[\d.]+px\]/.test(r.value))
    .map((r) => {
      const px = parseFloat(r.value.match(/\[([\d.]+)px\]/)[1])
      const side = (name) => r.value.replace(/-\[[^\]]+\]$/, name.slice("rounded".length))
      const same = rsteps.find((s) => s.px === px)
      const near = nearestOf(px, rsteps)
      const fix = same ? { to: side(same.name), how: "same" } : near.step ? { to: side(near.step.name), how: "nearest", ...(near.halfway ? { halfway: near.halfway.map(side) } : {}) } : { why: "the theme has no radius scale to compare it with" }
      return { value: r.value, px, count: r.count, at: placesOf(r.value), files: filesWith(r.value), ...fix }
    })
    .sort((a, b) => b.count - a.count)
  if (handRadii.length)
    out.push({
      level: "warn",
      check: "theme-radii",
      text: `Corner radii off the theme's radius scale: ${plural(total(handRadii), "use")} of ${plural(handRadii.length, "radius", "radii")} typed in px, in ${plural(new Set(handRadii.flatMap((t) => t.files)).size, "file")}.`,
      items: handRadii,
    })

  // colours outside the theme: typed in a class (bg-[#1a1a1a]) or Tailwind's own palette (bg-blue-500), which an app
  // whose colours are its own does not use
  const colourRe = new RegExp(`(?<![\\w-])(?:bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|divide|shadow|accent|caret)-(?:\\[(?:#|rgb|hsl|oklch)[^\\]]*\\]|(?:${TW_PALETTE})-\\d{2,3})(?:\\/\\d+)?(?![\\w-])`, "g")
  const colours = new Map()
  for (const c of classStrings)
    for (const m of c.cls.matchAll(colourRe)) {
      const e = colours.get(m[0]) ?? { value: m[0], count: 0, at: [] }
      e.count++
      if (e.at.length < 8) e.at.push(`${c.file}:${c.line}`)
      colours.set(m[0], e)
    }
  const usable = theme.colours.palette.filter((p) => p.class !== false)
  const offColours = [...colours.values()]
    .map((c) => {
      const near = closestColour(c.value, usable)
      const [, prefix, , alpha = ""] = c.value.match(/^([a-z]+)-(\[[^\]]*\]|[a-z]+-\d+)(\/\d+)?$/) ?? []
      const fix =
        near.nearest && near.distance <= CLOSE
          ? { to: `${prefix}-${near.nearest}${alpha}`, how: "close" }
          : { why: near.nearest ? `no theme colour is close (the nearest, ${near.nearest}, is visibly different): use a role, or add it to the theme` : "a colour the scan cannot compare: choose the theme colour it should be", ...(near.nearest ? { near: [near.nearest] } : {}) }
      return { ...c, at: placesOf(c.value), files: filesWith(c.value), ...fix }
    })
    .sort((a, b) => b.count - a.count)
  if (offColours.length && theme.colours.palette.length)
    out.push({
      level: "warn",
      check: "theme-colours",
      text: `Colours outside the theme: ${plural(total(offColours), "use")} of ${plural(offColours.length, "colour")} the theme does not define, in ${plural(new Set(offColours.flatMap((t) => t.files)).size, "file")}.`,
      items: offColours,
    })

  // hand-written buttons shaped unlike the library's: what looks like a button (a fill or an outline, a set height)
  // with other corners
  const button = shapes.find((s) => s.component)
  if (button) {
    const looksLikeButton = (b) => (b.looks?.[0]?.fill ?? "none") !== "none" || (b.looks?.[0]?.outline ?? "none") !== "none"
    const off = rawButtons
      .filter((b) => b.kind !== "List row" && b.kind !== "Text link" && looksLikeButton(b) && (b.looks?.[0]?.height ?? 0) > 0)
      .map((b) => ({ value: radiusOf(b.cls), label: b.label, kind: b.kind, count: 1, at: [`${b.file}:${b.line}`], files: [b.file], line: b.line, to: button.corners, how: "library",
        // no corners written at all: the library's are added rather than swapped in
        ...(/(?<![\w-])rounded(?:-|(?![\w-]))/.test(b.cls) ? {} : { add: true }) }))
      .filter((b) => b.value !== button.corners)
    if (off.length)
      out.push({
        level: "warn",
        check: "theme-button-corners",
        text: `Buttons with other corners than the library's ${button.component} (${button.corners}, ${button.where}): ${plural(off.length, "hand-written button")}.`,
        items: off,
      })
  }
  return out
}

/** How close (OKLab distance × 100, about a just-noticeable difference) a typed colour must be to a theme colour to count as that colour mistyped: further than this, which colour was meant is a judgment. */
const CLOSE = 5

const typeScale = (theme) => theme.typeScale.steps

/** sRGB to OKLab, so "close" means close to the eye, hue included. */
function oklab([r, g, b]) {
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const [R, G, B] = [lin(r), lin(g), lin(b)]
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

/** The theme's palette colour closest to a hex colour typed in a class (OKLab distance × 100), when it is a hex. */
function closestColour(value, palette) {
  const hex = (v) => {
    const m = String(v).match(/#([0-9a-f]{3}|[0-9a-f]{6})\b/i)
    if (!m) return null
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1]
    return oklab([0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)))
  }
  const lab = hex(value)
  if (!lab) return {}
  let best = null
  for (const p of palette) {
    const q = hex(p.value)
    if (!q) continue
    const d = Math.hypot(lab[0] - q[0], lab[1] - q[1], lab[2] - q[2]) * 100
    if (!best || d < best.d) best = { name: p.name, d }
  }
  return best ? { nearest: best.name, distance: Math.round(best.d * 10) / 10 } : {}
}
