/**
 * Edit actions applied (src/project/model/edit-ops.ts): each op is written into the component's code when a rule can
 * (server/autofix/edit-structure.ts, edit-classes.ts), and otherwise made in the edit layer (the visual edits), as a
 * person's edits are. The same for a person and for the design agent. Pure: the route reads and writes the files.
 */
import { applyEdit, type ManualEdit } from "../src/project/model/manual.ts"
import {
  applyVisual,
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
import { classesAt, duplicateAt, ensureImport, insertAt, jsxElements, moveTo, removeAt, textAt } from "./autofix/edit-structure.ts"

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
      const r = classesAt(code, layers, sel, set, theme.tokens, component)
      if (!ok(r)) return why(r)
      // what is now a class is no longer a visual edit (which would still win over it); the rest stays one
      const cleared = Object.fromEntries(Object.keys(op.styles).filter((k) => !(k in rest)).map((k) => [k, null]))
      const label = v.edits.find((e) => e.selector === sel)?.label ?? findLayer(layers, sel)?.node.name ?? sel
      const edits = applyEdit(v.edits, { selector: sel, label, styles: { ...cleared, ...rest } })
      return { code: r, v: { ...v, edits } }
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
      let r = insertAt(code, layers, op.parent, index, (indent) => toJsx(b, indent), component)
      if (typeof r === "string") for (const i of importsOf(b)) r = ensureImport(r, i.name, i.from)
      if (!ok(r)) return why(r)
      const baseParent = toBase(op.parent, v.edits)
      const baseIndex = parent.children.slice(0, index).filter((c) => !c.added).length
      let next: Visual = shiftAll(v, op.parent, index, 1)
      if (baseParent) next = shiftBase(next, baseParent, baseIndex, 1)
      next = { ...next, layers: insertLayer(layers, op.parent, index, layerOf(b, "", false)) }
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
      const r = removeAt(code, layers, sel, component)
      if (!ok(r)) return why(r)
      const parent = parentOf(sel)!
      const base = toBase(sel, v.edits)
      let next: Visual = { edits: v.edits.filter((e) => !within(e.selector, sel)), layers: removeLayer(layers, sel) }
      next = shiftAll(next, parent, indexOf(sel) + 1, -1)
      if (base) {
        next = { ...next, edits: next.edits.filter((e) => !(e.add?.from && within(e.add.from, base))) }
        next = shiftBase(next, parentOf(base)!, indexOf(base) + 1, -1)
      }
      return { code: r, v: next }
    }
    case "duplicate": {
      const sel = op.selector
      const node = findLayer(layers, sel)?.node
      if (!node || node.added) return { why: "That element is only in the edit layer." }
      const r = duplicateAt(code, layers, sel, component)
      if (!ok(r)) return why(r)
      const parent = parentOf(sel)!
      const at = indexOf(sel) + 1
      const copySel = childSelector(parent, node.tag, at)
      const base = toBase(sel, v.edits)
      let next: Visual = shiftAll(v, parent, at, 1)
      if (base) next = shiftBase(next, parentOf(base)!, indexOf(base) + 1, 1)
      // what was changed on it by hand is changed on the copy too
      next = { edits: [...next.edits, ...carry(v.edits, sel, copySel).filter((e) => !e.add)], layers: insertLayer(layers, parent, at, placed(node, copySel)) }
      return { code: r, v: next }
    }
    case "move": {
      const sel = op.selector
      const node = findLayer(layers, sel)?.node
      if (!node || node.added) return { why: "That element is only in the edit layer." }
      if (within(op.parent, sel)) return { why: "An element cannot be moved into itself." }
      const r = moveTo(code, layers, sel, op.parent, moveTarget(sel, op.parent, op.index), component)
      if (!ok(r)) return why(r)
      const from = parentOf(sel)!
      const moved = carry(v.edits, sel, sel)
      // out of its place…
      let next: Visual = { edits: v.edits.filter((e) => !within(e.selector, sel)), layers: removeLayer(layers, sel) }
      next = shiftAll(next, from, indexOf(sel) + 1, -1)
      const target = shiftSelector(op.parent, from, indexOf(sel) + 1, -1)
      // …into the new one
      const count = findLayer(next.layers, target)?.node.children.length ?? op.index
      const index = Math.min(op.index, count)
      next = shiftAll(next, target, index, 1)
      const to = childSelector(target, node.tag, index)
      next = { edits: [...next.edits, ...moved.map((e) => ({ ...e, selector: to + e.selector.slice(sel.length) }))], layers: insertLayer(next.layers!, target, index, placed(node, to)) }
      return { code: r, v: next }
    }
  }
}

/**
 * The ops in turn: each written into the code when a rule can, else made in the edit layer, else refused with why.
 * A list of selectors ("a, b") is one op per element.
 */
export function runEditOps(input: EditOpsInput): EditOpsOutput {
  const result: EditOpsResult = { applied: 0, inCode: 0, visual: 0, refused: [] }
  let code = input.code
  let v: Visual = { edits: input.edits, layers: input.layers }
  const one = (op: EditOp) => {
    const bad = invalidOp(op)
    if (bad) return void result.refused.push({ op, why: bad })
    // one op per element when several are named (each may or may not reach the code)
    if ((op.op === "style" || op.op === "remove") && selectorsOf(op.selector).length > 1) {
      const sels = selectorsOf(op.selector)
      // the last first: a removal does not move the ones before it
      for (const s of op.op === "remove" ? [...sels].sort((a, b) => indexOf(b) - indexOf(a)) : sels) one({ ...op, selector: s })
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
    if ("why" in visual) return void result.refused.push({ op, why: codeWhy && codeWhy !== visual.why ? `${visual.why} (In the code: ${codeWhy})` : visual.why })
    v = visual
    result.applied++
    result.visual++
  }
  for (const op of input.ops) one(op)
  return { code, edits: v.edits, layers: v.layers, result }
}
