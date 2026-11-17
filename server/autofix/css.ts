/** Autofix for plain CSS (page projects): colours onto the component's own theme, sizes onto the scale. */
import { chosen, type PolicyChoices } from "../../src/project/fixes/policies.ts"
import { RGB, contrast, distance } from "./colour.ts"
import { Change } from "./types.ts"

export type Theme = { id: string; name: string; scope: string; appearances: Array<{ id: string; name: string; selector: string; tokens: Array<{ name: string; value: string }> }> }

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
export const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g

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
