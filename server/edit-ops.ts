/**
 * Edit actions applied (src/project/model/edit-ops.ts): each op is written into the component's code when a rule can
 * (server/autofix/edit-structure.ts, edit-classes.ts), and otherwise made in the edit layer (the visual edits), as a
 * person's edits are. The same for a person and for the design agent. Pure: the route reads and writes the files.
 */
import { applyEdit, type ManualEdit } from "../src/project/model/manual.ts"
import {
  allLayers,
  applyVisual,
  isPositional,
  outline,
  resolveSelector,
  setNode,
  blueprintFor,
  childSelector,
  findLayer,
  importsOf,
  indexOf,
  insertLayer,
  invalidOp,
  layerOf,
  moveTarget,
  parentOf,
  removeLayer,
  selectorsOf,
  shiftAll,
  shiftBase,
  shiftSelector,
  textLayer,
  toBase,
  toJsx,
  within,
  type EditLayers,
  type EditLibrary,
  type EditOp,
  type EditOpsResult,
  type LayerNode,
  type Visual,
} from "../src/project/model/edit-ops.ts"
import { classesFor, type EditTheme } from "./autofix/edit-classes.ts"
import { classesAt, duplicateAt, ensureImport, insertAt, instanceAt, jsxElements, locate, moveTo, propsAt, removeAt, textAt } from "./autofix/edit-structure.ts"

export type EditOpsInput = {
  /** the component's code (its draft, or the source it would be drafted from); null when the rules cannot reach it */
  code: string | null
  /** the component this code is (its name) */
  component: string
  layers: EditLayers | null
  edits: ManualEdit[]
  ops: EditOp[]
  lib: EditLibrary
  theme: EditTheme
}
export type EditOpsOutput = { code: string | null; edits: ManualEdit[]; layers: EditLayers | null; result: EditOpsResult }

const parses = (code: string) => {
  try {
    jsxElements(code)
    return true
  } catch {
    return false
  }
}

/** A copy of a node, every selector in it made again from where it now is. */
function placed(n: LayerNode, selector: string): LayerNode {
  return { ...n, selector, children: n.children.map((c, i) => placed(c, childSelector(selector, c.tag, i))) }
}

/** The edits on an element and inside it, carried to where it now is (`to`). */
const carry = (edits: ManualEdit[], from: string, to: string) => edits.filter((e) => within(e.selector, from)).map((e) => ({ ...e, selector: to + e.selector.slice(from.length) }))

type Step = { code: string; v: Visual } | { why: string }

/** One op written into the code, the edits and layers following it; or why the rules cannot. */
function inCode(code: string, v: Visual, op: EditOp, input: EditOpsInput): Step {
  const layers = v.layers!
  const { component, theme, lib } = input
  const ok = (next: string | { why: string }): next is string => typeof next === "string" && parses(next)
  const why = (r: string | { why: string }) => (typeof r === "string" ? { why: "The change would not parse." } : r)
  switch (op.op) {
    case "style": {
      const sels = selectorsOf(op.selector)
      if (sels.length !== 1) return { why: "one at a time" }
      const sel = sels[0]
      if (v.edits.find((e) => e.selector === sel)?.add) return { why: "That element is only in the edit layer, not in the code yet." }
      const { set, rest } = classesFor(op.styles, theme)
      if (!set.length) return { why: "None of these values is on the theme, so there is no class to write." }
      const label = v.edits.find((e) => e.selector === sel)?.label ?? findLayer(layers, sel)?.node.name ?? sel
      // (on a library component used here too: the person's choice is written as they made it, and the checks say
      // what they think of it, as for any change)
      const r = classesAt(code, layers, sel, set, theme.tokens, component)
      if (!ok(r)) return why(r)
      // what is now a class is no longer a visual edit (which would still win over it); the rest stays one
      const cleared = Object.fromEntries(Object.keys(op.styles).filter((k) => !(k in rest)).map((k) => [k, null]))
      const edits = applyEdit(v.edits, { selector: sel, label, styles: { ...cleared, ...rest } })
      return { code: r, v: { ...v, edits } }
    }
    case "props": {
      if (v.edits.find((e) => e.selector === op.selector)?.add) return { why: "That element is only in the edit layer." }
      const inst = instanceAt(code, layers, op.selector, component)
      const lv = inst ? lib.library[inst]?.variants : undefined
      if (inst && lv && typeof op.props.variant === "string" && Object.keys(lv).length && !(op.props.variant in lv)) return { why: `${inst} has no "${op.props.variant}" variant (it has ${Object.keys(lv).join(", ")}).` }
      const r = propsAt(code, layers, op.selector, op.props, component)
      if (!ok(r)) return why(r)
      const variant = typeof op.props.variant === "string" ? op.props.variant : undefined
      const size = typeof op.props.size === "string" ? op.props.size : undefined
      const next = inst && (variant || size) ? setNode(layers, op.selector, (n) => {
        const inst2 = { ...(n.instance ?? { name: inst }), ...(variant ? { variant } : {}), ...(size ? { size } : {}) }
        const cls = libraryClasses(lib, inst, inst2.variant, inst2.size)
        return { ...n, ...(cls ? { cls } : {}), instance: inst2 }
      }) : layers
      return { code: r, v: { ...v, layers: next } }
    }
    case "text": {
      if (v.edits.find((e) => e.selector === op.selector)?.add) return { why: "That element is only in the edit layer." }
      const r = textAt(code, layers, op.selector, op.text, component)
      if (!ok(r)) return why(r)
      const own = v.edits.find((e) => e.selector === op.selector)
      const edits = own ? applyEdit(v.edits, { selector: op.selector, label: own.label, text: null }) : v.edits
      return { code: r, v: { edits, layers: textLayer(layers, op.selector, op.text) } }
    }
    case "insert": {
      const b = blueprintFor(op, lib)
      if ("why" in b) return b
      const parent = findLayer(layers, op.parent)?.node
      if (!parent) return { why: "That parent is not among the component's layers." }
      const index = Math.min(op.index ?? parent.children.length, parent.children.length)
      const sib = twins(code, layers, op.parent, component)
      let r = insertAt(code, layers, op.parent, index, (indent) => toJsx(b, indent), component)
      if (typeof r === "string") for (const i of importsOf(b)) r = ensureImport(r, i.name, i.from)
      if (!ok(r)) return why(r)
      const next = putIn(v, sib, baseCount(parent, index), (sel) => placed(layerOf(b, "", false), sel), [])
      let out: Step = { code: r, v: next }
      // its own look, given with it: written like any style
      if (op.styles && Object.keys(op.styles).length) {
        const sel = childSelector(op.parent, b.tag, index)
        const styled = inCode(r, next, { op: "style", selector: sel, styles: op.styles }, input)
        out = "why" in styled ? { code: r, v: { ...next, edits: applyEdit(next.edits, { selector: sel, label: b.label, styles: op.styles }) } } : styled
      }
      return out
    }
    case "remove": {
      const sels = selectorsOf(op.selector)
      if (sels.length !== 1) return { why: "one at a time" }
      const sel = sels[0]
      const parentSel = parentOf(sel)!
      const parent = findLayer(layers, parentSel)?.node
      if (!parent) return { why: "That element is not among the component's layers." }
      const sib = twins(code, layers, parentSel, component)
      const r = removeAt(code, layers, sel, component)
      if (!ok(r)) return why(r)
      return { code: r, v: takeOut(v, sib, baseCount(parent, indexOf(sel))).v }
    }
    case "duplicate": {
      const sel = op.selector
      const node = findLayer(layers, sel)?.node
      const parentSel = parentOf(sel)!
      const parent = findLayer(layers, parentSel)?.node
      if (!node || node.added || !parent) return { why: "That element is only in the edit layer." }
      const sib = twins(code, layers, parentSel, component)
      const r = duplicateAt(code, layers, sel, component)
      if (!ok(r)) return why(r)
      const b = baseCount(parent, indexOf(sel))
      // what was changed on it by hand is changed on the copy too, in every sample
      const copies = sib.map((t) => {
        const tn = findLayer(layers, t)?.node
        const c = tn && baseOf(tn)[b]
        return c ? { node: c, edits: relative(v.edits, c.selector).filter((e) => !e.add) } : null
      })
      let next = v
      sib.forEach((t, k) => {
        const c = copies[k]
        if (c) next = putIn(next, [t], b + 1, (s) => placed(c.node, s), c.edits)
      })
      return { code: r, v: next }
    }
    case "move": {
      const sel = op.selector
      const node = findLayer(layers, sel)?.node
      if (!node || node.added) return { why: "That element is only in the edit layer." }
      if (within(op.parent, sel)) return { why: "An element cannot be moved into itself." }
      const fromSel = parentOf(sel)!
      const from = findLayer(layers, fromSel)?.node
      const to = findLayer(layers, op.parent)?.node
      if (!from || !to) return { why: "That element is not among the component's layers." }
      const fromTwins = twins(code, layers, fromSel, component)
      const toTwins = twins(code, layers, op.parent, component)
      const r = moveTo(code, layers, sel, op.parent, moveTarget(sel, op.parent, op.index), component)
      if (!ok(r)) return why(r)
      const b = baseCount(from, indexOf(sel))
      // where it lands, among the code's children of the new parent once it has left
      const others = to.children.filter((c) => c.selector !== sel)
      const tb = others.slice(0, op.index).filter((c) => !c.added).length
      // out of its place in every sample, then into the new one in the same sample (its selector may have moved up)
      const rootOf = (x: string) => layers.roots.find((root) => within(x, root.selector))?.selector
      const out = takeOut(v, fromTwins, b)
      let next = out.v
      for (const t of toTwins) {
        const k = fromTwins.findIndex((f) => rootOf(f) === rootOf(t))
        const m = out.removed[k]
        if (!m) continue
        const target = shiftSelector(t, fromTwins[k], m.index + 1, -1)
        next = putIn(next, [target], tb, (s) => placed(m.node, s), m.edits)
      }
      return { code: r, v: next }
    }
  }
}

/** The classes a library component draws in a variant and size (what its layer shows), when the scan knows them. */
function libraryClasses(lib: EditLibrary, name: string, variant?: string, size?: string): string | null {
  const l = lib.library[name]
  if (!l?.base) return null
  // (no size given: the one it draws without, as the Add menu makes it)
  if (!size && lib.button?.name === name) size = lib.button.size
  return [l.base, variant ? l.variants[variant] : "", size ? l.sizes[size] : ""].filter(Boolean).join(" ")
}

/* ── a change to the code happens in every sample the same JSX draws ── */

/** The layers the same JSX element draws: this one, and its twins in the component's other samples on the frame. */
function twins(code: string, layers: EditLayers, sel: string, component: string): string[] {
  const me = locate(code, layers, sel, component)
  const node = findLayer(layers, sel)?.node
  if ("why" in me || !node) return [sel]
  const out = [sel]
  for (const n of allLayers(layers)) {
    if (n.selector === sel || n.added || n.tag !== node.tag) continue
    const r = locate(code, layers, n.selector, component)
    if (!("why" in r) && r.el.start === me.el.start) out.push(n.selector)
  }
  return out
}
const baseOf = (n: LayerNode) => n.children.filter((c) => !c.added)
/** How many of the code's own children come before position `index`. */
const baseCount = (n: LayerNode, index: number) => n.children.slice(0, index).filter((c) => !c.added).length
/** Where the code's `b`-th child is among all the children drawn (the end when there are fewer). */
function finalIndex(n: LayerNode, b: number): number {
  const c = baseOf(n)[b]
  return c ? n.children.indexOf(c) : n.children.length
}
/** The edits on an element and inside it, with their selectors from it ("" for itself). */
const relative = (edits: ManualEdit[], sel: string) => carry(edits, sel, "")

/** A child put in at the code's position `b` of each parent: room is made, its layer and its edits go in. */
function putIn(v: Visual, parents: string[], b: number, nodeAt: (sel: string) => LayerNode, edits: ManualEdit[]): Visual {
  let next = v
  for (const p of parents) {
    const pn = findLayer(next.layers, p)?.node
    if (!pn) continue
    const i = finalIndex(pn, b)
    next = shiftAll(next, p, i, 1)
    const base = toBase(p, next.edits)
    if (base) next = shiftBase(next, base, b, 1)
    const node = nodeAt(childSelector(p, nodeAt("").tag, i))
    next = { edits: [...next.edits, ...edits.map((e) => ({ ...e, selector: node.selector + e.selector }))], layers: insertLayer(next.layers!, p, i, node) }
  }
  return next
}

/** The code's `b`-th child of each parent taken out, with its edits; what it was is given back (to put in elsewhere). */
function takeOut(v: Visual, parents: string[], b: number): { v: Visual; removed: Array<{ node: LayerNode; edits: ManualEdit[]; index: number } | null> } {
  let next = v
  const removed = parents.map((p) => {
    const pn = findLayer(next.layers, p)?.node
    const c = pn && baseOf(pn)[b]
    if (!pn || !c) return null
    const i = pn.children.indexOf(c)
    const edits = relative(next.edits, c.selector)
    const base = toBase(c.selector, next.edits)
    next = { edits: next.edits.filter((e) => !within(e.selector, c.selector)), layers: removeLayer(next.layers!, c.selector) }
    next = shiftAll(next, p, i + 1, -1)
    if (base) {
      next = { ...next, edits: next.edits.filter((e) => !(e.add?.from && within(e.add.from, base))) }
      next = shiftBase(next, parentOf(base)!, indexOf(base) + 1, -1)
    }
    return { node: c, edits, index: i }
  })
  return { v: next, removed }
}

/**
 * The ops in turn: each written into the code when a rule can, else made in the edit layer, else refused with why.
 * A list of selectors ("a, b") is one op per element.
 */
/** The op with each selector it names made the layer's own; or why one names nothing (with what there is). */
function resolveOp(op: EditOp, layers: EditLayers | null): { op: EditOp } | { why: string } {
  // no layers (the frame has not said what it draws): only selectors by position can be trusted; anything else
  // would be a CSS rule on the whole frame
  const fix = (sel: string) => (layers ? resolveSelector(layers, sel) : isPositional(sel) ? sel.trim() : null)
  const miss = (sel: string) =>
    layers
      ? { why: `Nothing in the component matches "${sel}". Its elements (selector, then what it is):\n${outline(layers)}` }
      : { why: `The component's layers are not known yet (its frame has not reported what it draws), so "${sel}" cannot be found. Name elements by position from the preview's root (#root > div:nth-child(1) > …), or try again once the component is open on the canvas.` }
  if (op.op === "insert") {
    const p = fix(op.parent)
    return p ? { op: { ...op, parent: p } } : miss(op.parent)
  }
  const sels = selectorsOf(op.selector).map((s) => ({ s, r: fix(s) }))
  const bad = sels.find((x) => !x.r)
  if (bad) return miss(bad.s)
  const selector = sels.map((x) => x.r).join(", ")
  if (op.op === "move") {
    const p = fix(op.parent)
    return p ? { op: { ...op, selector, parent: p } } : miss(op.parent)
  }
  return { op: { ...op, selector } }
}

export function runEditOps(input: EditOpsInput): EditOpsOutput {
  const result: EditOpsResult = { applied: 0, inCode: 0, visual: 0, refused: [] }
  let code = input.code
  let v: Visual = { edits: input.edits, layers: input.layers }
  const one = (asked: EditOp) => {
    const bad = invalidOp(asked)
    if (bad) return void result.refused.push({ op: asked, why: bad })
    // selectors as the agent may write them (CSS, words): the layer each one names
    const named = resolveOp(asked, v.layers)
    if ("why" in named) return void result.refused.push({ op: asked, why: named.why })
    const op = named.op
    try {
      apply(op, asked)
    } catch (e) {
      result.refused.push({ op: asked, why: `It could not be applied: the editor met an error (${String((e as Error).message ?? e).slice(0, 160)}). Nothing was changed for it.` })
    }
  }
  const apply = (op: EditOp, asked: EditOp) => {
    // one op per element when several are named (each may or may not reach the code)
    if ((op.op === "style" || op.op === "remove") && selectorsOf(op.selector).length > 1) {
      const sels = selectorsOf(op.selector)
      // the last first: a removal does not move the ones before it
      for (const s of op.op === "remove" ? [...sels].sort((a, b) => indexOf(b) - indexOf(a)) : sels) apply({ ...op, selector: s }, asked)
      return
    }
    let codeWhy: string | null = null
    if (code !== null && v.layers) {
      const step = inCode(code, v, op, input)
      if (!("why" in step)) {
        code = step.code
        v = step.v
        result.applied++
        result.inCode++
        return
      }
      codeWhy = step.why
    }
    const visual = op.op === "insert" && op.index === undefined && !findLayer(v.layers, op.parent) ? { why: "Say where it goes (an index among the parent's children): the layers of this component are not known yet." } : applyVisual(v, op, input.lib)
    if ("why" in visual) return void result.refused.push({ op: asked, why: codeWhy && codeWhy !== visual.why ? `${visual.why} (In the code: ${codeWhy})` : visual.why })
    v = visual
    result.applied++
    result.visual++
  }
  for (const op of input.ops) one(op)
  return { code, edits: v.edits, layers: v.layers, result }
}
