/**
 * The Editor's structure written into a component's code by rule: add an element (the app's Button, a card…), delete,
 * duplicate and move one, change an element's classes and words, on the JSX that draws it. No AI.
 *
 * Which JSX draws an element on the canvas is found from the edit layer's layers (src/project/model/edit-ops.ts
 * LayerNode): an element is found by its tag and classes when exactly one element of the code has them (an anchor),
 * and from there by position, down through elements whose JSX children are what is drawn, one for one (plain
 * elements; no list or condition among them). When that does not hold, the rules do not guess: the edit stays in
 * the edit layer, and Send writes it in.
 */
import { parseAst } from "vite"
import type { LayerNode, EditLayers } from "../../src/project/model/edit-ops.ts"
import { within } from "../../src/project/model/edit-ops.ts"
import { withClasses, type ClassChange } from "./edit-classes.ts"

type Node = { type: string; start: number; end: number; [k: string]: unknown }
export type Jsx = {
  start: number
  end: number
  name: string
  intrinsic: boolean
  attrs: Array<{ name: string; start: number; end: number; value: Node | null }>
  /** where the opening tag's name ends, where its last attribute ends (a new one goes there), where the opening tag ends, where the closing tag starts */
  nameEnd: number
  attrsEnd: number
  openEnd: number
  closeStart: number | null
  children: Node[]
  /** the JSX element it is a direct child of, if any */
  parent?: Jsx
}

function toJsx(n: Node): Jsx {
  const open = n.openingElement as Node & { name: Node; attributes: Node[]; selfClosing: boolean }
  const nameNode = open.name as Node & { name?: string }
  const name = nameNode.type === "JSXIdentifier" ? String(nameNode.name) : "?"
  return {
    start: n.start,
    end: n.end,
    name,
    intrinsic: /^[a-z]/.test(name),
    attrs: open.attributes.filter((a) => a.type === "JSXAttribute").map((a) => ({ name: String((a.name as Node & { name: string }).name), start: a.start, end: a.end, value: (a.value as Node) ?? null })),
    nameEnd: nameNode.end,
    attrsEnd: Math.max(nameNode.end, ...open.attributes.map((a) => a.end)),
    openEnd: open.end,
    closeStart: (n.closingElement as Node | null)?.start ?? null,
    children: (n.children as Node[]) ?? [],
  }
}

/** Every JSX element in the code, outermost first (the last code's are kept: a change looks at one code many times). */
let parsed: { code: string; els: Jsx[] } | null = null
export function jsxElements(code: string): Jsx[] {
  if (parsed?.code === code) return parsed.els
  const els = parseJsx(code)
  parsed = { code, els }
  return els
}
function parseJsx(code: string): Jsx[] {
  const ast = parseAst(code, { lang: "tsx" } as never) as unknown as Node
  const out: Jsx[] = []
  const walk = (n: unknown, parent?: Jsx) => {
    if (!n || typeof n !== "object") return
    if (Array.isArray(n)) return n.forEach((x) => walk(x, parent))
    const node = n as Node
    if (node.type === "JSXElement") {
      const el = toJsx(node)
      if (parent) el.parent = parent
      out.push(el)
      // its direct children know it; anything deeper (inside an expression) does not
      for (const c of el.children) walk(c, c.type === "JSXElement" ? el : undefined)
      walk((node.openingElement as Node).attributes)
      return
    }
    for (const k in node) if (k !== "parent" && typeof node[k] === "object") walk(node[k])
  }
  walk(ast)
  return out
}

/**
 * The classes a computed class list always has: the string literals given to a class-merging call
 * (className={cn("flex gap-2", open && "…", className)} always has flex and gap-2), with where the first one is.
 */
function mergedClass(el: Jsx): { always: string; first: Node } | null {
  const a = el.attrs.find((x) => x.name === "className")
  const e = a?.value?.type === "JSXExpressionContainer" ? (a.value.expression as Node) : null
  if (!e || e.type !== "CallExpression") return null
  const callee = e.callee as Node & { name?: string }
  if (callee.type !== "Identifier" || !/^(cn|clsx|cx|twMerge|classNames)$/.test(callee.name ?? "")) return null
  const lits = (e.arguments as Node[]).filter((x) => x.type === "Literal" && typeof (x as Node & { value: unknown }).value === "string")
  if (!lits.length) return null
  return { always: lits.map((x) => String((x as Node & { value: string }).value)).join(" "), first: lits[0] }
}

/** Whether this JSX element can be the one that drew an element with these classes. */
function fits(j: Jsx, code: string, tag: string, cls: string): boolean {
  if (!j.intrinsic || j.name !== tag) return false
  const want = tokens(cls)
  const c = staticClass(j, code)
  if (c !== null) return sameSet(tokens(c), want)
  const m = mergedClass(j)
  return !!m && [...tokens(m.always)].every((t) => want.has(t))
}

/** Its static class list: "a b" from className="a b", {"a b"} or {`a b`} (no ${…}); "" when it has none; null when it is computed. */
function staticClass(el: Jsx, code: string): string | null {
  const a = el.attrs.find((x) => x.name === "className")
  if (!a) return ""
  const v = a.value
  if (!v) return null
  if (v.type === "Literal") return String((v as Node & { value: unknown }).value)
  if (v.type === "JSXExpressionContainer") {
    const e = v.expression as Node
    if (e.type === "Literal" && typeof (e as Node & { value: unknown }).value === "string") return String((e as Node & { value: string }).value)
    if (e.type === "TemplateLiteral" && !(e.expressions as unknown[]).length) return code.slice(e.start + 1, e.end - 1)
  }
  return null
}
const tokens = (s: string) => new Set(s.split(/\s+/).filter(Boolean))
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x))

/** The JSX children that draw elements, or why they cannot be lined up with what is drawn. */
function elementKids(el: Jsx, all: Jsx[]): Jsx[] | { why: string } {
  const kids: Jsx[] = []
  for (const c of el.children) {
    if (c.type === "JSXText") continue
    if (c.type === "JSXElement") {
      kids.push(all.find((x) => x.start === c.start && x.end === c.end)!)
      continue
    }
    if (c.type === "JSXExpressionContainer") {
      const e = c.expression as Node
      // a comment, words, a value: no element of their own
      if (["JSXEmptyExpression", "Literal", "TemplateLiteral", "Identifier", "MemberExpression"].includes(e.type)) continue
      return { why: `${el.name} draws a list or a condition among its children, so where a change goes is not certain.` }
    }
    return { why: `${el.name} has a fragment among its children.` }
  }
  return kids
}

/** The layers from the root down to the element at `sel`. */
function chainTo(layers: EditLayers, sel: string): LayerNode[] | null {
  const walk = (nodes: LayerNode[], path: LayerNode[]): LayerNode[] | null => {
    for (const n of nodes) {
      if (n.selector === sel) return [...path, n]
      if (within(sel, n.selector)) return walk(n.children, [...path, n])
    }
    return null
  }
  return walk(layers.roots, [])
}

/** What the code draws among a node's children: the ones added in the edit layer are not in the code. */
const base = (n: LayerNode) => n.children.filter((c) => !c.added)

export type Located = { el: Jsx; all: Jsx[] }

/**
 * The JSX element that draws the element at `sel`, found as the module comment says; or why it cannot be found.
 * `component` is the component this code is (its name): an anchor drawn by another component's code is not one.
 */
export function locate(code: string, layers: EditLayers, sel: string, component: string): Located | { why: string } {
  let all: Jsx[]
  try {
    all = jsxElements(code)
  } catch {
    return { why: "The component's code does not parse." }
  }
  const chain = chainTo(layers, sel)
  if (!chain) return { why: "That element is not among the component's layers (it may have changed since: select it again)." }
  if (chain.some((n) => n.added)) return { why: "That element is only in the edit layer, not in the code yet." }
  // the anchor: the nearest element (from the target up) that exactly one element of the code draws, found by its
  // own classes, or as the parent of one of its children that is found so
  const own = (n: LayerNode) => !n.author || !component || n.author === component
  const unique = (n: LayerNode) => {
    if (!own(n)) return null
    const found = all.filter((j) => fits(j, code, n.tag, n.cls))
    return found.length === 1 ? found[0] : null
  }
  let at = -1
  let el: Jsx | null = null
  for (let i = chain.length - 1; i >= 0 && !el; i--) {
    const n = chain[i]
    el = unique(n)
    if (!el && own(n))
      for (const c of base(n)) {
        const k = unique(c)
        if (k?.parent && k.parent.intrinsic && k.parent.name === n.tag) {
          el = k.parent
          break
        }
      }
    if (el) at = i
  }
  if (!el) return { why: "No element of the component's code can be told apart as the one drawn here." }
  // down to the target, child by child
  for (let i = at; i < chain.length - 1; i++) {
    const node = chain[i]
    const next = chain[i + 1]
    if (!el.intrinsic) return { why: `It is drawn inside ${el.name}, by that component's own code.` }
    const kids = elementKids(el, all)
    if ("why" in kids) return kids
    const drawn = base(node)
    if (kids.length !== drawn.length) return { why: `What ${el.name} holds in the code does not line up with what is drawn.` }
    if (kids.some((k, j) => k.intrinsic && k.name !== drawn[j].tag)) return { why: `What ${el.name} holds in the code does not line up with what is drawn.` }
    el = kids[drawn.indexOf(next)]
  }
  return { el, all }
}

/* ───────────────────────── writing ───────────────────────── */

const lineStart = (code: string, at: number) => code.lastIndexOf("\n", at - 1) + 1
const indentAt = (code: string, at: number) => {
  const ls = lineStart(code, at)
  const pre = code.slice(ls, at)
  return /^\s*$/.test(pre) ? pre : (/^\s*/.exec(pre)?.[0] ?? "")
}
const ownLine = (code: string, el: { start: number; end: number }) => /^\s*$/.test(code.slice(lineStart(code, el.start), el.start)) && /^[ \t]*(\n|$)/.test(code.slice(el.end))

/** Where a child goes in `parent` before its code child `before` (null: at the end), and the indent it gets there. */
function insertionPoint(code: string, parent: Jsx, kids: Jsx[], before: Jsx | null): { at: number; indent: string; pre: string; post: string } | { why: string } {
  if (before) {
    const indent = indentAt(code, before.start)
    return ownLine(code, before) ? { at: lineStart(code, before.start), indent, pre: indent, post: "\n" } : { at: before.start, indent, pre: "", post: " " }
  }
  if (parent.closeStart === null) return { why: `${parent.name} is written as an empty tag.` }
  const last = kids[kids.length - 1] ?? null
  const parentIndent = indentAt(code, parent.start)
  if (last) {
    const indent = indentAt(code, last.start)
    return ownLine(code, last) ? { at: last.end, indent, pre: "\n" + indent, post: "" } : { at: last.end, indent, pre: " ", post: "" }
  }
  // no element yet: after its words, or on a line of its own
  return { at: parent.closeStart, indent: parentIndent + "  ", pre: "\n" + parentIndent + "  ", post: code.slice(lineStart(code, parent.closeStart), parent.closeStart).trim() === "" ? "" : "\n" + parentIndent }
}

/** The children of the element at `parent` as both the code and the canvas have them. */
function childrenAt(code: string, layers: EditLayers, parent: string, component: string) {
  const p = locate(code, layers, parent, component)
  if ("why" in p) return p
  if (!p.el.intrinsic) return { why: `Its children are drawn by ${p.el.name}'s own code.` }
  const kids = elementKids(p.el, p.all)
  if ("why" in kids) return kids
  const chain = chainTo(layers, parent)!
  const node = chain[chain.length - 1]
  if (kids.length !== base(node).length) return { why: `What ${p.el.name} holds in the code does not line up with what is drawn.` }
  return { el: p.el, kids, node }
}

/** The number of the code's children before position `index` among all those drawn. */
const baseBefore = (node: LayerNode, index: number) => node.children.slice(0, index).filter((c) => !c.added).length

/** The code with `jsx(indent)` added in `parent` at position `index` (as drawn). */
export function insertAt(code: string, layers: EditLayers, parent: string, index: number, jsx: (indent: string) => string, component: string): string | { why: string } {
  const r = childrenAt(code, layers, parent, component)
  if ("why" in r) return r
  const b = baseBefore(r.node, index)
  const p = insertionPoint(code, r.el, r.kids, r.kids[b] ?? null)
  if ("why" in p) return p
  return code.slice(0, p.at) + p.pre + jsx(p.indent) + p.post + code.slice(p.at)
}

/** The element at `sel` in its parent's code children (or why not). */
function childOf(code: string, layers: EditLayers, sel: string, component: string) {
  const parent = sel.slice(0, sel.lastIndexOf(" > "))
  const r = childrenAt(code, layers, parent, component)
  if ("why" in r) return r
  const node = r.node.children.find((c) => c.selector === sel)
  if (!node) return { why: "That element is not among the component's layers." }
  if (node.added) return { why: "That element is only in the edit layer, not in the code yet." }
  return { ...r, child: r.kids[base(r.node).indexOf(node)] }
}

/** The range that takes an element out cleanly: its whole line when it has one. */
function cut(code: string, el: Jsx) {
  if (ownLine(code, el)) {
    const from = lineStart(code, el.start)
    const nl = code.indexOf("\n", el.end)
    return { from: from > 0 ? from - 1 : from, to: nl < 0 ? code.length : nl }
  }
  return { from: el.start, to: el.end }
}

export function removeAt(code: string, layers: EditLayers, sel: string, component: string): string | { why: string } {
  const r = childOf(code, layers, sel, component)
  if ("why" in r) return r
  const c = cut(code, r.child)
  return code.slice(0, c.from) + code.slice(c.to)
}

export function duplicateAt(code: string, layers: EditLayers, sel: string, component: string): string | { why: string } {
  const r = childOf(code, layers, sel, component)
  if ("why" in r) return r
  const text = code.slice(r.child.start, r.child.end)
  const sep = ownLine(code, r.child) ? "\n" + indentAt(code, r.child.start) : " "
  return code.slice(0, r.child.end) + sep + text + code.slice(r.child.end)
}

const reindent = (text: string, from: string, to: string) => text.split("\n").map((l, i) => (i && l.startsWith(from) ? to + l.slice(from.length) : l)).join("\n")

/** The element at `sel` moved into `parent` at position `at` among what is drawn there now (itself still in place). */
export function moveTo(code: string, layers: EditLayers, sel: string, parent: string, at: number, component: string): string | { why: string } {
  const src = childOf(code, layers, sel, component)
  if ("why" in src) return src
  const dst = childrenAt(code, layers, parent, component)
  if ("why" in dst) return dst
  const b = baseBefore(dst.node, at)
  const before = dst.kids[b] ?? null
  if (before === src.child) return code
  const p = insertionPoint(code, dst.el, dst.kids.filter((k) => k !== src.child), before)
  if ("why" in p) return p
  const text = reindent(code.slice(src.child.start, src.child.end), indentAt(code, src.child.start), p.indent)
  const c = cut(code, src.child)
  const insert = p.pre + text + p.post
  // the later change first, so the earlier one's offsets still hold
  if (p.at >= c.to) return code.slice(0, c.from) + code.slice(c.to, p.at) + insert + code.slice(p.at)
  return code.slice(0, p.at) + insert + code.slice(p.at, c.from) + code.slice(c.to)
}

/** Classes set on the element at `sel` (an element of the code, or the outside of a component used here). */
export function classesAt(code: string, layers: EditLayers, sel: string, set: ClassChange[], themeTokens: string[], component: string): string | { why: string } {
  if (!set.length) return { why: "Nothing to write as a class." }
  const r = locate(code, layers, sel, component)
  if ("why" in r) return r
  const el = r.el
  if (el.attrs.some((a) => a.name === "style")) return { why: "It has an inline style, which would still win over a class." }
  const a = el.attrs.find((x) => x.name === "className")
  if (!a) return code.slice(0, el.attrsEnd) + ` className="${set.map((s) => s.cls).join(" ")}"` + code.slice(el.attrsEnd)
  const now = staticClass(el, code)
  if (now !== null && a.value) return code.slice(0, a.start) + `className="${withClasses(now, set, themeTokens)}"` + code.slice(a.end)
  // a class-merging call: its first list of classes takes them (what the call is given later still wins, as before)
  const m = mergedClass(el)
  if (!m) return { why: "Its classes are computed in the code (a condition or a function), so the rules leave them." }
  const lit = code.slice(m.first.start, m.first.end)
  return code.slice(0, m.first.start) + lit[0] + withClasses(String((m.first as Node & { value: string }).value), set, themeTokens) + lit[0] + code.slice(m.first.end)
}

/** The JSX element that draws `sel`, when it is a component used here (an instance): its name. */
export function instanceAt(code: string, layers: EditLayers, sel: string, component: string): string | null {
  const r = locate(code, layers, sel, component)
  return "why" in r || r.el.intrinsic ? null : r.el.name
}

const attrValue = (v: string | number | boolean) => (v === true ? "" : typeof v === "string" && !/["\n{}]/.test(v) ? `="${v}"` : `={${JSON.stringify(v)}}`)
/** Props set on the JSX element that draws `sel` (each replaced where it is written, else added), the others kept. */
export function propsAt(code: string, layers: EditLayers, sel: string, props: Record<string, string | number | boolean>, component: string): string | { why: string } {
  const r = locate(code, layers, sel, component)
  if ("why" in r) return r
  const el = r.el
  if (el.intrinsic) return { why: `It is a plain <${el.name}>, not a component: it has no props to choose (use style or text).` }
  // the later attributes first, so the earlier offsets still hold
  const edits: Array<{ from: number; to: number; text: string }> = []
  for (const [k, v] of Object.entries(props)) {
    if (!/^[A-Za-z_][\w-]*$/.test(k)) return { why: `"${k}" is not a prop name.` }
    const a = el.attrs.find((x) => x.name === k)
    if (a) edits.push({ from: a.start, to: a.end, text: v === false ? `${k}={false}` : `${k}${attrValue(v)}` })
    else edits.push({ from: el.attrsEnd, to: el.attrsEnd, text: ` ${v === false ? `${k}={false}` : `${k}${attrValue(v)}`}` })
  }
  let out = code
  for (const e of edits.sort((a, b) => b.from - a.from)) out = out.slice(0, e.from) + e.text + out.slice(e.to)
  return out
}

const quoteText = (s: string) => s.replace(/[<>{}]/g, (c) => `{"${c}"}`)

/** The words of the element at `sel`, when the code writes them as plain words. */
export function textAt(code: string, layers: EditLayers, sel: string, text: string, component: string): string | { why: string } {
  const r = locate(code, layers, sel, component)
  if ("why" in r) return r
  const parts = r.el.children.filter((c) => !(c.type === "JSXText" && !String((c as Node & { value: string }).value).trim()))
  if (parts.length !== 1 || parts[0].type !== "JSXText") return { why: "Its words are not written as plain text in the code (a value, or mixed with elements)." }
  const t = parts[0]
  const raw = code.slice(t.start, t.end)
  const lead = /^\s*/.exec(raw)![0].length
  const trail = /\s*$/.exec(raw)![0].length
  return code.slice(0, t.start + lead) + quoteText(text) + code.slice(t.end - trail)
}

/** The code importing `name` from `from`, unless it already has a `name` in scope from an import. */
export function ensureImport(code: string, name: string, from: string): string {
  if (new RegExp(`^import[^;]*\\b${name}\\b[^;]*from`, "m").test(code)) return code
  const same = new RegExp(`^import \\{([^}]*)\\} from "${from.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}"`, "m").exec(code)
  if (same) return code.slice(0, same.index) + `import {${same[1].replace(/\s*$/, "")}, ${name} } from "${from}"` + code.slice(same.index + same[0].length)
  let after = 0
  for (const m of code.matchAll(/^import [\s\S]*? from ["'][^"']+["'];?[ \t]*$/gm)) after = m.index! + m[0].length
  const line = `import { ${name} } from "${from}"`
  return after ? code.slice(0, after) + "\n" + line + code.slice(after) : line + "\n" + code
}

/** The component a draft is: what its draft replaces on the canvas. */
export const componentOf = (code: string) => /export const parts = \{\s*([A-Z]\w*)/.exec(code)?.[1] ?? ""
