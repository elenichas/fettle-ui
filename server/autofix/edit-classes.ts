/**
 * A change made by hand in the Edit tab, written into the component's code by rule: a theme colour, a weight, a size
 * on the scale become the class that says so, on the element in the code that drew what was edited. The edit is then
 * part of the component like any other fix, and every screen that shows the component gets it. No AI.
 *
 * Only what has a class to map to: a custom colour, a drag to move or resize, new words stay visual edits, written
 * in by Claude when they are sent.
 */
import { tagEnd } from "./jsx.ts"

export type EditTheme = { /** the theme's colour tokens (primary, muted-foreground…) */ tokens: string[]; /** the type scale's steps by name (sm: 14) */ typeSteps: Record<string, number> }
type Group = "text-colour" | "size" | "fill" | "border-colour" | "weight" | "opacity"
export type ClassChange = { group: Group; cls: string }

const WEIGHTS: Record<string, string> = { 100: "thin", 200: "extralight", 300: "light", 400: "normal", 500: "medium", 600: "semibold", 700: "bold", 800: "extrabold", 900: "black", normal: "normal", bold: "bold" }
const COLOUR_PROPS: Record<string, { prefix: string; group: Group }> = { color: { prefix: "text", group: "text-colour" }, "background-color": { prefix: "bg", group: "fill" }, background: { prefix: "bg", group: "fill" }, "border-color": { prefix: "border", group: "border-colour" } }

/** The classes an edit's styles come to, and the styles that have no class (they stay a visual edit). */
export function classesFor(styles: Record<string, string>, theme: EditTheme): { set: ClassChange[]; rest: Record<string, string> } {
  const set: ClassChange[] = []
  const rest: Record<string, string> = {}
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
    } else if (prop === "opacity" && /^(0|1|0?\.\d+)$/.test(value) && Number.isInteger(Math.round(Number(value) * 1000) / 10 / 5)) set.push({ group: "opacity", cls: `opacity-${Math.round(Number(value) * 100)}` })
    else rest[prop] = raw
  }
  return { set, rest }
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
type Edit = { selector: string; label: string; styles: Record<string, string>; text?: string }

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
    const el = elements[e.selector]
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
