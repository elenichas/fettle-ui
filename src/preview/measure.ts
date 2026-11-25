/**
 * The Measure tool and the Editor's on-canvas controls, inside a preview frame.
 *
 * Measure: hover an element to see its blueprint (size, padding, the gaps between its children, corner radius, the
 * size of what is inside); drag to open a lens over an area and see the blueprint of everything under it (drag the
 * lens to move it, its corner to resize it); click an element to pin it, then hover another for the distances between
 * them. Alt shows the distances from what you point at to the box holding it.
 *
 * Edit (the panel's Edit tab) measures the same way, and edits: click to select an element; drag it to move it, its
 * corners to resize it; a drag anywhere else measures an area; double-click text to change it. Alt shows the distances
 * from the selection to what you point at. Changes go to the canvas as edits.
 *
 * The overlay is outside <body> (on <html>), and aria-hidden, so the checks, which read the body, never see it.
 */
import { axisOf, distances, fromPoints, gapsBetween, height, intersects, nearMiss, offLine, overlapping, parseTranslate, px, resize, shiftBy, unevenGaps, width, type Box } from "./measure-geometry"

export type Tool = "off" | "measure" | "edit"

export type ToolsHost = {
  /** The elements the component is made of: what a lens measures. */
  roots: () => Element[]
  /** Only a frame showing the edit layer can be edited; others measure. */
  canEdit: boolean
  selectorOf: (el: Element) => string
  onSelect: (el: Element) => void
  /** Style changes made with the pointer (null clears a property). */
  onEdit: (el: Element, styles: Record<string, string | null>) => void
  /** New words typed in place; `before` is what it said (its label keeps the original). */
  onText: (el: Element, text: string, before: string) => void
  /**
   * An element dragged within an auto layout (a flex or grid parent): reordered, as a design tool does, to `index`
   * among its parent's other children. Without it, a drag moves it freely (a translate).
   */
  onReorder?: (el: Element, index: number) => void
  /** A name for an element, as the layers show it. */
  nameOf?: (el: Element) => string
  /** In Edit, with the spacing check on: what is red in the selection (or the whole component), and how to fix it. */
  onProblems?: (list: ProblemView[]) => void
  /** "Other" pressed on a finding's chip: the canvas asks for the number, and fixes it with fix(id, value). */
}

/**
 * Something the blueprint shows in red, with the ways to fix it. Each fix is a number (both sides, or the gap, take
 * it); `custom`: any other number can be typed. Applying one gives the style changes, as edits of the edit layer.
 */
export type Problem = {
  el: Element
  kind: "padding" | "around" | "gap" | "line" | "overlap"
  text: string
  /** A few characters, for the chip on the canvas ("↕ 20 · 18"): the text is its title. */
  short: string
  options: Array<{ label: string; value: number }>
  custom: boolean
  apply: (value: number) => Array<[Element, Record<string, string>]>
}
/** What the canvas is told of one: everything but the element and how to apply it. */
export type ProblemView = { id: string; selector: string; name: string; kind: Problem["kind"]; text: string; options: Problem["options"]; custom: boolean }

const num = (el: Element, prop: string) => parseFloat(getComputedStyle(el).getPropertyValue(prop)) || 0
/** Two sides that should match: the one on the 4 px grid first (the fix-all choice), then the other. */
function both(a: number, b: number): Problem["options"] {
  const [x, y] = [Math.round(a), Math.round(b)]
  const first = y % 4 === 0 && x % 4 !== 0 ? [y, x] : [x, y]
  return first.map((v) => ({ label: `Both ${v}`, value: v }))
}
/** Where a child just off the line the others share should go: how far, along the cross axis (null: no line to go to). */
function offBy(boxes: Box[], i: number, axis: "x" | "y"): number | null {
  const lines: Array<(b: Box) => number> = axis === "y" ? [(b) => b.left, (b) => (b.left + b.right) / 2, (b) => b.right] : [(b) => b.top, (b) => (b.top + b.bottom) / 2, (b) => b.bottom]
  let best: number | null = null
  for (const at of lines)
    for (const [j, o] of boxes.entries()) {
      if (j === i || !nearMiss(at(boxes[i]), at(o))) continue
      const d = Math.round(at(o)) - Math.round(at(boxes[i]))
      if (best === null || Math.abs(d) < Math.abs(best)) best = d
    }
  return best
}

/** The parent lays its children out in a row or a column (auto layout): a drag there reorders. */
function flowOf(el: Element): "row" | "column" | null {
  const p = el.parentElement
  if (!p || /^(absolute|fixed)$/.test(getComputedStyle(el).position)) return null
  const cs = getComputedStyle(p)
  if (/flex/.test(cs.display)) return cs.flexDirection.startsWith("row") ? "row" : "column"
  if (/grid/.test(cs.display)) return cs.gridAutoFlow.startsWith("column") ? "column" : "row"
  return null
}
/** Where a drop at (x, y) lands among `el`'s siblings (the others, in order): its index, and a line to show it. */
function dropIn(el: Element, x: number, y: number, flow: "row" | "column"): { index: number; line: { x: number; y: number; w: number; h: number } } {
  const others = [...el.parentElement!.children].filter((c) => c !== el)
  const shown = others.map((c, i) => ({ i, r: c.getBoundingClientRect() })).filter((o) => o.r.width || o.r.height)
  const pos = flow === "row" ? x : y
  const after = shown.find((o) => pos < (flow === "row" ? o.r.left + o.r.width / 2 : o.r.top + o.r.height / 2))
  const index = after ? after.i : others.length
  const pr = el.parentElement!.getBoundingClientRect()
  const ref = after?.r ?? shown[shown.length - 1]?.r
  const at = after ? (flow === "row" ? after.r.left : after.r.top) - 2 : ref ? (flow === "row" ? ref.right : ref.bottom) + 1 : flow === "row" ? pr.left : pr.top
  const line = flow === "row" ? { x: at, y: ref?.top ?? pr.top, w: 3, h: ref?.height ?? pr.height } : { x: ref?.left ?? pr.left, y: at, w: ref?.width ?? pr.width, h: 3 }
  return { index, line }
}

const C = {
  line: "rgba(79,70,229,.85)",
  faint: "rgba(79,70,229,.45)",
  pill: "#4338ca",
  tint: "rgba(238,242,255,.55)",
  dist: "#e11d48",
  sel: "#0d99ff",
  /** What looks like a mistake: an overlap, 12 against 13, the gap or edge that breaks the run. */
  bad: "#e11d48",
  badBand: "rgba(225,29,72,.13)",
}
const MEDIA = /^(IMG|SVG|CANVAS|VIDEO|INPUT|SELECT|TEXTAREA|IFRAME|PICTURE|HR)$/i
const INTERACTIVE = "button, a[href], input, select, textarea, [role=button], [role=switch], [role=checkbox], [role=radio], [role=tab], [role=slider]"
const MAX_ELEMENTS = 700

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect()
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
}
const visibleBox = (b: Box) => width(b) >= 0.5 && height(b) >= 0.5
/** An element holding only text (no elements inside): a label, a heading, a line of copy. */
export const textOnly = (el: Element) => el.childElementCount === 0 && !!el.textContent?.trim() && !MEDIA.test(el.tagName)

/** The children that take part in the element's layout: shown, in the flow, with a size. display: contents is looked through. */
/** Every child that can be seen, whatever its position (display: contents looked through). */
function allKids(el: Element): Element[] {
  if (el instanceof SVGElement) return []
  const out: Element[] = []
  for (const c of el.children) {
    const cs = getComputedStyle(c)
    if (cs.display === "contents") out.push(...allKids(c))
    else if (cs.display !== "none" && cs.visibility !== "hidden") out.push(c)
  }
  return out
}

function flowKids(el: Element): Element[] {
  if (el instanceof SVGElement) return []
  const out: Element[] = []
  for (const c of el.children) {
    const cs = getComputedStyle(c)
    if (cs.display === "contents") {
      out.push(...flowKids(c))
      continue
    }
    if (cs.display === "none" || cs.visibility === "hidden" || cs.position === "absolute" || cs.position === "fixed") continue
    if (!visibleBox(boxOf(c))) continue
    out.push(c)
  }
  return out
}

/* ── drawing: the overlay is rebuilt as one string each frame ── */

const abs = (b: Box, style: string) => `<div style="position:absolute;left:${b.left}px;top:${b.top}px;width:${Math.max(0, width(b))}px;height:${Math.max(0, height(b))}px;${style}"></div>`
/** A label. `at` is where its centre goes ("c"), or its top centre ("t", under a box). */
function pill(x: number, y: number, text: string, color = C.pill, at: "c" | "t" = "c") {
  const origin = at === "c" ? "translate(-50%,-50%)" : "translate(-50%,0)"
  return `<div style="position:absolute;left:${x}px;top:${y}px;transform:${origin} scale(var(--s));transform-origin:${at === "c" ? "center" : "top center"};background:${color};color:#fff;font:600 10px/1 ui-sans-serif,system-ui,sans-serif;padding:2px 4px;border-radius:3px;white-space:nowrap;font-variant-numeric:tabular-nums;box-shadow:0 1px 2px rgba(0,0,0,.18)">${text}</div>`
}
const sizeOf = (b: Box) => `${px(width(b))} × ${px(height(b))}`
const issueNote = (n: number) => (n ? ` · ${n} to check` : "")

/**
 * The blueprint of everything under `roots`, as far as `clip` (null: everywhere): padding as shaded bands, the gaps
 * between children with their size, corner radius, and the size of the small things inside (icons, avatars, controls).
 *
 * What looks like a mistake is red, and counted: things on top of each other, spacing that is nearly the same on two
 * sides but not quite (12 and 13), the gap that breaks an even run (8, 8, 9), and the child 1–2 px off the edge the
 * others line up on.
 */
function blueprint(roots: Element[], clip: Box | null, skipSize?: Element, problems?: Problem[]): { html: string; issues: number } {
  const out: string[] = []
  let issues = 0
  /** The things that should not sit on top of each other: controls, and the smallest pieces (not absolutely placed ones). */
  const items: Element[] = []
  const floats = (el: Element) => {
    for (let n: Element | null = el; n; n = n.parentElement) {
      const pos = getComputedStyle(n).position
      if (pos === "absolute" || pos === "fixed") return true
      if (roots.includes(n)) return false
    }
    return false
  }
  const queue = [...roots]
  let n = 0
  while (queue.length && n < MAX_ELEMENTS) {
    const el = queue.shift()!
    n++
    const b = boxOf(el)
    // every layer is looked into, fixed and absolutely placed ones too (a screen drawn in a fixed layer, a card's
    // overlay); the gaps and lines are measured between the children in the flow only
    queue.push(...allKids(el))
    if (!visibleBox(b)) continue
    const kids = flowKids(el)
    if (clip && !intersects(b, clip)) continue
    const cs = getComputedStyle(el)
    const leaf = !kids.length || MEDIA.test(el.tagName) || el instanceof SVGElement
    const interactive = el.matches(INTERACTIVE)
    const inControl = !interactive && !!el.parentElement?.closest(INTERACTIVE)
    if ((interactive || (leaf && !inControl)) && !floats(el)) items.push(el)
    if (leaf) {
      out.push(abs(b, `outline:1px solid ${C.faint};outline-offset:-1px`))
      // sizes for the things whose size matters: not a line of text (its size is its words), not the parts of a control
      if ((!textOnly(el) || interactive) && !inControl && el !== skipSize) out.push(pill((b.left + b.right) / 2, b.bottom + 3, sizeOf(b), C.pill, "t"))
      continue
    }
    const bt = parseFloat(cs.borderTopWidth) || 0
    const br = parseFloat(cs.borderRightWidth) || 0
    const bb = parseFloat(cs.borderBottomWidth) || 0
    const bl = parseFloat(cs.borderLeftWidth) || 0
    const pt = parseFloat(cs.paddingTop) || 0
    const pr = parseFloat(cs.paddingRight) || 0
    const pb = parseFloat(cs.paddingBottom) || 0
    const pl = parseFloat(cs.paddingLeft) || 0
    const inner: Box = { left: b.left + bl, top: b.top + bt, right: b.right - br, bottom: b.bottom - bb }
    const content: Box = { left: inner.left + pl, top: inner.top + pt, right: inner.right - pr, bottom: inner.bottom - pb }
    const drawn = pt >= 1 || pr >= 1 || pb >= 1 || pl >= 1 || bt > 0 || cs.backgroundColor !== "rgba(0, 0, 0, 0)" || interactive
    if (drawn) out.push(abs(b, `outline:1px solid ${C.faint};outline-offset:-1px;border-radius:${cs.borderRadius}`))
    if (pt >= 1 || pr >= 1 || pb >= 1 || pl >= 1) out.push(abs(content, `outline:1px dashed ${C.faint};outline-offset:-1px`))
    // padding is not painted: the dashed content box shows it, with its numbers; only what is off is filled, lightly
    const band = (r: Box, v: number, label: boolean, odd = false) => {
      if (v < 1) return
      if (odd) out.push(abs(r, `background:${C.badBand};outline:1px dashed ${C.bad};outline-offset:-1px`))
      if (label || odd) out.push(pill((r.left + r.right) / 2, (r.top + r.bottom) / 2, px(v), odd ? C.bad : C.pill))
    }
    const even = pt === pb && pt === pl && pt === pr
    // padding nearly the same on two sides but not quite
    const oddY = Math.max(pt, pb) >= 1 && nearMiss(pt, pb)
    const oddX = Math.max(pl, pr) >= 1 && nearMiss(pl, pr)
    issues += Number(oddY) + Number(oddX)
    if (oddY) problems?.push({ el, kind: "padding", text: `Padding top ${px(pt)}, bottom ${px(pb)}`, short: `↕ ${px(pt)} · ${px(pb)}`, options: both(pt, pb), custom: true, apply: (v) => [[el, { "padding-top": `${v}px`, "padding-bottom": `${v}px` }]] })
    if (oddX) problems?.push({ el, kind: "padding", text: `Padding left ${px(pl)}, right ${px(pr)}`, short: `↔ ${px(pl)} · ${px(pr)}`, options: both(pl, pr), custom: true, apply: (v) => [[el, { "padding-left": `${v}px`, "padding-right": `${v}px` }]] })
    band({ left: inner.left, top: inner.top, right: inner.right, bottom: inner.top + pt }, pt, true, oddY)
    band({ left: inner.left, top: inner.bottom - pb, right: inner.right, bottom: inner.bottom }, pb, !even, oddY)
    band({ left: inner.left, top: inner.top + pt, right: inner.left + pl, bottom: inner.bottom - pb }, pl, pl !== pt || pl !== pr, oddX)
    band({ left: inner.right - pr, top: inner.top + pt, right: inner.right, bottom: inner.bottom - pb }, pr, pr !== pt || pl !== pr, oddX)
    // the gaps between children, across the content box; the one that breaks an even run is red
    const boxes = kids.map(boxOf)
    const flex = /flex/.test(cs.display) ? (cs.flexDirection.startsWith("row") ? "x" : "y") : null
    const axis = flex ?? axisOf(boxes)
    const gaps = gapsBetween(boxes, axis)
    const uneven = unevenGaps(gaps.map((g) => g.value))
    gaps.forEach((g, i) => {
      const r: Box = axis === "y" ? { left: content.left, top: g.from, right: content.right, bottom: g.to } : { left: g.from, top: content.top, right: g.to, bottom: content.bottom }
      // a gap is a thin line across it with its size; the one that is off, lightly filled
      if (uneven[i]) out.push(abs(r, `background:${C.badBand}`))
      const mid = axis === "y" ? (r.left + r.right) / 2 : (r.top + r.bottom) / 2
      out.push(abs(axis === "y" ? { left: mid - 0.5, top: r.top, right: mid + 0.5, bottom: r.bottom } : { left: r.left, top: mid - 0.5, right: r.right, bottom: mid + 0.5 }, `background:${uneven[i] ? C.bad : C.faint}`))
      out.push(pill((r.left + r.right) / 2, (r.top + r.bottom) / 2, px(g.value), uneven[i] ? C.bad : C.pill))
      if (uneven[i]) issues++
      const next = uneven[i] ? nextAfter(kids, boxes, axis, g.to) : null
      if (next) {
        const m = Math.round(gaps.find((x, j) => !uneven[j] && x !== g)?.value ?? g.value)
        const prev = kids[kids.indexOf(next) - 1]
        const apply = (v: number): Array<[Element, Record<string, string>]> =>
          shiftBy({
            delta: v - g.value,
            axis,
            translate: getComputedStyle(next).translate,
            margin: num(next, axis === "y" ? "margin-top" : "margin-left"),
            collapses: !/flex|grid/.test(cs.display),
            prevMargin: prev ? num(prev, "margin-bottom") : 0,
          }).flatMap((s): Array<[Element, Record<string, string>]> => (s.on === "self" ? [[next, s.styles]] : prev ? [[prev, s.styles]] : []))
        problems?.push({ el: next, kind: "gap", text: `Gap ${px(g.value)}, the others ${px(m)}`, short: `gap ${px(g.value)}`, options: [{ label: `${m}, like the others`, value: m }], custom: true, apply })
      }
    })
    // the space around what it holds, nearly even on two sides but not quite (padding aside: a child moved, sized off)
    if (boxes.length) {
      const all: Box = { left: Math.min(...boxes.map((x) => x.left)), top: Math.min(...boxes.map((x) => x.top)), right: Math.max(...boxes.map((x) => x.right)), bottom: Math.max(...boxes.map((x) => x.bottom)) }
      const sides = { left: all.left - inner.left, right: inner.right - all.right, top: all.top - inner.top, bottom: inner.bottom - all.bottom }
      if (!oddX && Math.min(sides.left, sides.right) >= 1 && nearMiss(sides.left, sides.right)) {
        issues++
        const { left: l, right: rr } = sides
        problems?.push({ el, kind: "around", text: `Space left ${px(l)}, right ${px(rr)} of what it holds`, short: `↔ ${px(l)} · ${px(rr)}`, options: both(l, rr), custom: true, apply: (v) => [[el, { "padding-left": `${Math.max(0, Math.round(pl + v - l))}px`, "padding-right": `${Math.max(0, Math.round(pr + v - rr))}px` }]] })
        const y = (all.top + all.bottom) / 2
        out.push(redLine({ x1: inner.left, y1: y, x2: all.left, y2: y, value: sides.left, axis: "x" }), redLine({ x1: all.right, y1: y, x2: inner.right, y2: y, value: sides.right, axis: "x" }))
      }
      if (!oddY && Math.min(sides.top, sides.bottom) >= 1 && nearMiss(sides.top, sides.bottom)) {
        issues++
        const { top: t, bottom: bo } = sides
        problems?.push({ el, kind: "around", text: `Space above ${px(t)}, below ${px(bo)} what it holds`, short: `↕ ${px(t)} · ${px(bo)}`, options: both(t, bo), custom: true, apply: (v) => [[el, { "padding-top": `${Math.max(0, Math.round(pt + v - t))}px`, "padding-bottom": `${Math.max(0, Math.round(pb + v - bo))}px` }]] })
        const x = (all.left + all.right) / 2
        out.push(redLine({ x1: x, y1: inner.top, x2: x, y2: all.top, value: sides.top, axis: "y" }), redLine({ x1: x, y1: all.bottom, x2: x, y2: inner.bottom, value: sides.bottom, axis: "y" }))
      }
    }
    // the child just off the edge the others line up on
    offLine(boxes, axis).forEach((off, i) => {
      if (!off) return
      issues++
      const d = offBy(boxes, i, axis)
      const kid = kids[i]
      if (d !== null && kid) {
        // a margin on both sides moves it the same whether its parent lines it up at the start, the centre or the end
        const [a, b] = axis === "y" ? ["margin-left", "margin-right"] : ["margin-top", "margin-bottom"]
        // dragged off the line: the drag's translate takes it back, not a margin on top of it
        const t = parseTranslate(getComputedStyle(kid).translate)
        const dragged = (axis === "y" ? t.x : t.y) !== 0
        const apply = (v: number): Array<[Element, Record<string, string>]> =>
          dragged
            ? [[kid, { translate: axis === "y" ? `${Math.round(t.x + v)}px ${Math.round(t.y)}px` : `${Math.round(t.x)}px ${Math.round(t.y + v)}px` }]]
            : [[kid, { [a]: `${Math.round(num(kid, a) + v)}px`, [b]: `${Math.round(num(kid, b) - v)}px` }]]
        problems?.push({ el: kid, kind: "line", text: `${px(Math.abs(d))} off the line the others share`, short: `${px(Math.abs(d))} off`, options: [{ label: "Line it up", value: d }], custom: false, apply })
      }
      out.push(abs(boxes[i], `outline:1.5px solid ${C.bad};outline-offset:-1px`), pill(boxes[i].left + 24, boxes[i].top - 9, "not aligned", C.bad))
    })
    const radius = parseFloat(cs.borderTopLeftRadius) || 0
    // a pill's radius is computed as a huge number: it is "full"
    if (radius >= 1 && drawn) out.push(pill(b.left + 22, b.top + 2, `r ${radius >= Math.min(width(b), height(b)) / 2 && radius > 99 ? "full" : px(radius)}`, C.pill, "t"))
    if (interactive && el !== skipSize) out.push(pill((b.left + b.right) / 2, b.bottom + 3, sizeOf(b), C.pill, "t"))
  }
  // things on top of each other (one inside the other is not that), by at least a tenth of the smaller one
  const boxes = items.map(boxOf)
  for (const o of overlapping(boxes, 0.1)) {
    const [a, b] = [items[o.i], items[o.j]]
    if (a.contains(b) || b.contains(a) || (clip && !intersects(o.box, clip))) continue
    issues++
    // the later one moves, along the shorter way out
    const later = a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? b : a
    const down = height(o.box) <= width(o.box)
    const by = Math.ceil(down ? height(o.box) : width(o.box))
    const side = down ? "margin-top" : "margin-left"
    problems?.push({ el: later, kind: "overlap", text: `On top of another by ${px(by)}`, short: "overlap", options: [{ label: "Move it clear", value: by }], custom: false, apply: (v) => [[later, { [side]: `${Math.round(num(later, side) + v)}px` }]] })
    out.push(abs(boxes[o.i], `outline:1.5px dashed ${C.bad};outline-offset:-1px`), abs(boxes[o.j], `outline:1.5px dashed ${C.bad};outline-offset:-1px`), abs(o.box, `background:${C.badBand}`), pill((o.box.left + o.box.right) / 2, (o.box.top + o.box.bottom) / 2, "overlap", C.bad))
  }
  return { html: out.join(""), issues }
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/**
 * A finding of Wonky Watch, on the canvas: what is off, in red, and its fixes as buttons, inside the top right of
 * the element (never cut off by the frame's edge). Pressing one fixes it there and then (an edit, undone like any other).
 */
function fixChip(i: number, p: Problem, b: Box) {
  const options: Array<[number | "other", string]> = [...p.options.map((o, j): [number, string] => [j, o.label]), ...(p.custom ? [["other", "Other…"] as ["other", string]] : [])]
  const btn = (j: number | string, label: string) =>
    `<span data-fix="${i}" data-v="${j}" style="pointer-events:auto;cursor:pointer;background:#fff;color:${C.bad};border-radius:3px;padding:2px 5px">${esc(label)}</span>`
  return `<div data-fix-chip title="${esc(p.text)}" style="position:absolute;left:${b.right - 2}px;top:${b.top + 2}px;transform:translate(-100%,0) scale(var(--s));transform-origin:top right;display:flex;align-items:center;gap:3px;background:${C.bad};color:#fff;font:600 10px/1.2 ui-sans-serif,system-ui,sans-serif;padding:2px 2px 2px 6px;border-radius:5px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.25);pointer-events:auto">${esc(p.short)}${options.map(([j, label]) => btn(j, label)).join("")}</div>`
}

/** What can be measured: an element with no size of its own (a screen drawn in a fixed layer leaves #root 0 px high) gives way to its children. */
function seen(els: Element[], depth = 0): Element[] {
  return els.flatMap((el) => (visibleBox(boxOf(el)) || depth > 4 ? [el] : seen([...el.children], depth + 1)))
}

/** The child that starts where a gap ends: the one to move when the gap changes. */
function nextAfter(kids: Element[], boxes: Box[], axis: "x" | "y", to: number): Element | null {
  const i = boxes.findIndex((b) => Math.abs((axis === "x" ? b.left : b.top) - to) < 0.5)
  return i >= 0 ? kids[i] : null
}

/** A distance that looks like a mistake: a red line with its length. */
function redLine(s: { x1: number; y1: number; x2: number; y2: number; value: number; axis: "x" | "y" }) {
  const line: Box = s.axis === "x" ? { left: s.x1, top: s.y1 - 0.75, right: s.x2, bottom: s.y1 + 0.75 } : { left: s.x1 - 0.75, top: s.y1, right: s.x1 + 0.75, bottom: s.y2 }
  return abs(line, `background:${C.bad}`) + pill((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, px(s.value), C.bad)
}

/** Distance lines between two boxes, with their length. */
function distanceLines(a: Box, b: Box): string {
  const out: string[] = []
  for (const s of distances(a, b)) {
    const line: Box = s.axis === "x" ? { left: s.x1, top: s.y1 - 0.5, right: s.x2, bottom: s.y1 + 0.5 } : { left: s.x1 - 0.5, top: s.y1, right: s.x1 + 0.5, bottom: s.y2 }
    out.push(abs(line, `background:${C.dist}`))
    // end ticks
    const t = 4
    if (s.axis === "x") for (const x of [s.x1, s.x2]) out.push(abs({ left: x - 0.5, top: s.y1 - t, right: x + 0.5, bottom: s.y1 + t }, `background:${C.dist}`))
    else for (const y of [s.y1, s.y2]) out.push(abs({ left: s.x1 - t, top: y - 0.5, right: s.x1 + t, bottom: y + 0.5 }, `background:${C.dist}`))
    out.push(pill((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, px(s.value), C.dist))
  }
  return out.join("")
}

type Drag =
  | { kind: "lens-new"; x: number; y: number; moved: boolean; target: Element }
  | { kind: "lens-move"; x: number; y: number; lens: Box }
  | { kind: "lens-size"; x: number; y: number; lens: Box }
  | { kind: "edit-move"; x: number; y: number; moved: boolean; el: Element; start: { x: number; y: number }; target: Element }
  | { kind: "edit-size"; x: number; y: number; el: Element; corner: "nw" | "ne" | "sw" | "se"; start: { w: number; h: number }; last?: { w: number; h: number } }
  | { kind: "click"; target: Element }

export function createTools(host: ToolsHost) {
  let tool: Tool = "off"
  let scale = 1
  let hovered: Element | null = null
  let pinned: Element | null = null
  let selected: Element | null = null
  /** Selected with it (Shift-click): the Editor's changes go to all of them, so several texts take one colour at once. */
  let also: Element[] = []
  let lens: Box | null = null
  let alt = false
  let drag: Drag | null = null
  let editing: { el: HTMLElement; before: string } | null = null
  let frame = 0
  /** The spacing check: the blueprint on hover, and its red findings listed with their fixes. */
  let spacing = true
  let problems = new Map<string, Problem>()
  /** The findings as drawn on the canvas, by the number their chip carries. */
  let chips: Array<[string, Problem]> = []
  let problemsTimer = 0
  let lastProblems = ""
  const reportProblems = () => {
    clearTimeout(problemsTimer)
    problemsTimer = window.setTimeout(() => {
      const list: Problem[] = []
      // the selection (in Edit), else the whole component; a screen has no component roots: the page it draws
      const roots = selected?.isConnected ? [selected] : host.roots()
      const scope = seen(roots.length ? roots : [document.getElementById("root") ?? document.body])
      if (tool !== "off" && spacing && host.canEdit) blueprint(scope, null, undefined, list)
      // named by what it is, so each frame showing the edit layer (one per width) knows a finding by the same name
      problems = new Map(list.map((p) => [`${p.kind}|${host.selectorOf(p.el)}|${p.text}`, p]))
      const views = [...problems].map(([id, p]): ProblemView => ({ id, selector: host.selectorOf(p.el), name: host.nameOf?.(p.el) ?? p.el.tagName.toLowerCase(), kind: p.kind, text: p.text, options: p.options, custom: p.custom }))
      chips = [...problems]
      // the finding asked about is gone (fixed some other way, or the check went off): nothing left to ask
      if (asking && !problems.has(asking.id)) closeAsk()
      redraw()
      const key = JSON.stringify(views)
      if (key !== lastProblems) (lastProblems = key), host.onProblems?.(views)
    }, 200)
  }
  /** Fixes, merged per element so each element gets one edit. */
  const applyFixes = (fixes: Array<[Element, Record<string, string>]>) => {
    const by = new Map<Element, Record<string, string>>()
    for (const [el, styles] of fixes) by.set(el, { ...by.get(el), ...styles })
    for (const [el, styles] of by) host.onEdit(el, styles)
  }

  const layer = document.createElement("div")
  layer.id = "canvas-measure"
  layer.setAttribute("aria-hidden", "true")
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483646;overflow:hidden"
  /** While a pointer resizes or moves something, its new size shows at once: this rule wins over the edits until they arrive. */
  const live = document.createElement("style")
  live.id = "canvas-live-edit"
  const cursor = document.createElement("style")
  document.head.append(live, cursor)

  /**
   * "Other…" on a finding: a number field right under the button pressed (never somewhere else on the screen), with
   * Apply. Enter applies, Escape or a click elsewhere closes it. It lives beside the layer, which is redrawn often.
   */
  const askBox = document.createElement("form")
  askBox.id = "canvas-fix-ask"
  let asking: { id: string; problem: Problem } | null = null
  const closeAsk = () => {
    asking = null
    askBox.remove()
  }
  const openAsk = (id: string, problem: Problem, at: DOMRect) => {
    asking = { id, problem }
    const first = problem.options[0]?.value
    askBox.style.cssText = `position:fixed;left:${at.left}px;top:${at.bottom + 4}px;z-index:2147483647;transform:scale(${scale});transform-origin:top left;display:flex;align-items:center;gap:4px;background:#fff;color:#111;border:1px solid ${C.bad};border-radius:6px;padding:4px;font:500 11px/1.2 ui-sans-serif,system-ui,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.18);white-space:nowrap;pointer-events:auto`
    askBox.innerHTML =
      `<span style="color:#555;padding:0 2px">Both</span>` +
      `<input name="v" type="number" min="0" step="1" value="${first ?? ""}" aria-label="${esc(problem.text)}: a number for both" style="width:52px;height:22px;box-sizing:border-box;border:1px solid #ccc;border-radius:4px;padding:0 4px;font:inherit;color:inherit;background:#fff">` +
      `<span style="color:#555">px</span>` +
      `<button type="submit" style="height:22px;border:0;border-radius:4px;background:${C.bad};color:#fff;padding:0 8px;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer">Apply</button>` +
      `<button type="button" data-ask-close aria-label="Cancel" style="height:22px;width:22px;border:0;border-radius:4px;background:transparent;color:#777;font:14px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer">×</button>`
    document.documentElement.append(askBox)
    // kept inside the frame: a narrow phone would cut it off, so it lines up with the button's right edge instead
    const r = askBox.getBoundingClientRect()
    if (r.right > innerWidth - 4) askBox.style.left = `${Math.max(4, Math.min(at.right, innerWidth - 4) - r.width)}px`
    if (r.bottom > innerHeight - 4) askBox.style.top = `${Math.max(4, at.top - 4 - r.height)}px`
    const input = askBox.querySelector("input")!
    input.focus()
    input.select()
  }
  askBox.addEventListener("submit", (e) => {
    e.preventDefault()
    const v = Number((askBox.querySelector("input") as HTMLInputElement).value)
    if (asking && Number.isFinite(v) && v >= 0) applyFixes(asking.problem.apply(Math.round(v)))
    closeAsk()
  })
  askBox.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("[data-ask-close]")) closeAsk()
  })
  askBox.addEventListener("keydown", (e) => {
    if (e.key === "Escape") (e.preventDefault(), closeAsk())
  })
  const inAsk = (n: EventTarget | null) => n instanceof Node && askBox.contains(n)

  const ours = (n: EventTarget | null) => n instanceof Element && !!n.closest("#canvas-measure")
  const at = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)
    return el && !ours(el) && el !== document.documentElement ? el : null
  }

  function draw() {
    frame = 0
    if (tool === "off") return void layer.remove()
    if (!layer.isConnected) document.documentElement.append(layer)
    layer.style.setProperty("--s", String(scale))
    const html: string[] = []
    const sel = tool === "edit" && selected?.isConnected ? selected : null
    // the measuring layer, in both tools: a lens over an area, or the blueprint of what the pointer is on
    {
      if (lens) {
        const clip = `clip-path:inset(${lens.top}px calc(100% - ${lens.right}px) calc(100% - ${lens.bottom}px) ${lens.left}px)`
        const bp = blueprint(host.roots(), lens)
        html.push(`<div style="position:absolute;inset:0;${clip}"><div style="position:absolute;inset:0;background:${C.tint}"></div>${bp.html}</div>`)
        html.push(abs(lens, `outline:1.5px solid ${C.line};outline-offset:-1px`))
        html.push(abs({ left: lens.right - 5, top: lens.bottom - 5, right: lens.right + 5, bottom: lens.bottom + 5 }, `background:#fff;border:1.5px solid ${C.line};border-radius:2px;transform:scale(var(--s))`))
        html.push(pill((lens.left + lens.right) / 2, lens.bottom + 6, sizeOf(lens) + issueNote(bp.issues), bp.issues ? C.bad : C.pill, "t"))
      } else if (hovered && hovered !== sel && !drag && !editing) {
        const b = boxOf(hovered)
        const clip = `clip-path:inset(${b.top - 1}px calc(100% - ${b.right + 1}px) calc(100% - ${b.bottom + 1}px) ${b.left - 1}px)`
        const bp = spacing ? blueprint([hovered], b, hovered) : { html: "", issues: 0 }
        if (spacing) html.push(`<div style="position:absolute;inset:0;${clip}">${bp.html}</div>`)
        html.push(abs(b, `outline:1.5px solid ${C.line};outline-offset:-1px`))
        html.push(pill((b.left + b.right) / 2, b.bottom + 6, sizeOf(b) + issueNote(bp.issues), bp.issues ? C.bad : C.pill, "t"))
      }
    }
    if (tool === "measure") {
      if (pinned?.isConnected) {
        const p = boxOf(pinned)
        html.push(abs(p, `outline:1.5px solid ${C.dist};outline-offset:-1px`))
        if (hovered && hovered !== pinned && !drag) html.push(abs(boxOf(hovered), `outline:1px dashed ${C.dist};outline-offset:-1px`), distanceLines(p, boxOf(hovered)))
      } else if (alt && hovered?.parentElement && !drag) html.push(distanceLines(boxOf(hovered), boxOf(hovered.parentElement)))
    } else {
      if (sel) {
        const b = boxOf(sel)
        html.push(abs(b, `outline:1.5px solid ${C.sel};outline-offset:-1px`))
        if (!editing)
          for (const c of ["nw", "ne", "sw", "se"] as const) {
            const x = c.endsWith("w") ? b.left : b.right
            const y = c.startsWith("n") ? b.top : b.bottom
            html.push(`<div data-handle="${c}" style="position:absolute;left:${x - 4}px;top:${y - 4}px;width:8px;height:8px;background:#fff;border:1.5px solid ${C.sel};border-radius:1px;box-sizing:border-box;pointer-events:auto;cursor:${c === "nw" || c === "se" ? "nwse" : "nesw"}-resize;transform:scale(var(--s))"></div>`)
          }
        const more = also.filter((a) => a.isConnected)
        for (const a of more) html.push(abs(boxOf(a), `outline:1.5px solid ${C.sel};outline-offset:-1px`))
        html.push(pill((b.left + b.right) / 2, b.bottom + 7, more.length ? `${more.length + 1} selected` : sizeOf(b), C.sel, "t"))
        if (alt && hovered && hovered !== sel && !drag) html.push(abs(boxOf(hovered), `outline:1px dashed ${C.dist};outline-offset:-1px`), distanceLines(b, boxOf(hovered)))
        else if (alt && sel.parentElement && !drag) html.push(distanceLines(b, boxOf(sel.parentElement)))
      }
    }
    // Wonky Watch's findings in the selection, each with its fixes, to press right here
    if (spacing && host.canEdit && !drag && !editing)
      chips.forEach(([, p], i) => p.el.isConnected && html.push(fixChip(i, p, boxOf(p.el))))
    layer.innerHTML = html.join("")
  }
  const redraw = () => tool !== "off" && !frame && (frame = requestAnimationFrame(draw))

  /** Where a drag in an auto layout will put it. */
  const dropLine = document.createElement("div")
  dropLine.id = "canvas-drop-line"
  dropLine.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;background:${C.sel};border-radius:2px`
  function setLive(el: Element, css: string) {
    live.textContent = `${host.selectorOf(el)}{${css}}`
  }

  /* ── text, typed in place ── */
  function startText(el: HTMLElement) {
    editing = { el, before: el.textContent ?? "" }
    el.contentEditable = "plaintext-only"
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    getSelection()?.removeAllRanges()
    getSelection()?.addRange(range)
    el.addEventListener("blur", endText, { once: true })
    redraw()
  }
  function endText(save: boolean | Event = true) {
    if (!editing) return
    const { el, before } = editing
    editing = null
    el.removeAttribute("contenteditable")
    getSelection()?.removeAllRanges()
    const text = el.textContent ?? ""
    if (save !== false && text !== before) host.onText(el, text, before)
    else if (save === false) el.textContent = before
    redraw()
  }

  /* ── the pointer: in a tool, the app is a picture of itself and does not react ── */
  const block = (e: Event) => {
    if (tool === "off") return false
    if (inAsk(e.target)) return false
    if (editing && editing.el.contains(e.target as Node)) return false
    e.stopPropagation()
    if (e.cancelable) e.preventDefault()
    return true
  }
  const onMove = (e: PointerEvent) => {
    if (tool === "off") return
    alt = e.altKey
    if (!drag || drag.kind === "click") {
      const el = at(e.clientX, e.clientY)
      if (el !== hovered) hovered = el
      return redraw()
    }
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (drag.kind === "lens-new") {
      if (!drag.moved && Math.hypot(dx, dy) < 4) return
      drag.moved = true
      lens = fromPoints(drag.x, drag.y, e.clientX, e.clientY)
    } else if (drag.kind === "lens-move") lens = { left: drag.lens.left + dx, top: drag.lens.top + dy, right: drag.lens.right + dx, bottom: drag.lens.bottom + dy }
    else if (drag.kind === "lens-size") lens = fromPoints(drag.lens.left, drag.lens.top, drag.lens.right + dx, drag.lens.bottom + dy)
    else if (drag.kind === "edit-move") {
      if (!drag.moved && Math.hypot(dx, dy) < 4) return
      drag.moved = true
      setLive(drag.el, `translate:${Math.round(drag.start.x + dx)}px ${Math.round(drag.start.y + dy)}px !important;opacity:.6 !important`)
      // in an auto layout it reorders: a line shows where it will go
      const flow = host.onReorder ? flowOf(drag.el) : null
      if (flow) {
        const l = dropIn(drag.el, e.clientX, e.clientY, flow).line
        Object.assign(dropLine.style, { left: `${l.x}px`, top: `${l.y}px`, width: `${l.w}px`, height: `${l.h}px` })
        if (!dropLine.isConnected) document.body.append(dropLine)
      }
    } else if (drag.kind === "edit-size") {
      drag.last = resize(drag.start, drag.corner, dx, dy, e.shiftKey)
      setLive(drag.el, `width:${drag.last.w}px !important;height:${drag.last.h}px !important;box-sizing:border-box !important`)
    }
    redraw()
  }
  const onDown = (e: PointerEvent) => {
    if (tool === "off" || e.button !== 0 || inAsk(e.target)) return
    closeAsk()
    // a fix pressed on the canvas
    const fix = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-fix]") : null
    if (fix && host.canEdit) {
      block(e)
      const [id, found] = chips[Number(fix.dataset.fix)] ?? []
      if (id && found && fix.dataset.v === "other") return void openAsk(id, found, fix.getBoundingClientRect())
      const opt = found?.options[Number(fix.dataset.v)]
      if (found && opt) applyFixes(found.apply(opt.value))
      return
    }
    if (e.target instanceof Element && e.target.closest("[data-fix-chip]")) return void block(e)
    if (editing && editing.el.contains(e.target as Node)) return
    if (editing) endText()
    block(e)
    const target = (e.target as Element) ?? null
    if (tool === "measure") {
      const inside = lens && e.clientX >= lens.left && e.clientX <= lens.right && e.clientY >= lens.top && e.clientY <= lens.bottom
      const corner = lens && Math.abs(e.clientX - lens.right) < 10 * scale && Math.abs(e.clientY - lens.bottom) < 10 * scale
      if (lens && corner) drag = { kind: "lens-size", x: e.clientX, y: e.clientY, lens }
      else if (lens && inside) drag = { kind: "lens-move", x: e.clientX, y: e.clientY, lens }
      else drag = { kind: "lens-new", x: e.clientX, y: e.clientY, moved: false, target: at(e.clientX, e.clientY) ?? target }
    } else {
      const handle = target instanceof Element ? target.closest<HTMLElement>("[data-handle]") : null
      if (handle && selected) {
        const h = selected as HTMLElement
        drag = { kind: "edit-size", x: e.clientX, y: e.clientY, el: selected, corner: handle.dataset.handle as "nw", start: { w: h.offsetWidth ?? width(boxOf(selected)), h: h.offsetHeight ?? height(boxOf(selected)) } }
      } else {
        const el = at(e.clientX, e.clientY)
        const corner = lens && Math.abs(e.clientX - lens.right) < 10 * scale && Math.abs(e.clientY - lens.bottom) < 10 * scale
        if (el && selected && (el === selected || selected.contains(el)) && host.canEdit) drag = { kind: "edit-move", x: e.clientX, y: e.clientY, moved: false, el: selected, start: parseTranslate(getComputedStyle(selected).translate), target: el }
        else if (lens && corner) drag = { kind: "lens-size", x: e.clientX, y: e.clientY, lens }
        // anywhere else: a click selects, a drag measures an area
        else drag = { kind: "lens-new", x: e.clientX, y: e.clientY, moved: false, target: el ?? target }
      }
    }
    try {
      document.documentElement.setPointerCapture(e.pointerId)
    } catch {
      /* a synthetic event has no pointer to capture */
    }
    redraw()
  }
  const onUp = (e: PointerEvent) => {
    if (tool === "off" || !drag) return
    block(e)
    const d = drag
    drag = null
    if (d.kind === "lens-new" && !d.moved) {
      // a click closes the lens, and pins what is under the pointer (again: unpins), or in Edit selects it
      lens = null
      const el = at(e.clientX, e.clientY)
      if (tool === "edit") select(el ?? d.target, e.shiftKey)
      else pinned = el && el !== pinned ? el : null
    } else if (d.kind === "edit-move") {
      dropLine.remove()
      const flow = d.moved && host.onReorder ? flowOf(d.el) : null
      if (flow) {
        live.textContent = ""
        host.onReorder!(d.el, dropIn(d.el, e.clientX, e.clientY, flow).index)
      } else if (d.moved) host.onEdit(d.el, { translate: `${Math.round(d.start.x + e.clientX - d.x)}px ${Math.round(d.start.y + e.clientY - d.y)}px` })
      else select(d.target, e.shiftKey)
    } else if (d.kind === "edit-size" && d.last) host.onEdit(d.el, { width: `${d.last.w}px`, height: `${d.last.h}px`, "box-sizing": "border-box" })
    else if (d.kind === "click") select(d.target)
    redraw()
  }
  const onDbl = (e: MouseEvent) => {
    if (tool !== "edit" || !host.canEdit) return
    block(e)
    // the text under the pointer: the element holding only text there
    let el = at(e.clientX, e.clientY)
    while (el && !textOnly(el) && el.childElementCount === 1) el = el.firstElementChild
    if (el instanceof HTMLElement && textOnly(el)) {
      select(el)
      startText(el)
    }
  }
  const onKey = (e: KeyboardEvent) => {
    if (tool === "off" || inAsk(e.target)) return
    if (e.key === "Alt") (alt = e.type === "keydown"), redraw()
    if (e.type !== "keydown") return
    if (editing) {
      if (e.key === "Escape") (e.preventDefault(), endText(false))
      else if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), endText())
      return
    }
    if (e.key === "Escape") {
      lens = null
      pinned = null
      redraw()
    }
  }

  for (const t of ["click", "mousedown", "mouseup", "touchstart", "touchend", "submit", "contextmenu"] as const) document.addEventListener(t, (e) => void (editing && editing.el.contains(e.target as Node) ? 0 : block(e)), true)
  document.addEventListener("pointermove", onMove, true)
  document.addEventListener("pointerdown", onDown, true)
  document.addEventListener("pointerup", onUp, true)
  document.addEventListener("dblclick", onDbl, true)
  document.addEventListener("keydown", onKey, true)
  document.addEventListener("keyup", onKey, true)
  document.addEventListener("pointerleave", () => ((hovered = null), redraw()))
  addEventListener("scroll", redraw, true)
  addEventListener("resize", redraw)

  /** add (Shift-click): select it with what is selected, or take it out again; a plain click selects it alone. */
  function select(el: Element | null, add = false) {
    if (tool !== "edit" || !el) return
    // adding a part of what is selected (the whole card, selected when Edit opens) starts the selection with that part
    if (add && selected && selected !== el && !selected.contains(el) && !el.contains(selected)) {
      also = also.includes(el) ? also.filter((a) => a !== el) : [...also.filter((a) => !a.contains(el) && !el.contains(a)), el]
    } else if (!(add && selected === el)) {
      selected = el
      also = []
    }
    host.onSelect(selected!)
    reportProblems()
    redraw()
  }

  return {
    get tool() {
      return tool
    },
    get selected() {
      return selected
    },
    /** What is selected with it (Shift-click), still on the page. */
    get also() {
      return also.filter((a) => a.isConnected)
    },
    set(next: Tool, zoom = 1) {
      // labels keep a readable size when the canvas is zoomed out
      scale = Math.min(3, Math.max(1, 1 / (zoom || 1)))
      if (next === "edit" && !host.canEdit) next = "measure"
      if (next !== tool) {
        if (editing) endText()
        hovered = pinned = null
        lens = null
        drag = null
        if (next !== "edit") (selected = null), (also = [])
        live.textContent = ""
      }
      tool = next
      reportProblems()
      cursor.textContent = tool === "measure" ? "*{cursor:crosshair !important}" : tool === "edit" ? "*{cursor:default !important}" : ""
      if (tool === "off") layer.remove(), closeAsk()
      redraw()
    },
    /** Select by the canvas (from the Editor panel): the same element, or its parent. */
    select(el: Element | null, add = false) {
      if (!el) return
      if (add && selected) return select(el, true)
      selected = el
      also = []
      host.onSelect(el)
      reportProblems()
      redraw()
    },
    /** The edits arrived from the canvas: the live preview of a drag gives way to them. */
    refresh() {
      live.textContent = ""
      reportProblems()
      redraw()
    },
    /** The spacing check on or off: the blueprint on hover, and its findings with their fixes. */
    setSpacing(on: boolean) {
      if (on === spacing) return
      spacing = on
      reportProblems()
      redraw()
    },
    /** Fix one finding of the spacing check, with one of its numbers (or a number typed), or all with their first. */
    fix(id: string | null, value?: number) {
      if (!host.canEdit) return
      if (id === null) return applyFixes([...problems.values()].flatMap((p) => p.apply(p.options[0].value)))
      const p = problems.get(id)
      if (p) applyFixes(p.apply(value ?? p.options[0].value))
    },
    /** True while a pointer is resizing or moving something, or text is being typed. */
    get busy() {
      return !!drag || !!editing
    },
  }
}
