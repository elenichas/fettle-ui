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

const nearest = (px, steps) => steps.filter((s) => s.px != null).reduce((best, s) => (Math.abs(s.px - px) < Math.abs(best.px - px) ? s : best), steps.find((s) => s.px != null))
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const where = (at = []) => [...new Set(at.map((a) => a.replace(/:\d+$/, "")))]

/**
 * Where the code departs from the theme: one finding per kind, on the Theme entry. `items` keep each value, its
 * count, where it is and the theme's nearest step, for the panel and for a fix across the app.
 */
export function driftOf({ theme, shapes, typeSizes = [], radii = [], classStrings = [], rawButtons = [], library = [] }) {
  const out = []
  const inLibrary = (at) => where(at).some((f) => library.includes(f))

  // text sizes typed by hand: a step the scale has (written another way) or one it does not
  const type = typeSizes
    .map((t) => {
      const px = t.px ?? parseFloat(t.value.slice(6))
      const step = typeScale(theme).find((s) => s.px === px)
      const near = nearest(px, typeScale(theme))
      return { value: t.value, px, count: t.count, at: t.at, step: step?.name, nearest: near?.name, nearestPx: near?.px, library: inLibrary(t.at) }
    })
    .sort((a, b) => b.count - a.count)
  if (type.length) {
    const total = type.reduce((s, t) => s + t.count, 0)
    const same = type.filter((t) => t.step)
    const off = type.filter((t) => !t.step)
    const lib = off.filter((t) => t.library)
    const parts = [
      off.length ? `${plural(off.length, "size")} the type scale does not have (${off.slice(0, 4).map((t) => `${t.px}px ×${t.count}, nearest ${t.nearest}`).join("; ")}${off.length > 4 ? "; …" : ""})` : "",
      same.length ? `${plural(same.length, "size")} the scale has, typed in px (${same.slice(0, 3).map((t) => `${t.value} is ${t.step}`).join(", ")})` : "",
    ].filter(Boolean)
    out.push({
      level: "warn",
      check: "theme-type-sizes",
      text: `Text sizes off the theme's type scale: ${plural(total, "use")} of ${plural(type.length, "size")} typed in px. ${parts.join("; ")}.${lib.length ? ` The library uses ${lib.slice(0, 3).map((t) => `${t.px}px`).join(", ")} too: add ${lib.length > 1 ? "them" : "it"} to the theme as ${lib.length > 1 ? "steps" : "a step"}, or snap ${lib.length > 1 ? "them" : "it"} to the nearest.` : ""}`,
      items: type,
    })
  }

  // corner radii typed by hand
  const radiusSteps = theme.radii.steps
  const handRadii = radii
    .filter((r) => /\[[\d.]+px\]/.test(r.value))
    .map((r) => {
      const px = parseFloat(r.value.match(/\[([\d.]+)px\]/)[1])
      const step = radiusSteps.find((s) => s.px === px)
      const near = nearest(px, radiusSteps)
      // rounded-t-[28px] is rounded-t-3xl: the side is kept
      const side = (name) => name && r.value.replace(/-\[[^\]]+\]$/, name.slice("rounded".length))
      return { value: r.value, px, count: r.count, at: r.at, step: side(step?.name), nearest: side(near?.name), nearestPx: near?.px }
    })
  if (handRadii.length) {
    const total = handRadii.reduce((s, t) => s + t.count, 0)
    out.push({
      level: "warn",
      check: "theme-radii",
      text: `Corner radii off the theme's radius scale: ${plural(total, "use")} of ${plural(handRadii.length, "radius", "radii")} typed in px (${handRadii.slice(0, 4).map((r) => `${r.value} ×${r.count}, ${r.step ? `same as ${r.step}` : `nearest ${r.nearest} (${r.nearestPx}px)`}`).join("; ")}${handRadii.length > 4 ? "; …" : ""}).`,
      items: handRadii,
    })
  }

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
  const offColours = [...colours.values()].sort((a, b) => b.count - a.count).map((c) => ({ ...c, ...closestColour(c.value, theme.colours.palette) }))
  if (offColours.length && theme.colours.palette.length) {
    const total = offColours.reduce((s, t) => s + t.count, 0)
    out.push({
      level: "warn",
      check: "theme-colours",
      text: `Colours outside the theme: ${plural(total, "use")} of ${plural(offColours.length, "colour")} the theme does not define (${offColours.slice(0, 5).map((c) => `${c.value} ×${c.count}${c.nearest && c.distance <= 48 ? `, close to ${c.nearest}` : ""}`).join("; ")}${offColours.length > 5 ? "; …" : ""}). Use the theme's colour, or add the colour to the theme if it is meant.`,
      items: offColours,
    })
  }

  // hand-written buttons shaped unlike the library's: what looks like a button (a fill or an outline, a set height)
  // with other corners
  const button = shapes.find((s) => s.component)
  if (button) {
    const looksLikeButton = (b) => (b.looks?.[0]?.fill ?? "none") !== "none" || (b.looks?.[0]?.outline ?? "none") !== "none"
    const off = rawButtons
      .filter((b) => b.kind !== "List row" && b.kind !== "Text link" && looksLikeButton(b) && (b.looks?.[0]?.height ?? 0) > 0)
      .map((b) => ({ value: radiusOf(b.cls), label: b.label, kind: b.kind, at: [`${b.file}:${b.line}`] }))
      .filter((b) => b.value !== button.corners)
    if (off.length) {
      const by = new Map()
      for (const b of off) by.set(b.value, [...(by.get(b.value) ?? []), b])
      out.push({
        level: "warn",
        check: "theme-button-corners",
        text: `Buttons with other corners than the library's ${button.component} (${button.corners}, ${button.where}): ${plural(off.length, "hand-written button")} ${[...by].map(([r, l]) => `${r} ×${l.length}`).join(", ")} (${off.slice(0, 3).map((b) => `“${b.label}” at ${b.at[0]}`).join("; ")}). Give them the library's corners, or make the other shape a variant of ${button.component}.`,
        items: off.map((b) => ({ ...b, count: 1 })),
      })
    }
  }
  return out
}

const typeScale = (theme) => theme.typeScale.steps

/** The theme's palette colour closest to a hex colour typed in a class (by distance in RGB), when it is a hex. */
function closestColour(value, palette) {
  const hex = (v) => {
    const m = String(v).match(/#([0-9a-f]{3}|[0-9a-f]{6})\b/i)
    if (!m) return null
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1]
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  }
  const rgb = hex(value)
  if (!rgb) return {}
  let best = null
  for (const p of palette) {
    const q = hex(p.value)
    if (!q) continue
    const d = Math.hypot(rgb[0] - q[0], rgb[1] - q[1], rgb[2] - q[2])
    if (!best || d < best.d) best = { name: p.name, d }
  }
  return best ? { nearest: best.name, distance: Math.round(best.d) } : {}
}
