/**
 * Edit actions: what a person can do to a component or screen in the Editor, and what the design agent can do with
 * the same tools. One list of actions, one way to apply them, so a person and the agent edit alike.
 *
 * SHARED CONTRACT (next phase, 2026-11-23): the editor branch owns this file and implements it; the agent branch
 * calls it. Change it only through the coordinator. Applying: POST /__canvas/edit-ops (see EditOpsRequest).
 *
 * Selectors are CSS selectors from the preview root, as the Editor's picks already are (model/manual.ts Picked).
 * Inserted elements come from the project's own library and theme where it has them (a "button" is the app's
 * Button in the asked variant, not a styled rectangle), so what is added already looks like the app.
 *
 * Below the contract: how the ops are carried out where no code is involved (the edit layer's edits, the layers), and
 * what an inserted element is (from the library and theme). The server writes into the code what a rule can
 * (server/autofix/edit-structure.ts) and uses the same functions for the rest, so both always agree.
 */
import { applyEdit, type AddedElement, type ManualEdit } from "./manual"

/** What can be added. "component": one of the project's own components, by name (props in `props`). */
export type InsertKind = "button" | "card" | "text" | "heading" | "rectangle" | "image" | "icon" | "stack" | "component"

export type EditOp =
  /** CSS properties on one or more elements (the Editor's fields; values as CSS, theme tokens preferred). */
  | { op: "style"; selector: string; styles: Record<string, string> }
  /** The words of an element that holds only text. */
  | { op: "text"; selector: string; text: string }
  /** A new element inside `parent`, at `index` among its children (end when left out). */
  | {
      op: "insert"
      parent: string
      index?: number
      kind: InsertKind
      /** the library variant ("default", "secondary", "outline"…) for a button, card or component */
      variant?: string
      /** its words: a button's label, a heading's text */
      text?: string
      /** kind "component": the project's component to add */
      component?: string
      props?: Record<string, string | number | boolean>
      styles?: Record<string, string>
    }
  /** An element moved to `parent` at `index` (reordering inside the same parent included). */
  | { op: "move"; selector: string; parent: string; index: number }
  | { op: "remove"; selector: string }
  | { op: "duplicate"; selector: string }
  /** Props of a component used here (an existing Button's variant), its other props kept. (Added 2026-11-23, approved.) */
  | { op: "props"; selector: string; props: Record<string, string | number | boolean> }

export type EditOpsRequest = {
  project: string
  /** the entry being edited (its draft key, as every fix names it: draftKey(entry.id)) */
  entry: string
  ops: EditOp[]
  /** who made them: shown in the component's history ("Edited", "Edited by the agent") */
  by: "person" | "agent"
}

export type EditOpsResult = {
  /** how many were applied */
  applied: number
  /** written into the component's code (a class, an element in its JSX) */
  inCode: number
  /** kept as visual edits for now (written in at Send to repo) */
  visual: number
  /** what could not be done, and why in plain words */
  refused: Array<{ op: EditOp; why: string }>
}

/* ───────────────────────── reading an op ───────────────────────── */

/**
 * How the indexes read: `insert.index` and `move.index` count the parent's children as they are drawn, hidden ones
 * included (the layers list shows them), and for a move without the element itself. So "move it to index 0" puts it
 * first, wherever it was.
 */
const KINDS: InsertKind[] = ["button", "card", "text", "heading", "rectangle", "image", "icon", "stack", "component"]

/** Why an op is not one the editor can apply (its shape), or null. */
export function invalidOp(op: unknown): string | null {
  const o = op as Record<string, unknown>
  if (!o || typeof o !== "object") return "An edit must be an object with an `op`."
  const str = (k: string) => typeof o[k] === "string" && (o[k] as string).trim() !== ""
  const record = (k: string) => o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) && Object.values(o[k] as object).every((v) => typeof v === "string")
  switch (o.op) {
    case "style":
      return str("selector") && record("styles") ? null : "style needs a selector and styles ({ property: value })."
    case "text":
      return str("selector") && typeof o.text === "string" ? null : "text needs a selector and the text."
    case "insert":
      if (!str("parent")) return "insert needs the parent's selector."
      if (!KINDS.includes(o.kind as InsertKind)) return `insert's kind is one of ${KINDS.join(", ")}.`
      if (o.index !== undefined && !(Number.isInteger(o.index) && (o.index as number) >= 0)) return "insert's index is a whole number from 0."
      if (o.kind === "component" && !str("component")) return "insert of a component needs its name."
      if (o.styles !== undefined && !record("styles")) return "insert's styles are { property: value }."
      return null
    case "move":
      return str("selector") && str("parent") && Number.isInteger(o.index) && (o.index as number) >= 0 ? null : "move needs a selector, the new parent and an index."
    case "remove":
    case "duplicate":
      return str("selector") ? null : `${o.op} needs a selector.`
    case "props":
      return str("selector") && o.props && typeof o.props === "object" && !Array.isArray(o.props) && Object.keys(o.props).length && Object.values(o.props as object).every((v) => ["string", "number", "boolean"].includes(typeof v)) ? null : "props needs a selector and props ({ name: value }: text, a number or true/false)."
    default:
      return `Unknown edit "${String(o.op)}": one of style, text, insert, move, remove, duplicate, props.`
  }
}

/** One op's selector list ("a, b") as its elements. */
export const selectorsOf = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean)

/* ───────────────────────── selectors by position ───────────────────────── */

/** "#root > div:nth-child(1) > button:nth-child(2)": the root, then each step's tag and position (from 1). */
type Step = { tag: string; n: number }
function parse(sel: string): { head: string; steps: Step[] } | null {
  const parts = sel.split(" > ").map((p) => p.trim())
  const steps: Step[] = []
  for (const p of parts.slice(1)) {
    const m = /^([a-z*][\w-]*):nth-child\((\d+)\)$/i.exec(p)
    if (!m) return null
    steps.push({ tag: m[1].toLowerCase(), n: Number(m[2]) })
  }
  return { head: parts[0], steps }
}
const format = (head: string, steps: Step[]) => [head, ...steps.map((s) => `${s.tag}:nth-child(${s.n})`)].join(" > ")

/** A selector by position from the preview's root (what the frame makes): "#root > div:nth-child(1) > …". */
export const isPositional = (sel: string) => sel.trim().startsWith("#root") && parse(sel.trim()) !== null

/** The selector of the child at `index` (from 0) of `parent`. */
export const childSelector = (parent: string, tag: string, index: number) => `${parent} > ${tag}:nth-child(${index + 1})`
/** The parent's selector, or null for a root. */
export function parentOf(sel: string): string | null {
  const i = sel.lastIndexOf(" > ")
  return i < 0 ? null : sel.slice(0, i)
}
/** Its position among its parent's children, from 0 (-1 when the selector is not by position). */
export function indexOf(sel: string): number {
  const m = /:nth-child\((\d+)\)$/.exec(sel)
  return m ? Number(m[1]) - 1 : -1
}
/** The same element, or one inside it. */
export const within = (sel: string, ancestor: string) => sel === ancestor || sel.startsWith(ancestor + " > ")

/**
 * A selector after `parent`'s children from `from` on moved by `delta` (an element added there: +1, taken out: -1).
 * Selectors elsewhere stay as they are.
 */
export function shiftSelector(sel: string, parent: string, from: number, delta: number): string {
  if (!sel.startsWith(parent + " > ")) return sel
  const p = parse(sel)
  const depth = parent.split(" > ").length - 1
  if (!p || !p.steps[depth]) return sel
  const step = p.steps[depth]
  if (step.n - 1 < from) return sel
  p.steps[depth] = { ...step, n: step.n + delta }
  return format(p.head, p.steps)
}

/* ───────────────────────── the layers ───────────────────────── */

/**
 * An element of the layers named by a selector the way a person or the agent writes one: the layer's own selector,
 * or a CSS selector (tags, .classes, :nth-child/:nth-of-type/:first-child/:last-child, " " and ">"), with
 * :contains("words") or :has-text("words") for the words it holds. The first match, as querySelector does; null for
 * none.
 */
export function resolveSelector(layers: EditLayers | null, sel: string): string | null {
  if (!layers) return null
  if (findLayer(layers, sel)) return sel
  const parts = parseCss(sel)
  if (!parts) return null
  const all = allLayers(layers)
  for (const n of all) if (matchesFrom(n, parts.length - 1, parts, layers)) return n.selector
  return null
}
type Compound = { tag?: string; id?: string; classes: string[]; nth?: number; nthType?: number; first?: boolean; last?: boolean; text?: string; child: boolean }
function parseCss(sel: string): Compound[] | null {
  // split into compounds at spaces and ">", outside brackets and quotes
  const tokens: Array<{ text: string; child: boolean }> = []
  let cur = ""
  let child = false
  let depth = 0
  let quote: string | null = null
  const flush = () => {
    if (cur) tokens.push({ text: cur, child }), (cur = ""), (child = false)
  }
  for (const ch of sel.trim()) {
    if (quote) {
      cur += ch
      if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") (quote = ch), (cur += ch)
    else if (ch === "(" || ch === "[") depth++, (cur += ch)
    else if (ch === ")" || ch === "]") depth--, (cur += ch)
    else if (depth === 0 && ch === ">") flush(), (child = true)
    else if (depth === 0 && /\s/.test(ch)) flush()
    else cur += ch
  }
  flush()
  const out: Compound[] = []
  for (const t of tokens) {
    const c: Compound = { classes: [], child: t.child }
    let rest = t.text
    const tag = /^[a-z*][\w-]*/i.exec(rest)
    if (tag) (c.tag = tag[0].toLowerCase()), (rest = rest.slice(tag[0].length))
    while (rest) {
      let x: RegExpExecArray | null
      if ((x = /^#([\w-]+)/.exec(rest))) c.id = x[1]
      else if ((x = /^\.((?:\\.|[\w-])+)/.exec(rest))) c.classes.push(x[1].replace(/\\(.)/g, "$1"))
      else if ((x = /^:nth-child\((\d+)\)/.exec(rest))) c.nth = Number(x[1])
      else if ((x = /^:nth-of-type\((\d+)\)/.exec(rest))) c.nthType = Number(x[1])
      else if ((x = /^:first-child/.exec(rest))) c.first = true
      else if ((x = /^:last-child/.exec(rest))) c.last = true
      else if ((x = /^:(?:contains|has-text|text)\((["']?)(.*?)\1\)/.exec(rest))) c.text = x[2]
      else return null
      rest = rest.slice(x[0].length)
    }
    out.push(c)
  }
  return out.length ? out : null
}
/** What is known of an element at a selector: its tag and position, and (inside the layers) its classes, words and siblings. */
function infoAt(layers: EditLayers, sel: string) {
  const f = findLayer(layers, sel)
  const tag = /([a-z*][\w-]*):nth-child\(\d+\)$/i.exec(sel)?.[1]?.toLowerCase() ?? (sel === "#root" ? "div" : "")
  const sibs = f ? (f.parent?.children ?? null) : null
  return { node: f?.node, tag: f?.node.tag ?? tag, n: indexOf(sel) + 1, sibs, isRoot: sel === "#root" }
}
function compoundMatches(sel: string, c: Compound, layers: EditLayers): boolean {
  const i = infoAt(layers, sel)
  if (c.id) return c.id === "root" && i.isRoot
  if (i.isRoot) return false
  if (c.tag && c.tag !== "*" && c.tag !== i.tag) return false
  if (c.classes.length && !(i.node && c.classes.every((k) => i.node!.cls.split(/\s+/).includes(k)))) return false
  if (c.nth !== undefined && c.nth !== i.n) return false
  if (c.first && i.n !== 1) return false
  if (c.last && !(i.sibs && i.sibs[i.sibs.length - 1]?.selector === sel)) return false
  if (c.nthType !== undefined) {
    if (!i.sibs) return false
    if (i.sibs.filter((s) => s.tag === i.tag).findIndex((s) => s.selector === sel) + 1 !== c.nthType) return false
  }
  if (c.text !== undefined && !((i.node?.text ?? "").replace(/\s+/g, " ").trim().toLowerCase().includes(c.text.toLowerCase()))) return false
  return true
}
function matchesFrom(n: LayerNode, k: number, parts: Compound[], layers: EditLayers): boolean {
  const walk = (sel: string, k: number): boolean => {
    if (!compoundMatches(sel, parts[k], layers)) return false
    if (k === 0) return true
    const up = (s: string) => parentOf(s)
    if (parts[k].child) {
      const p = up(sel)
      return !!p && walk(p, k - 1)
    }
    for (let p = up(sel); p; p = up(p)) if (walk(p, k - 1)) return true
    return false
  }
  return walk(n.selector, k)
}

/** The component's layers in a few lines, for a reply that says what can be addressed. */
export function outline(layers: EditLayers | null, max = 30): string {
  const lines: string[] = []
  const walk = (n: LayerNode, d: number) => {
    if (lines.length >= max) return
    lines.push(`${"  ".repeat(d)}${n.selector}  (${n.instance?.name ?? n.name}${n.text ? ` “${n.text.slice(0, 30)}”` : ""}${n.added ? ", added" : ""}${n.hidden ? ", hidden" : ""})`)
    n.children.forEach((c) => walk(c, d + 1))
  }
  layers?.roots.forEach((r) => walk(r, 0))
  return lines.join("\n")
}

/**
 * The component's elements as the edit layer draws them, outermost first: what the Layers list shows and what the
 * agent reads to address an element. `author` is the component whose code drew it; `instance` says it is the outside
 * of a library component used here (with the props it was given); `added` is an element added in the edit layer only.
 */
export type LayerNode = {
  selector: string
  tag: string
  cls: string
  name: string
  text?: string
  author?: string
  instance?: { name: string; variant?: string; size?: string }
  added?: boolean
  hidden?: boolean
  children: LayerNode[]
}
export type EditLayers = { roots: LayerNode[] }

/** The node at a selector, with its parent (null for a root) and its index among the parent's children. */
export function findLayer(layers: EditLayers | null, sel: string): { node: LayerNode; parent: LayerNode | null; index: number } | null {
  if (!layers) return null
  const walk = (nodes: LayerNode[], parent: LayerNode | null): ReturnType<typeof findLayer> => {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      if (n.selector === sel) return { node: n, parent, index: i }
      if (within(sel, n.selector)) return walk(n.children, n)
    }
    return null
  }
  return walk(layers.roots, null)
}

/** Every node, depth first. */
export function allLayers(layers: EditLayers | null): LayerNode[] {
  const out: LayerNode[] = []
  const walk = (n: LayerNode) => (out.push(n), n.children.forEach(walk))
  layers?.roots.forEach(walk)
  return out
}

const reindex = (n: LayerNode): LayerNode => ({ ...n, children: n.children.map((c, i) => reindex({ ...c, selector: childSelector(n.selector, c.tag, i) })) })

/** The layers with `fn` applied to the children of the node at `parent` (a copy; selectors made again from positions). */
function withChildren(layers: EditLayers, parent: string, fn: (kids: LayerNode[]) => LayerNode[]): EditLayers {
  const walk = (n: LayerNode): LayerNode => (n.selector === parent ? reindex({ ...n, children: fn(n.children) }) : within(parent, n.selector) ? { ...n, children: n.children.map(walk) } : n)
  return { roots: layers.roots.map(walk) }
}
export const setNode = (layers: EditLayers, sel: string, fn: (n: LayerNode) => LayerNode): EditLayers => {
  const walk = (n: LayerNode): LayerNode => (n.selector === sel ? fn(n) : within(sel, n.selector) ? { ...n, children: n.children.map(walk) } : n)
  return { roots: layers.roots.map(walk) }
}
/** A node to put in the layers for an inserted element. */
export function layerOf(b: Blueprint, selector: string, added: boolean): LayerNode {
  const n: LayerNode = { selector, tag: b.tag, cls: b.cls, name: b.jsx?.name ?? b.tag, text: b.text, children: [], ...(added ? { added } : {}), ...(b.jsx ? { instance: { name: b.jsx.name, variant: b.jsx.props.variant as string | undefined } } : {}) }
  return reindex({ ...n, children: (b.children ?? []).map((c, i) => layerOf(c, childSelector(selector, c.tag, i), added)) })
}
export const insertLayer = (layers: EditLayers, parent: string, index: number, node: LayerNode) => withChildren(layers, parent, (k) => [...k.slice(0, index), node, ...k.slice(index)])
export const removeLayer = (layers: EditLayers, sel: string) => withChildren(layers, parentOf(sel) ?? "", (k) => k.filter((_, i) => i !== indexOf(sel)))
export const hideLayer = (layers: EditLayers, sel: string) => setNode(layers, sel, (n) => ({ ...n, hidden: true }))
export const textLayer = (layers: EditLayers, sel: string, text: string) => setNode(layers, sel, (n) => ({ ...n, text }))

/* ───────────────────────── what an inserted element is ───────────────────────── */

/**
 * An element to add, as one description that is drawn three ways: HTML for the edit layer, JSX for the code, and a
 * layer node. `jsx` makes it a component in the code (the app's Button), drawn as `tag` with `cls` on the canvas.
 */
export type Blueprint = {
  tag: string
  cls: string
  text?: string
  attrs?: Record<string, string>
  children?: Blueprint[]
  jsx?: { name: string; from: string; props: Record<string, string | number | boolean> }
  /** what it is, in words ("Button (primary) “Book now”") */
  label: string
}

/** What the project's library and theme offer to insert (read from its scan and config). */
export type EditLibrary = {
  button: { name: string; from: string; base: string; variants: Record<string, string>; sizes: Record<string, string>; variant?: string; size?: string } | null
  /** a card's classes: the theme's most used surface (fill, radius, padding) */
  card: string
  /** on the theme's type scale (a named step, never a picked size) */
  heading: string
  /** a card's title */
  title: string
  text: string
  /** a rectangle's fill and the theme's usual radius */
  fill: string
  radius: string
  /** the project's own components that can be added by name (exported ones) */
  components: Array<{ name: string; from: string }>
  /**
   * The library's components, with the classes each variant and size gives (Button: primary → "bg-ink text-white
   * hover:…"): an instance is changed by its variant, never restyled with classes of its own.
   */
  library: Record<string, { base: string; variants: Record<string, string>; sizes: Record<string, string> }>
}

type ScanLike = {
  libraryButtons?: Array<{ name: string; file: string; base?: string; props?: Record<string, Record<string, { cls?: string }>> }>
  surfaces?: Array<{ fill: string; radius: string; pad: string; count: number }>
  typeSizes?: Array<{ value: string; px?: number; count: number }>
  components?: Array<{ name: string; file: string; exported?: boolean; library?: boolean }>
}

/** Tailwind's own type scale, when the project's config has none. */
const TYPE_STEPS: Record<string, number> = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30, "4xl": 36 }
/** The named step of the scale nearest to a size (26 → 2xl on Tailwind's). */
function nearestStep(px: number, steps: Record<string, number>): string {
  return Object.entries(steps).sort((a, b) => Math.abs(a[1] - px) - Math.abs(b[1] - px) || a[1] - b[1])[0][0]
}

/** The library and theme of a project, from its scan and type scale: what "Add primary button", "Add card"… are made of. */
export function editLibrary(id: string, scan: ScanLike, typeSteps?: Record<string, number>): EditLibrary {
  const mod = (file: string) => `@repo/${id}/${file.replace(/\.(t|j)sx?$/, "")}`
  const lb = scan.libraryButtons?.find((b) => b.name === "Button") ?? scan.libraryButtons?.find((b) => b.props?.variant) ?? null
  const cls = (o?: Record<string, { cls?: string }>) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, v.cls ?? ""]))
  const variants = cls(lb?.props?.variant)
  const sizes = cls(lb?.props?.size)
  const prefer = (names: string[], o: Record<string, string>) => names.find((n) => n in o) ?? Object.keys(o)[0]
  // the most used surface whose classes are the theme's own (no picked values in brackets)
  const own = (x: string) => !x.includes("[")
  const surface = [...(scan.surfaces ?? [])].filter((s) => s.radius && s.radius !== "—" && s.fill && own(s.radius) && own(s.fill) && own(s.pad)).sort((a, b) => b.count - a.count)[0]
  const pad = surface && surface.pad !== "no padding" ? surface.pad : "p-4"
  const radius = surface?.radius ?? "rounded-xl"
  const fill = surface?.fill ?? "bg-muted"
  // sizes on the type scale: the steps nearest to what the app uses most for headings and for text
  const steps = typeSteps && Object.keys(typeSteps).length ? typeSteps : TYPE_STEPS
  const sizesUsed = [...(scan.typeSizes ?? [])].filter((t) => t.px).sort((a, b) => b.count - a.count)
  // a heading near the app's own section titles (not its display sizes); a card's title a step above its text
  const headingPx = sizesUsed.find((t) => t.px! >= 20 && t.px! <= 32)?.px ?? 24
  const textPx = sizesUsed.find((t) => t.px! >= 13 && t.px! <= 17)?.px ?? 14
  const library: EditLibrary["library"] = {}
  for (const b of scan.libraryButtons ?? []) library[b.name] = { base: b.base ?? "", variants: cls(b.props?.variant), sizes: cls(b.props?.size) }
  for (const c of scan.components ?? []) if (c.library && !library[c.name]) library[c.name] = { base: "", variants: {}, sizes: {} }
  return {
    button: lb ? { name: lb.name, from: mod(lb.file), base: lb.base ?? "", variants, sizes, variant: prefer(["primary", "default"], variants), size: prefer(["md", "default"], sizes) } : null,
    card: `flex flex-col gap-2 ${radius} ${fill} ${pad}`,
    heading: `text-${nearestStep(headingPx, steps)} font-semibold`,
    title: `text-${nearestStep(Math.max(textPx + 4, 18), steps)} font-semibold`,
    text: `text-${nearestStep(textPx, steps)}`,
    fill,
    radius,
    components: (scan.components ?? []).filter((c) => c.exported !== false && /^[A-Z]/.test(c.name)).map((c) => ({ name: c.name, from: mod(c.file) })),
    library,
  }
}

/** A neutral picture for an added image, until its address is changed. */
export const IMAGE_PLACEHOLDER =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 80'%3E%3Crect width='120' height='80' fill='%23e5e7eb'/%3E%3Cpath d='M38 58l16-20 12 14 8-9 14 15z' fill='%239ca3af'/%3E%3Ccircle cx='80' cy='28' r='6' fill='%239ca3af'/%3E%3C/svg%3E"

const quote = (s: string) => s.replace(/[<>{}]/g, (c) => `{"${c}"}`)

/** The element an insert makes, from the library and theme; or why it cannot be made. */
export function blueprintFor(op: Extract<EditOp, { op: "insert" }>, lib: EditLibrary): Blueprint | { why: string } {
  const props = op.props ?? {}
  switch (op.kind) {
    case "button": {
      const text = op.text ?? "Button"
      const b = lib.button
      if (!b) return { tag: "button", cls: `inline-flex h-10 items-center justify-center px-4 font-medium ${lib.radius} ${lib.fill}`, attrs: { type: "button" }, text, label: `Button “${text}”` }
      const variant = op.variant ?? (props.variant as string | undefined) ?? b.variant
      if (variant && Object.keys(b.variants).length && !(variant in b.variants)) return { why: `The app's ${b.name} has no "${variant}" variant (it has ${Object.keys(b.variants).join(", ")}).` }
      const size = (props.size as string | undefined) ?? b.size
      const jsxProps: Record<string, string | number | boolean> = { ...props }
      if (variant && Object.keys(b.variants).length) jsxProps.variant = variant
      if (size && Object.keys(b.sizes).length && props.size !== undefined) jsxProps.size = size
      const cls = [b.base, variant ? b.variants[variant] : "", size ? b.sizes[size] : ""].filter(Boolean).join(" ")
      return { tag: "button", cls, text, jsx: { name: b.name, from: b.from, props: jsxProps }, label: `${b.name}${variant ? ` (${variant})` : ""} “${text}”` }
    }
    case "card": {
      const title = op.text ?? "Title"
      return {
        tag: "div",
        cls: lib.card,
        label: `Card “${title}”`,
        children: [
          { tag: "h3", cls: lib.title, text: title, label: `Heading “${title}”` },
          { tag: "p", cls: lib.text, text: "Text", label: "Text “Text”" },
        ],
      }
    }
    case "heading": {
      const text = op.text ?? "Heading"
      return { tag: "h2", cls: lib.heading, text, label: `Heading “${text}”` }
    }
    case "text": {
      const text = op.text ?? "Text"
      return { tag: "p", cls: lib.text, text, label: `Text “${text}”` }
    }
    case "rectangle":
      return { tag: "div", cls: `h-24 w-full ${lib.radius} ${lib.fill}`, label: "Rectangle" }
    case "stack":
      return { tag: "div", cls: "flex min-h-10 flex-col gap-3", label: "Stack" }
    case "image": {
      const src = typeof props.src === "string" ? props.src : IMAGE_PLACEHOLDER
      const alt = typeof props.alt === "string" ? props.alt : ""
      return { tag: "img", cls: `h-40 w-full ${lib.radius} object-cover`, attrs: { src, alt }, label: "Image" }
    }
    case "component": {
      const c = lib.components.find((x) => x.name === op.component)
      if (!c) return { why: `There is no component called ${op.component} in this project's code that can be added.` }
      // drawn only once it is in the code: the edit layer cannot draw a component it has no code for
      return { tag: "*", cls: "", jsx: { name: c.name, from: c.from, props }, text: op.text, label: c.name }
    }
    case "icon":
      return { why: "An icon cannot be added as an edit yet: there is no icon set to pick from. It can be written in a new version of the component's code." }
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
/** The HTML the edit layer draws for it. */
export function toHtml(b: Blueprint): string {
  const attrs = Object.entries(b.attrs ?? {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join("")
  const open = `<${b.tag}${b.cls ? ` class="${esc(b.cls)}"` : ""}${attrs}>`
  if (b.tag === "img") return open
  return `${open}${b.text !== undefined ? esc(b.text) : ""}${(b.children ?? []).map(toHtml).join("")}</${b.tag}>`
}
const jsxAttr = (k: string, v: string | number | boolean) => (v === true ? ` ${k}` : typeof v === "string" ? ` ${k}=${/["\n]/.test(v) ? `{${JSON.stringify(v)}}` : `"${v}"`}` : ` ${k}={${JSON.stringify(v)}}`)
/** The JSX written into the code, indented under `indent`. */
export function toJsx(b: Blueprint, indent = ""): string {
  const name = b.jsx?.name ?? b.tag
  const attrs = b.jsx
    ? Object.entries(b.jsx.props).map(([k, v]) => jsxAttr(k, v)).join("")
    : `${b.cls ? ` className="${b.cls}"` : ""}${Object.entries(b.attrs ?? {}).map(([k, v]) => jsxAttr(k, v)).join("")}`
  const kids = b.children ?? []
  if (b.text === undefined && !kids.length) return `<${name}${attrs} />`
  if (!kids.length) return `<${name}${attrs}>${quote(b.text!)}</${name}>`
  return [`<${name}${attrs}>`, ...(b.text !== undefined ? [`${indent}  ${quote(b.text)}`] : []), ...kids.map((k) => `${indent}  ${toJsx(k, indent + "  ")}`), `${indent}</${name}>`].join("\n")
}
/** The components it needs imported: name → module. */
export function importsOf(b: Blueprint): Array<{ name: string; from: string }> {
  return [...(b.jsx ? [{ name: b.jsx.name, from: b.jsx.from }] : []), ...(b.children ?? []).flatMap(importsOf)]
}

/* ───────────────────────── the edit layer: applying ops without the code ───────────────────────── */

export type Visual = { edits: ManualEdit[]; layers: EditLayers | null }

/** Every selector of the edits (and the layers) after `parent`'s children from `from` on moved by `delta`. */
export function shiftAll(v: Visual, parent: string, from: number, delta: number): Visual {
  const edits = v.edits.map((e) => ({ ...e, selector: shiftSelector(e.selector, parent, from, delta) }))
  return { ...v, edits }
}
/** The same for the selectors that name an element by where the code draws it (a copy's `from`). */
export function shiftBase(v: Visual, parent: string, from: number, delta: number): Visual {
  return { ...v, edits: v.edits.map((e) => (e.add?.from ? { ...e, add: { ...e.add, from: shiftSelector(e.add.from, parent, from, delta) } } : e)) }
}

/** An element's selector in the code's own layout: without the elements added in the edit layer. null for an added one. */
export function toBase(sel: string, edits: ManualEdit[]): string | null {
  const p = parse(sel)
  if (!p) return sel
  const added = edits.filter((e) => e.add).map((e) => e.selector)
  const steps: Step[] = []
  let at = p.head
  for (const s of p.steps) {
    const here = childSelector(at, s.tag, s.n - 1)
    if (added.includes(here)) return null
    const before = added.filter((a) => parentOf(a) === at && indexOf(a) < s.n - 1).length
    steps.push({ tag: s.tag, n: s.n - before })
    at = here
  }
  return format(p.head, steps)
}

/** Where a move lands, as a position among the parent's children as drawn now (the element itself still there). */
export function moveTarget(sel: string, parent: string, index: number): number {
  const same = parentOf(sel) === parent
  return same && index >= indexOf(sel) ? index + 1 : index
}

/** The component's own outside (or outside the component): not deleted, duplicated or moved from the editor. */
export function isRoot(layers: EditLayers | null, sel: string): boolean {
  const found = findLayer(layers, sel)
  if (found) return found.parent === null
  const parent = parentOf(sel)
  return !parent || parent === "#root"
}
const labelOf = (v: Visual, sel: string) => v.edits.find((e) => e.selector === sel)?.label ?? findLayer(v.layers, sel)?.node.name ?? sel.split(" > ").pop()!
const tagOf = (v: Visual, sel: string) => findLayer(v.layers, sel)?.node.tag ?? /([a-z*][\w-]*):nth-child\(\d+\)$/i.exec(sel)?.[1] ?? "div"
const childCount = (v: Visual, parent: string) => findLayer(v.layers, parent)?.node.children.length

/** An element added at `parent`/`index`: the edits make room for it, and it is one more edit. */
function addAt(v: Visual, parent: string, index: number, tag: string, label: string, add: AddedElement, styles: Record<string, string> = {}, text?: string, node?: LayerNode): Visual {
  const at = Math.min(index, childCount(v, parent) ?? index)
  const shifted = shiftAll(v, parent, at, 1)
  const selector = childSelector(parent, tag, at)
  const edits = [...shifted.edits, { selector, label, styles, ...(text !== undefined ? { text } : {}), add }]
  const layers = v.layers && findLayer(v.layers, parent) ? insertLayer(v.layers, parent, at, node ? { ...node, selector } : { selector, tag, cls: "", name: label, children: [], added: true }) : v.layers
  return { edits, layers }
}

/** Take an added element out of the edit layer again (and what was set on anything inside it). */
function dropAdded(v: Visual, sel: string): Visual {
  const parent = parentOf(sel)!
  const kept = { ...v, edits: v.edits.filter((e) => !within(e.selector, sel)) }
  const layers = v.layers && findLayer(v.layers, sel) ? removeLayer(v.layers, sel) : v.layers
  return { ...shiftAll(kept, parent, indexOf(sel) + 1, -1), layers }
}

/**
 * One op applied to the edit layer only (nothing in the code). Returns the new state, or why it cannot be done.
 * The layers, when known, follow (so the next op in a list addresses what is there now).
 */
export function applyVisual(v: Visual, op: EditOp, lib: EditLibrary): Visual | { why: string } {
  switch (op.op) {
    case "style": {
      let edits = v.edits
      for (const sel of selectorsOf(op.selector)) edits = applyEdit(edits, { selector: sel, label: labelOf(v, sel), styles: op.styles })
      return { ...v, edits }
    }
    case "text": {
      const n = findLayer(v.layers, op.selector)?.node
      if (n && n.children.length && !n.added) return { why: "That element holds other elements, not only words: select the text inside it." }
      return { edits: applyEdit(v.edits, { selector: op.selector, label: labelOf(v, op.selector), text: op.text }), layers: v.layers && n ? textLayer(v.layers, op.selector, op.text) : v.layers }
    }
    case "insert": {
      const b = blueprintFor(op, lib)
      if ("why" in b) return b
      if (b.tag === "*") return { why: `${b.label} can only be added in the code, and the code of this component cannot take it here.` }
      const index = op.index ?? childCount(v, op.parent) ?? 0
      const add: AddedElement = { kind: op.kind, html: toHtml(b), jsx: toJsx(b), ...(op.variant ? { variant: op.variant } : {}), ...(op.text !== undefined ? { text: op.text } : {}), ...(op.props ? { props: op.props } : {}) }
      return addAt(v, op.parent, index, b.tag, b.label, add, op.styles, undefined, layerOf(b, "", true))
    }
    case "remove": {
      let next = v
      // the last first: taking one out does not move the ones before it
      for (const sel of selectorsOf(op.selector).sort((a, b) => indexOf(b) - indexOf(a))) {
        if (isRoot(next.layers, sel)) return { why: "The component itself cannot be deleted here: select something inside it." }
        const own = next.edits.find((e) => e.selector === sel)
        if (own?.add) next = dropAdded(next, sel)
        else {
          const edits = applyEdit(next.edits, { selector: sel, label: labelOf(next, sel), styles: { display: "none" }, hidden: "removed" })
          next = { edits, layers: next.layers && findLayer(next.layers, sel) ? hideLayer(next.layers, sel) : next.layers }
        }
      }
      return next
    }
    case "duplicate": {
      const sel = op.selector
      const parent = parentOf(sel)
      if (!parent || isRoot(v.layers, sel)) return { why: "The component itself cannot be duplicated here: select something inside it." }
      const own = v.edits.find((e) => e.selector === sel)
      const node = findLayer(v.layers, sel)?.node
      const styles = Object.fromEntries(Object.entries(own?.styles ?? {}).filter(([k]) => k !== "display"))
      if (own?.add) return addAt(v, parent, indexOf(sel) + 1, tagOf(v, sel), own.label, own.add, styles, own.text, node && { ...node, added: true })
      const from = toBase(sel, v.edits)!
      return addAt(v, parent, indexOf(sel) + 1, tagOf(v, sel), `${labelOf(v, sel)} (copy)`, { kind: "copy", from }, styles, own?.text, node && { ...node, added: true, hidden: false })
    }
    case "props": {
      // an element added in the edit layer is made again with its new props; one the code draws has its props there
      const own = v.edits.find((e) => e.selector === op.selector)
      if (!own?.add || own.add.from) return { why: "Props are set in the component's code, and the rules cannot find the JSX that draws this element there." }
      const { variant, ...rest } = op.props
      const props = { ...own.add.props, ...rest }
      const again = blueprintFor({ op: "insert", parent: "", kind: own.add.kind as InsertKind, variant: typeof variant === "string" ? variant : own.add.variant, text: own.text ?? own.add.text, props }, lib)
      if ("why" in again) return again
      const add: AddedElement = { ...own.add, html: toHtml(again), jsx: toJsx(again), ...(typeof variant === "string" ? { variant } : {}), props }
      const edits = v.edits.map((e) => (e === own ? { ...e, add, label: again.label } : e))
      const layers = v.layers && findLayer(v.layers, op.selector) ? setNode(v.layers, op.selector, (n) => ({ ...n, cls: again.cls, instance: again.jsx ? { name: again.jsx.name, variant: again.jsx.props.variant as string | undefined } : n.instance })) : v.layers
      return { edits, layers }
    }
    case "move": {
      const sel = op.selector
      if (isRoot(v.layers, sel)) return { why: "The component itself cannot be moved here: select something inside it." }
      if (within(op.parent, sel)) return { why: "An element cannot be moved into itself." }
      const own = v.edits.find((e) => e.selector === sel)
      const node = findLayer(v.layers, sel)?.node
      const tag = tagOf(v, sel)
      const styles = Object.fromEntries(Object.entries(own?.styles ?? {}).filter(([k]) => k !== "display"))
      if (own?.add) {
        // an added one moves for real: out of its place, into the new one
        const parent = parentOf(sel)!
        const target = shiftSelector(op.parent, parent, indexOf(sel) + 1, -1)
        const out = dropAdded(v, sel)
        return addAt(out, target, op.index, tag, own.label, own.add, styles, own.text, node && { ...node })
      }
      // one the code draws: hidden where it was, and drawn again where it goes (a copy of it)
      const from = toBase(sel, v.edits)!
      const hid = applyEdit(v.edits, { selector: sel, label: labelOf(v, sel), styles: { display: "none" }, hidden: "moved" })
      const hidden: Visual = { edits: hid, layers: v.layers && node ? hideLayer(v.layers, sel) : v.layers }
      return addAt(hidden, op.parent, moveTarget(sel, op.parent, op.index), tag, labelOf(v, sel), { kind: "move", from }, styles, own?.text, node && { ...node, added: true, hidden: false })
    }
  }
}

/** The ops applied in turn to the edit layer: what each did, or why not. */
export function applyVisualAll(v: Visual, ops: EditOp[], lib: EditLibrary): { state: Visual; result: EditOpsResult } {
  const result: EditOpsResult = { applied: 0, inCode: 0, visual: 0, refused: [] }
  let state = v
  for (const op of ops) {
    const bad = invalidOp(op)
    const next = bad ? { why: bad } : applyVisual(state, op, lib)
    if ("why" in next) result.refused.push({ op, why: next.why })
    else {
      state = next
      result.applied++
      result.visual++
    }
  }
  return { state, result }
}

/* ───────────────────────── calling it ───────────────────────── */

/** POST /__canvas/edit-ops. */
export async function applyEditOps(req: EditOpsRequest): Promise<EditOpsResult> {
  const res = await fetch("/__canvas/edit-ops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? res.statusText)
  return data as EditOpsResult
}
