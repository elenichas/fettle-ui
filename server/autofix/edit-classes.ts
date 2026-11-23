/**
 * A change made by hand in the Edit tab, written into the component's code by rule: a theme colour, a weight, a size
 * on the scale become the class that says so, on the element in the code that drew what was edited. The edit is then
 * part of the component like any other fix, and every screen that shows the component gets it. No AI.
 *
 * Only what has a class to map to: a custom colour, a drag to move or resize, new words stay visual edits, written
 * in by Claude when they are sent.
 */
import type { EditLayers } from "../../src/project/model/edit-ops.ts"
import { tagEnd } from "./jsx.ts"
import { classesAt, jsxElements, textAt } from "./edit-structure.ts"

export type EditTheme = {
  /** the theme's colour tokens (primary, muted-foreground…) */
  tokens: string[]
  /** the type scale's steps by name (sm: 14) */
  typeSteps: Record<string, number>
  /** the theme's corner radii by name (lg: 14), in px: a radius on it is written as its class (rounded-lg) */
  radiusSteps?: Record<string, number>
}
type Group = "text-colour" | "size" | "fill" | "border-colour" | "weight" | "opacity" | "radius" | "gap" | "p" | "px" | "py" | "pt" | "pr" | "pb" | "pl"
export type ClassChange = { group: Group; cls: string }

const WEIGHTS: Record<string, string> = { 100: "thin", 200: "extralight", 300: "light", 400: "normal", 500: "medium", 600: "semibold", 700: "bold", 800: "extrabold", 900: "black", normal: "normal", bold: "bold" }
const COLOUR_PROPS: Record<string, { prefix: string; group: Group }> = { color: { prefix: "text", group: "text-colour" }, "background-color": { prefix: "bg", group: "fill" }, background: { prefix: "bg", group: "fill" }, "border-color": { prefix: "border", group: "border-colour" } }

/** The classes an edit's styles come to, and the styles that have no class (they stay a visual edit). */
export function classesFor(styles: Record<string, string>, theme: EditTheme): { set: ClassChange[]; rest: Record<string, string> } {
  const set: ClassChange[] = []
  const rest: Record<string, string> = {}
  const pads: Record<string, number> = {}
  for (const [prop, raw] of Object.entries(styles)) {
    const value = raw.trim()
    const colour = COLOUR_PROPS[prop]
    if (colour) {
      const token = /^var\(\s*--([\w-]+)\s*\)$/.exec(value)?.[1]
      if (token && theme.tokens.includes(token)) set.push({ group: colour.group, cls: `${colour.prefix}-${token}` })
      else if (/^(white|black|transparent)$/.test(value)) set.push({ group: colour.group, cls: `${colour.prefix}-${value}` })
      else rest[prop] = raw
    } else if (prop === "font-weight" && WEIGHTS[value]) set.push({ group: "weight", cls: `font-${WEIGHTS[value]}` })
    else if (prop === "font-size") {
      const px = /^([\d.]+)px$/.exec(value)?.[1]
      const step = px && Object.entries(theme.typeSteps).find(([, n]) => n === Number(px))?.[0]
      if (step) set.push({ group: "size", cls: `text-${step}` })
      else rest[prop] = raw
    } else if (prop === "border-radius") {
      const name = radiusClass(value, theme)
      if (name) set.push({ group: "radius", cls: name })
      else rest[prop] = raw
    } else if (prop === "gap" || /^padding-(top|right|bottom|left)$/.test(prop)) {
      // spacing on the 4px scale (p-4 is 16px); a pair of sides with one value is one class (px-4)
      const n = spacingStep(value)
      if (n === null) rest[prop] = raw
      else if (prop === "gap") set.push({ group: "gap", cls: `gap-${n}` })
      else pads[prop.slice(8)] = n
    } else if (prop === "opacity" && /^(0|1|0?\.\d+)$/.test(value) && Number.isInteger(Math.round(Number(value) * 1000) / 10 / 5)) set.push({ group: "opacity", cls: `opacity-${Math.round(Number(value) * 100)}` })
    else rest[prop] = raw
  }
  const pairs = [["x", "left", "right"], ["y", "top", "bottom"]] as const
  if (["top", "right", "bottom", "left"].every((k) => pads[k] !== undefined && pads[k] === pads.top)) set.push({ group: "p", cls: `p-${pads.top}` })
  else
    for (const [axis, a, b] of pairs) {
      if (pads[a] !== undefined && pads[a] === pads[b]) set.push({ group: `p${axis}`, cls: `p${axis}-${pads[a]}` })
      else for (const side of [a, b]) if (pads[side] !== undefined) set.push({ group: `p${side[0]}` as Group, cls: `p${side[0]}-${pads[side]}` })
    }
  return { set, rest }
}

/** "16px" → 4 (p-4): a spacing on Tailwind's 4px scale, in half steps; null off it. */
function spacingStep(value: string): number | null {
  const px = /^(-?[\d.]+)px$/.exec(value)?.[1]
  if (px === undefined) return value === "0" ? 0 : null
  const n = Number(px) / 4
  return n >= 0 && Number.isInteger(n * 2) ? n : null
}

/** A radius in px as the theme's class (rounded-lg), or none/full; null when the theme has no step that size. */
function radiusClass(value: string, theme: EditTheme): string | null {
  if (/^0(px)?$/.test(value)) return "rounded-none"
  const px = Number(/^([\d.]+)px$/.exec(value)?.[1] ?? NaN)
  if (px >= 999) return "rounded-full"
  const step = Object.entries(theme.radiusSteps ?? {}).find(([, n]) => Math.abs(n - px) < 0.01)?.[0]
  return step ? `rounded-${step}` : null
}

const TAILWIND_RADII: Record<string, number> = { xs: 2, sm: 4, md: 6, lg: 8, xl: 12, "2xl": 16, "3xl": 24, "4xl": 32 }
/**
 * The theme's radius steps in px, from its CSS (--radius-lg: var(--radius); --radius-sm: calc(var(--radius) - 4px);
 * --radius-xl: 1.125rem), over Tailwind's own.
 */
export function radiusSteps(css: string): Record<string, number> {
  const px = (v: string, base?: number): number | null => {
    v = v.trim()
    const lit = /^([\d.]+)(px|rem)$/.exec(v)
    if (lit) return Number(lit[1]) * (lit[2] === "rem" ? 16 : 1)
    if (/^var\(--radius\)$/.test(v)) return base ?? null
    const calc = /^calc\(\s*var\(--radius\)\s*([+-])\s*([\d.]+)(px|rem)\s*\)$/.exec(v)
    if (calc && base !== undefined) return base + (calc[1] === "-" ? -1 : 1) * Number(calc[2]) * (calc[3] === "rem" ? 16 : 1)
    return null
  }
  const base = px(/--radius:\s*([^;]+);/.exec(css)?.[1] ?? "") ?? undefined
  const out = { ...TAILWIND_RADII }
  for (const m of css.matchAll(/--radius-([\w-]+):\s*([^;]+);/g)) {
    const n = px(m[2], base)
    if (n !== null) out[m[1]] = n
  }
  return out
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
/** Which group a class already in the code belongs to (a class with a variant in front, hover:…, is left alone). */
function groupOf(cls: string, tokens: string[]): Group | null {
  if (cls.includes(":")) return null
  const colour = `(?:${tokens.map(esc).join("|")}|white|black|transparent|current|inherit|[a-z]+-\\d{2,3}|\\[(?:#|rgb|hsl|oklch|oklab|color|var)[^\\]]*\\])(?:/\\d+)?`
  if (/^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[[\d.]+(?:px|rem|em)\])$/.test(cls)) return "size"
  if (new RegExp(`^text-${colour}$`).test(cls)) return "text-colour"
  if (new RegExp(`^bg-${colour}$`).test(cls)) return "fill"
  if (new RegExp(`^border-${colour}$`).test(cls)) return "border-colour"
  if (/^font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/.test(cls)) return "weight"
  if (/^opacity-(?:\d+|\[[^\]]+\])$/.test(cls)) return "opacity"
  if (/^rounded(?:-(?:none|xs|sm|md|lg|xl|[2-4]xl|full|\[[^\]]+\]))?$/.test(cls)) return "radius"
  const space = /^(gap|p|px|py|pt|pr|pb|pl)-(?:[\d.]+|px|\[[^\]]+\])$/.exec(cls)?.[1]
  if (space) return space as Group
  return null
}

/** A class list with the changes made: each new class takes the place of the one that said the same kind of thing. */
export function withClasses(list: string, set: ClassChange[], tokens: string[]): string {
  // (a template's ${…} parts are kept whole, in their places)
  const parts = list.match(/\$\{[^}]*\}|\S+/g) ?? []
  const groups = new Set(set.map((s) => s.group))
  const kept = parts.filter((p) => p.startsWith("${") || !groups.has(groupOf(p, tokens)!))
  const at = kept.findIndex((p) => p.startsWith("${"))
  const add = set.map((s) => s.cls).filter((c) => !kept.includes(c))
  return (at < 0 ? [...kept, ...add] : [...kept.slice(0, at), ...add, ...kept.slice(at)]).join(" ")
}

type Found = { from: number; to: number; text: string; exact: boolean } | { insertAt: number }

/** The class lists of the `<tag>`s in the code that could have drawn an element with these classes. */
function candidates(code: string, tag: string, cls: string): Found[] {
  const want = new Set(cls.split(/\s+/).filter(Boolean))
  const out: Found[] = []
  const open = new RegExp(`<${esc(tag)}(?=[\\s/>])`, "g")
  for (let m = open.exec(code); m; m = open.exec(code)) {
    const { end } = tagEnd(code, m.index)
    const attrs = code.slice(m.index, end)
    // an inline style would still win over a class: the rules leave such an element to a person
    if (/\sstyle=/.test(attrs)) continue
    const c = /\sclassName=(?:"([^"]*)"|\{\s*"([^"]*)"\s*\}|\{\s*`([^`]*)`\s*\})/.exec(attrs)
    if (!c) {
      if (!/\sclassName=/.test(attrs) && !want.size) out.push({ insertAt: m.index + m[0].length })
      continue
    }
    const text = c[1] ?? c[2] ?? c[3]
    const template = c[3] !== undefined && text.includes("${")
    const own = (text.match(/\$\{[^}]*\}|\S+/g) ?? []).filter((p) => !p.startsWith("${"))
    const exact = !template && own.length === want.size && own.every((x) => want.has(x))
    if (!exact && !(template && own.every((x) => want.has(x)))) continue
    const from = m.index + c.index + c[0].indexOf(text)
    out.push({ from, to: from + text.length, text, exact })
  }
  return out
}

/**
 * The code with the changes written on the one element that drew what was edited: the `<tag>` whose class list is the
 * element's. Null when no element in the code fits, or more than one does (two paragraphs with the same classes): the
 * rules never guess which.
 */
export function writeClasses(code: string, el: { tag: string; cls: string }, set: ClassChange[], tokens: string[]): string | null {
  if (!set.length) return null
  const all = candidates(code, el.tag, el.cls)
  const exact = all.filter((c) => "exact" in c && c.exact)
  const pick = exact.length === 1 ? exact[0] : all.length === 1 ? all[0] : null
  if (!pick) return null
  if ("insertAt" in pick) return `${code.slice(0, pick.insertAt)} className="${set.map((s) => s.cls).join(" ")}"${code.slice(pick.insertAt)}`
  return code.slice(0, pick.from) + withClasses(pick.text, set, tokens) + code.slice(pick.to)
}

/** What the canvas knows of an edited element: its tag, its classes as drawn, and the component whose code drew it. */
export type EditedElement = { tag: string; cls: string; author?: string }
type Edit = { selector: string; label: string; styles: Record<string, string>; text?: string; add?: unknown; hidden?: string }

/**
 * A component's visual edits against its code: those the rules can write are written (once per element of the code:
 * three samples of one component are one line), and leave the list. What stays: styles with no class, new words, and
 * `foreign` ones, on an element another component drew (its author), which are for that component or for a person
 * to keep here.
 */
export function bakeEdits(code: string, component: string, edits: Edit[], elements: Record<string, EditedElement>, theme: EditTheme): { code: string; remaining: Edit[]; baked: number; foreign: Array<{ selector: string; author: string }> } {
  const remaining: Edit[] = []
  const foreign: Array<{ selector: string; author: string }> = []
  // what was written for an element of the code (by its tag and classes as they were): the same edit on another
  // sample of it is that edit, already made
  const done = new Map<string, string>()
  let baked = 0
  for (const e of edits) {
    // an element added in the edit layer is not in the code (yet); a hidden one is deleted or moved, not restyled
    const el = e.add || e.hidden ? undefined : elements[e.selector]
    const { set, rest } = el ? classesFor(e.styles, theme) : { set: [], rest: e.styles }
    if (!el || !set.length) {
      remaining.push(e)
      continue
    }
    if (el.author && el.author !== component) {
      foreign.push({ selector: e.selector, author: el.author })
      remaining.push(e)
      continue
    }
    const key = `${el.tag}\0${el.cls.split(/\s+/).filter(Boolean).sort().join(" ")}`
    const what = JSON.stringify(set)
    if (done.get(key) !== what) {
      const next = done.has(key) ? null : writeClasses(code, el, set, theme.tokens)
      if (!next) {
        remaining.push(e)
        continue
      }
      code = next
      done.set(key, what)
    }
    baked++
    if (Object.keys(rest).length || e.text !== undefined) remaining.push({ ...e, styles: rest })
  }
  return { code, remaining, baked, foreign }
}

/**
 * Edits written where the edit layer's layers say which JSX drew the element (edit-structure.ts): an element of the
 * component's own code, or the outside of a component used here (an instance: its classes are set on it there, as a
 * design tool overrides an instance). What it cannot place is left for bakeEdits.
 */
export function bakeByLayers(code: string, component: string, edits: Edit[], layers: EditLayers | null, theme: EditTheme): { code: string; edits: Edit[]; baked: number } {
  if (!layers) return { code, edits, baked: 0 }
  let baked = 0
  const out: Edit[] = []
  for (let e of edits) {
    if (e.add || e.hidden) {
      out.push(e)
      continue
    }
    // new words, where the code writes them as plain words
    if (e.text !== undefined) {
      const next = textAt(code, layers, e.selector, e.text, component)
      if (typeof next === "string" && parses(next)) {
        code = next
        baked++
        const { text: _t, ...rest } = e
        e = rest
      }
    }
    const { set, rest } = classesFor(e.styles, theme)
    const next = set.length ? classesAt(code, layers, e.selector, set, theme.tokens, component) : null
    if (typeof next !== "string" || !parses(next)) {
      if (Object.keys(e.styles).length || e.text !== undefined) out.push(e)
      continue
    }
    code = next
    baked++
    if (Object.keys(rest).length || e.text !== undefined) out.push({ ...e, styles: rest })
  }
  return { code, edits: out, baked }
}
const parses = (code: string) => {
  try {
    jsxElements(code)
    return true
  } catch {
    return false
  }
}
