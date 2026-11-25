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
import { axisOf, distances, drawnRadius, isFull, nestedRadius, fromPoints, gapsBetween, height, intersects, movedWords, nearMiss, offLine, overlapping, parseTranslate, pickTarget, placeChips, px, resize, shiftBy, sides, unevenGaps, unmoved, width, type Box } from "./measure-geometry"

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
  /** A longer name, to find it by in a list of findings (what it says, the component it is in). */
  findingNameOf?: (el: Element) => string
  /**
   * With Wonky Watch on: what is red in the component, each said to be in the selection or not, and how to fix it;
   * and what is selected (null: the whole component).
   */
  onProblems?: (list: ProblemView[], scope: Element | null) => void
  /** How far an element was moved by hand in the edit layer (a drag or a nudge: its translate), if it was. */
  movedBy?: (el: Element) => { x: number; y: number } | null
}

/**
 * Something the blueprint shows in red, with the ways to fix it. Each fix is a number (both sides, or the gap, take
 * it); `custom`: any other number can be typed. Applying one gives the style changes, as edits of the edit layer.
 */
export type Problem = {
  el: Element
  kind: "padding" | "around" | "gap" | "line" | "overlap" | "moved" | "radius"
  text: string
  /** A few characters, for the chip on the canvas ("↕ 20 · 18"): the text is its title. */
  short: string
  /** The ways to fix it ("Left 12", "Right 14"), and which one Straighten all takes. */
  options: Array<{ label: string; value: number }>
  best: number
  custom: boolean
  /** Where on the page each option's number is (the left padding, the even gaps, a corner): the line from its button points there. */
  spots?: Array<Box | null>
  /** What a number of your own (Use other) changes: where the lines from Use other go. Without it, every option's spot. */
  changes?: Box[]
  /** The style changes (null takes an edit's value away, back to the code's). */
  apply: (value: number) => Array<[Element, Record<string, string | null>]>
}
/** What the canvas is told of one: everything but the element and how to apply it. `inScope`: in what is selected. */
export type ProblemView = { id: string; selector: string; name: string; kind: Problem["kind"]; text: string; short: string; options: Problem["options"]; best: number; custom: boolean; inScope: boolean }

const num = (el: Element, prop: string) => parseFloat(getComputedStyle(el).getPropertyValue(prop)) || 0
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
 * With `depth`, the blueprint is drawn that many levels below the roots; deeper, only what is off is drawn.
 *
 * What looks like a mistake is red, and counted: things on top of each other, spacing that is nearly the same on two
 * sides but not quite (12 and 13), the gap that breaks an even run (8, 8, 9), the child 1–2 px off the edge the
 * others line up on, and a child moved by hand (dragged or nudged in Edit) off where its layout puts it. The others
 * are measured from where the layout puts the moved one, so one move is one finding, not three.
 */
/** The square a corner's curve takes (0 top left, then clockwise): where a line points at that corner. */
function cornerBox(b: Box, i: number, r: number): Box {
  const s = Math.max(6, Math.min(r, width(b) / 2, height(b) / 2))
  const left = i === 0 || i === 3 ? b.left : b.right - s
  const top = i < 2 ? b.top : b.bottom - s
  return { left, top, right: left + s, bottom: top + s }
}
type BlueprintOptions = { clip?: Box | null; skipSize?: Element; problems?: Problem[]; depth?: number; movedBy?: (el: Element) => { x: number; y: number } | null }
function blueprint(roots: Element[], o: BlueprintOptions = {}): { html: string; issues: number } {
  const { clip = null, skipSize, problems, depth: maxDepth = Infinity, movedBy } = o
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
  const queue: Array<[Element, number]> = roots.map((r) => [r, 0])
  let n = 0
  while (queue.length && n < MAX_ELEMENTS) {
    const [el, d] = queue.shift()!
    n++
    const b = boxOf(el)
    // every layer is looked into, fixed and absolutely placed ones too (a screen drawn in a fixed layer, a card's
    // overlay); the gaps and lines are measured between the children in the flow only
    queue.push(...allKids(el).map((k): [Element, number] => [k, d + 1]))
    if (!visibleBox(b)) continue
    const kids = flowKids(el)
    if (clip && !intersects(b, clip)) continue
    /** Below the depth asked for, only what is off is drawn. */
    const quiet = d > maxDepth
    const draw = (html: string) => void (quiet || out.push(html))
    const cs = getComputedStyle(el)
    const leaf = !kids.length || MEDIA.test(el.tagName) || el instanceof SVGElement
    const interactive = el.matches(INTERACTIVE)
    const inControl = !interactive && !!el.parentElement?.closest(INTERACTIVE)
    if ((interactive || (leaf && !inControl)) && !floats(el)) items.push(el)
    // corners nearly the same but not quite (8, 8, 10, 8): one radius for all four
    const corners = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => parseFloat(v) || 0)
    const shown = corners.filter((r) => r >= 1 && !isFull(r, width(b), height(b)))
    if (shown.length >= 3) {
      const odd = unevenGaps(shown)
      const off = shown.find((_, i) => odd[i])
      const usual = shown.find((_, i) => !odd[i])
      const NAMES = ["Top left", "Top right", "Bottom right", "Bottom left"]
      const offCorners = corners.map((r, i) => [r, NAMES[i]] as const).filter(([r]) => r === off).map(([, n]) => n)
      const offName = offCorners.length === 1 ? offCorners[0] : "those"
      if (off !== undefined && usual !== undefined) {
        issues++
        problems?.push({ el, kind: "radius", text: `Corners ${px(usual)} and ${px(off)}`, short: `r ${px(usual)} · ${px(off)}`, options: [{ label: "Match others", value: Math.round(usual) }, { label: `Use ${offName.toLowerCase()}`, value: Math.round(off) }], best: 0, custom: true, spots: [cornerBox(b, corners.findIndex((r) => r === usual), usual), cornerBox(b, corners.findIndex((r) => r === off), off)], apply: (v) => [[el, { "border-radius": `${v}px` }]] })
        out.push(pill(b.left + 22, b.top + 2, `r ${px(usual)} · ${px(off)}`, C.bad, "t"))
      }
    }
    if (leaf) {
      draw(abs(b, `outline:1px solid ${C.faint};outline-offset:-1px`))
      // sizes for the things whose size matters: not a line of text (its size is its words), not the parts of a control
      if ((!textOnly(el) || interactive) && !inControl && el !== skipSize) draw(pill((b.left + b.right) / 2, b.bottom + 3, sizeOf(b), C.pill, "t"))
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
    if (drawn) draw(abs(b, `outline:1px solid ${C.faint};outline-offset:-1px;border-radius:${cs.borderRadius}`))
    if (pt >= 1 || pr >= 1 || pb >= 1 || pl >= 1) draw(abs(content, `outline:1px dashed ${C.faint};outline-offset:-1px`))
    // padding is not painted: the dashed content box shows it, with its numbers; only what is off is filled, lightly
    const band = (r: Box, v: number, label: boolean, odd = false) => {
      if (v < 1) return
      if (odd) out.push(abs(r, `background:${C.badBand};outline:1px dashed ${C.bad};outline-offset:-1px`))
      if (odd) out.push(pill((r.left + r.right) / 2, (r.top + r.bottom) / 2, px(v), C.bad))
      else if (label) draw(pill((r.left + r.right) / 2, (r.top + r.bottom) / 2, px(v), C.pill))
    }
    const even = pt === pb && pt === pl && pt === pr
    // padding nearly the same on two sides but not quite
    const oddY = Math.max(pt, pb) >= 1 && nearMiss(pt, pb)
    const oddX = Math.max(pl, pr) >= 1 && nearMiss(pl, pr)
    issues += Number(oddY) + Number(oddX)
    if (oddY) problems?.push({ el, kind: "padding", text: `Padding top ${px(pt)}, bottom ${px(pb)}`, short: `↕ ${px(pt)} · ${px(pb)}`, ...sides(pt, pb, ["Top", "Bottom"]), custom: true, spots: [{ left: inner.left, top: inner.top, right: inner.right, bottom: inner.top + pt }, { left: inner.left, top: inner.bottom - pb, right: inner.right, bottom: inner.bottom }], apply: (v) => [[el, { "padding-top": `${v}px`, "padding-bottom": `${v}px` }]] })
    if (oddX) problems?.push({ el, kind: "padding", text: `Padding left ${px(pl)}, right ${px(pr)}`, short: `↔ ${px(pl)} · ${px(pr)}`, ...sides(pl, pr, ["Left", "Right"]), custom: true, spots: [{ left: inner.left, top: inner.top + pt, right: inner.left + pl, bottom: inner.bottom - pb }, { left: inner.right - pr, top: inner.top + pt, right: inner.right, bottom: inner.bottom - pb }], apply: (v) => [[el, { "padding-left": `${v}px`, "padding-right": `${v}px` }]] })
    band({ left: inner.left, top: inner.top, right: inner.right, bottom: inner.top + pt }, pt, true, oddY)
    band({ left: inner.left, top: inner.bottom - pb, right: inner.right, bottom: inner.bottom }, pb, !even, oddY)
    band({ left: inner.left, top: inner.top + pt, right: inner.left + pl, bottom: inner.bottom - pb }, pl, pl !== pt || pl !== pr, oddX)
    band({ left: inner.right - pr, top: inner.top + pt, right: inner.right, bottom: inner.bottom - pb }, pr, pr !== pt || pl !== pr, oddX)
    // children moved by hand: each is one finding (put it back), and the others are measured from where the layout
    // puts it, so its move does not also show as an uneven gap, a line missed and space around that is off
    const boxes = kids.map((k) => {
      const kb = boxOf(k)
      const t = movedBy?.(k)
      if (!t || (!Math.round(t.x) && !Math.round(t.y))) return kb
      issues++
      const home = unmoved(kb, t)
      problems?.push({ el: k, kind: "moved", text: `Moved ${movedWords(t)} off where its layout puts it`, short: `moved ${movedWords(t).replace(/ px/g, "")}`, options: [{ label: "Put it back", value: 0 }], best: 0, custom: false, spots: [home], apply: () => [[k, { translate: null }]] })
      out.push(abs(home, `outline:1.5px dashed ${C.bad};outline-offset:-1px`), abs(kb, `outline:1.5px solid ${C.bad};outline-offset:-1px`))
      return home
    })
    // the gaps between children, across the content box; the one that breaks an even run is red
    const flex = /flex/.test(cs.display) ? (cs.flexDirection.startsWith("row") ? "x" : "y") : null
    const axis = flex ?? axisOf(boxes)
    const gaps = gapsBetween(boxes, axis)
    const uneven = unevenGaps(gaps.map((g) => g.value))
    gaps.forEach((g, i) => {
      const r: Box = axis === "y" ? { left: content.left, top: g.from, right: content.right, bottom: g.to } : { left: g.from, top: content.top, right: g.to, bottom: content.bottom }
      // a gap is a thin line across it with its size; the one that is off, lightly filled
      const put = uneven[i] ? (h: string) => void out.push(h) : draw
      if (uneven[i]) out.push(abs(r, `background:${C.badBand}`))
      const mid = axis === "y" ? (r.left + r.right) / 2 : (r.top + r.bottom) / 2
      put(abs(axis === "y" ? { left: mid - 0.5, top: r.top, right: mid + 0.5, bottom: r.bottom } : { left: r.left, top: mid - 0.5, right: r.right, bottom: mid + 0.5 }, `background:${uneven[i] ? C.bad : C.faint}`))
      put(pill((r.left + r.right) / 2, (r.top + r.bottom) / 2, px(g.value), uneven[i] ? C.bad : C.pill))
      if (uneven[i]) issues++
      const next = uneven[i] ? nextAfter(kids, boxes, axis, g.to) : null
      if (next) {
        const m = Math.round(gaps.find((x, j) => !uneven[j] && x !== g)?.value ?? g.value)
        const prev = kids[kids.indexOf(next) - 1]
        const apply = (v: number): Array<[Element, Record<string, string | null>]> =>
          shiftBy({
            delta: v - g.value,
            axis,
            translate: getComputedStyle(next).translate,
            margin: num(next, axis === "y" ? "margin-top" : "margin-left"),
            collapses: !/flex|grid/.test(cs.display),
            prevMargin: prev ? num(prev, "margin-bottom") : 0,
          }).flatMap((s): Array<[Element, Record<string, string>]> => (s.on === "self" ? [[next, s.styles]] : prev ? [[prev, s.styles]] : []))
        problems?.push({ el: next, kind: "gap", text: `Gap ${px(g.value)}, the others ${px(m)}`, short: `gap ${px(g.value)} · ${px(m)}`, options: [{ label: "Match others", value: m }], best: 0, custom: true, changes: [r], spots: [(() => { const o = gaps.find((x, j) => !uneven[j] && x !== g); return o ? (axis === "y" ? { left: content.left, top: o.from, right: content.right, bottom: o.to } : { left: o.from, top: content.top, right: o.to, bottom: content.bottom }) : null })()], apply })
      }
    })
    // the space around what it holds, nearly even on two sides but not quite (padding aside: a child moved, sized off)
    if (boxes.length) {
      const all: Box = { left: Math.min(...boxes.map((x) => x.left)), top: Math.min(...boxes.map((x) => x.top)), right: Math.max(...boxes.map((x) => x.right)), bottom: Math.max(...boxes.map((x) => x.bottom)) }
      const room = { left: all.left - inner.left, right: inner.right - all.right, top: all.top - inner.top, bottom: inner.bottom - all.bottom }
      if (!oddX && Math.min(room.left, room.right) >= 1 && nearMiss(room.left, room.right)) {
        issues++
        const { left: l, right: rr } = room
        problems?.push({ el, kind: "around", text: `Space left ${px(l)}, right ${px(rr)} of what it holds`, short: `↔ ${px(l)} · ${px(rr)}`, ...sides(l, rr, ["Left", "Right"]), custom: true, spots: [{ left: inner.left, top: all.top, right: all.left, bottom: all.bottom }, { left: all.right, top: all.top, right: inner.right, bottom: all.bottom }], apply: (v) => [[el, { "padding-left": `${Math.max(0, Math.round(pl + v - l))}px`, "padding-right": `${Math.max(0, Math.round(pr + v - rr))}px` }]] })
        const y = (all.top + all.bottom) / 2
        out.push(redLine({ x1: inner.left, y1: y, x2: all.left, y2: y, value: room.left, axis: "x" }), redLine({ x1: all.right, y1: y, x2: inner.right, y2: y, value: room.right, axis: "x" }))
      }
      if (!oddY && Math.min(room.top, room.bottom) >= 1 && nearMiss(room.top, room.bottom)) {
        issues++
        const { top: t, bottom: bo } = room
        problems?.push({ el, kind: "around", text: `Space above ${px(t)}, below ${px(bo)} what it holds`, short: `↕ ${px(t)} · ${px(bo)}`, ...sides(t, bo, ["Top", "Bottom"]), custom: true, spots: [{ left: all.left, top: inner.top, right: all.right, bottom: all.top }, { left: all.left, top: all.bottom, right: all.right, bottom: inner.bottom }], apply: (v) => [[el, { "padding-top": `${Math.max(0, Math.round(pt + v - t))}px`, "padding-bottom": `${Math.max(0, Math.round(pb + v - bo))}px` }]] })
        const x = (all.left + all.right) / 2
        out.push(redLine({ x1: x, y1: inner.top, x2: x, y2: all.top, value: room.top, axis: "y" }), redLine({ x1: x, y1: all.bottom, x2: x, y2: inner.bottom, value: room.bottom, axis: "y" }))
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
        const apply = (v: number): Array<[Element, Record<string, string | null>]> =>
          dragged
            ? [[kid, { translate: axis === "y" ? `${Math.round(t.x + v)}px ${Math.round(t.y)}px` : `${Math.round(t.x)}px ${Math.round(t.y + v)}px` }]]
            : [[kid, { [a]: `${Math.round(num(kid, a) + v)}px`, [b]: `${Math.round(num(kid, b) - v)}px` }]]
        problems?.push({ el: kid, kind: "line", text: `${px(Math.abs(d))} px off the line the others share`, short: `${px(Math.abs(d))} off`, options: [{ label: "Line it up", value: d }], best: 0, custom: false, apply })
      }
      out.push(abs(boxes[i], `outline:1.5px solid ${C.bad};outline-offset:-1px`))
    })
    // corners: siblings rounded alike but one a pixel or two off (cards of 8, 8, 10), and a corner inside this one
    // rounder than this one's (a curve that pulls away from the curve around it)
    const outerR = drawnRadius(parseFloat(cs.borderTopLeftRadius) || 0, width(b), height(b))
    const kidR = kids.map((k, i) => {
      const r = parseFloat(getComputedStyle(k).borderTopLeftRadius) || 0
      return r >= 1 && !isFull(r, width(boxes[i]), height(boxes[i])) ? r : null
    })
    const rounded = kidR.map((r, i) => [r, i] as const).filter((x): x is readonly [number, number] => x[0] !== null)
    if (rounded.length >= 3) {
      const odd = unevenGaps(rounded.map(([r]) => r))
      const usual = rounded.find((_, j) => !odd[j])?.[0]
      rounded.forEach(([r, i], j) => {
        if (!odd[j] || usual === undefined) return
        issues++
        const kid = kids[i]
        problems?.push({ el: kid, kind: "radius", text: `Radius ${px(r)}, the others ${px(usual)}`, short: `r ${px(r)} · ${px(usual)}`, options: [{ label: "Match others", value: Math.round(usual) }, { label: "Use this one", value: Math.round(r) }], best: 0, custom: true, changes: [boxes[i]], spots: [boxes[rounded.find((_, jj) => !odd[jj])![1]], boxes[i]], apply: (v) => [[kid, { "border-radius": `${v}px` }]] })
        out.push(abs(boxes[i], `outline:1.5px solid ${C.bad};outline-offset:-1px`))
      })
    }
    if (outerR >= 1 && !isFull(parseFloat(cs.borderTopLeftRadius) || 0, width(b), height(b)))
      kids.forEach((kid, i) => {
        const r = kidR[i]
        if (r === null) return
        const kb = boxes[i]
        // how far in it sits from the nearest corner it shares with this one
        const inset = Math.min(Math.max(kb.left - inner.left, kb.top - inner.top), Math.max(inner.right - kb.right, kb.top - inner.top), Math.max(kb.left - inner.left, inner.bottom - kb.bottom), Math.max(inner.right - kb.right, inner.bottom - kb.bottom))
        const fit = nestedRadius({ outer: outerR, inner: r, inset })
        if (fit === null) return
        issues++
        problems?.push({ el: kid, kind: "radius", text: `Corner ${px(r)} inside a corner of ${px(outerR)}, ${px(inset)} px in`, short: `r ${px(r)} in ${px(outerR)}`, options: [{ label: "Follow outer", value: fit }, { label: "Same as outer", value: Math.round(outerR) }], best: 0, custom: true, spots: [b, b], changes: [kb], apply: (v) => [[kid, { "border-radius": `${v}px` }]] })
        out.push(abs(kb, `outline:1.5px dashed ${C.bad};outline-offset:-1px`))
      })
    const radius = parseFloat(cs.borderTopLeftRadius) || 0
    // a pill's radius is computed as a huge number: it is "full"
    if (radius >= 1 && drawn) draw(pill(b.left + 22, b.top + 2, `r ${radius >= Math.min(width(b), height(b)) / 2 && radius > 99 ? "full" : px(radius)}`, C.pill, "t"))
    if (interactive && el !== skipSize) draw(pill((b.left + b.right) / 2, b.bottom + 3, sizeOf(b), C.pill, "t"))
  }
  // things on top of each other (one inside the other is not that), by at least a tenth of the smaller one
  const boxes = items.map(boxOf)
  for (const o of overlapping(boxes, 0.1)) {
    const [a, b] = [items[o.i], items[o.j]]
    if (a.contains(b) || b.contains(a) || (clip && !intersects(o.box, clip))) continue
    // a child moved by hand onto another is that move's finding (put it back), not a second one
    if ([a, b].some((x) => { const t = movedBy?.(x); return !!t && (!!Math.round(t.x) || !!Math.round(t.y)) })) continue
    issues++
    // the later one moves, along the shorter way out
    const later = a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? b : a
    const down = height(o.box) <= width(o.box)
    const by = Math.ceil(down ? height(o.box) : width(o.box))
    const side = down ? "margin-top" : "margin-left"
    problems?.push({ el: later, kind: "overlap", text: `On top of another by ${px(by)} px`, short: "overlap", options: [{ label: "Move it clear", value: by }], best: 0, custom: false, apply: (v) => [[later, { [side]: `${Math.round(num(later, side) + v)}px` }]] })
    out.push(abs(boxes[o.i], `outline:1.5px dashed ${C.bad};outline-offset:-1px`), abs(boxes[o.j], `outline:1.5px dashed ${C.bad};outline-offset:-1px`), abs(o.box, `background:${C.badBand}`), pill((o.box.left + o.box.right) / 2, (o.box.top + o.box.bottom) / 2, "overlap", C.bad))
  }
  return { html: out.join(""), issues }
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/**
 * A finding of Wonky Watch on the canvas: a small red tag at the element's top right, just above it (out of the way
 * of what it is about; inside, when there is no room above). Its title says what is off; pressed, its fixes open
 * under it. `at` is where the tags were laid out so none covers another (placeChips).
 */
const CHIP_H = 16
const chipWidth = (p: Problem) => p.short.length * 5.8 + 12
function chipWanted(p: Problem, b: Box, s: number): Box {
  const w = chipWidth(p) * s
  const h = CHIP_H * s
  const top = b.top - h - 2 >= 0 ? b.top - h - 2 : b.top + 2
  const right = Math.max(w + 2, Math.min(b.right, innerWidth - 2))
  return { left: right - w, top, right, bottom: top + h }
}
function fixChip(i: number, p: Problem, at: Box, open: boolean, s: number) {
  return `<div data-fix-chip="${i}" title="${esc(p.text)}: press for the ways to fix it" style="position:absolute;left:${at.left}px;top:${at.top}px;width:${width(at)}px;height:${height(at)}px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:${open ? "#9f1239" : C.bad};color:#fff;font:600 ${10 * s}px/1 ui-sans-serif,system-ui,sans-serif;border-radius:${4 * s}px;white-space:nowrap;font-variant-numeric:tabular-nums;cursor:pointer;pointer-events:auto;box-shadow:0 1px 3px rgba(0,0,0,.25)${open ? `;outline:${2 * s}px solid #fff` : ""}">${esc(p.short)}</div>`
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
  /**
   * What is selected: in Edit, what the Editor changes; with Wonky Watch, what it looks at (its spacing drawn, its
   * findings listed). One selection for both, chosen the same way (pickTarget): a click picks at the selection's
   * level, a click inside it goes a level deeper, Escape goes up, ⌘-click picks what is under the pointer.
   */
  let selected: Element | null = null
  /** Selected with it (Shift-click): the Editor's changes go to all of them, so several texts take one colour at once. */
  let also: Element[] = []
  let lens: Box | null = null
  let alt = false
  let drag: Drag | null = null
  let editing: { el: HTMLElement; before: string } | null = null
  let frame = 0
  /** Wonky Watch: the selection's spacing drawn, and what is off in the component, in red, with its fixes. */
  let spacing = true
  /** Every finding in the component, by a name each frame of the component gives it alike. */
  let problems = new Map<string, Problem>()
  /** The findings in the selection, as tags on the canvas, by the number their tag carries. */
  let chips: Array<[string, Problem]> = []
  /** The selection's blueprint, drawn again only when the page or the selection changes (not as the pointer moves). */
  let scopeHtml = ""
  let scopeDirty = true
  let problemsTimer = 0
  let spotsFrom = new Map<string, Array<Box | null>>()
  let changesFrom = new Map<string, Box[]>()
  let lastProblems = ""
  const inScope = (el: Element) => !selected?.isConnected || selected.contains(el)
  /** What Wonky Watch measures: the component (a screen has no component roots: the page it draws). */
  const componentRoots = () => {
    const roots = host.roots()
    return seen(roots.length ? roots : [document.getElementById("root") ?? document.body])
  }
  const reportProblems = () => {
    scopeDirty = true
    clearTimeout(problemsTimer)
    problemsTimer = window.setTimeout(() => {
      const list: Problem[] = []
      // the whole component, always: a child moved off its siblings' line is found whether the child or what holds
      // it is selected; what is in the selection is listed first and tagged on the canvas
      if (tool !== "off" && spacing && host.canEdit) blueprint(componentRoots(), { problems: list, movedBy: host.movedBy })
      // named by what it is, so each frame showing the edit layer (one per width) knows a finding by the same name
      problems = new Map(list.map((p) => [`${p.kind}|${host.selectorOf(p.el)}|${p.text}`, p]))
      // each option's spot, kept from its element's corner, so it follows the element as the page scrolls
      spotsFrom = new Map(
        [...problems].map(([id, p]) => {
          const a = boxOf(p.el)
          return [id, (p.spots ?? []).map((s) => (s ? { left: s.left - a.left, top: s.top - a.top, right: s.right - a.left, bottom: s.bottom - a.top } : null))]
        }),
      )
      changesFrom = new Map(
        [...problems].map(([id, p]) => {
          const a = boxOf(p.el)
          const all = p.changes ?? (p.spots ?? []).filter((x): x is Box => !!x)
          return [id, all.map((s) => ({ left: s.left - a.left, top: s.top - a.top, right: s.right - a.left, bottom: s.bottom - a.top }))]
        }),
      )
      const views = [...problems].map(([id, p]): ProblemView => ({ id, selector: host.selectorOf(p.el), name: (host.findingNameOf ?? host.nameOf)?.(p.el) ?? p.el.tagName.toLowerCase(), kind: p.kind, text: p.text, short: p.short, options: p.options, best: p.best, custom: p.custom, inScope: inScope(p.el) }))
      chips = [...problems].filter(([, p]) => inScope(p.el))
      // the finding asked about is gone (fixed some other way, or the check went off): nothing left to ask
      if (asking && !chips.some(([id]) => id === asking!.id)) closeAsk()
      scopeDirty = true
      redraw()
      const key = JSON.stringify([views, selected?.isConnected ? host.selectorOf(selected) : null])
      if (key !== lastProblems) (lastProblems = key), host.onProblems?.(views, selected?.isConnected ? selected : null)
    }, 150)
  }
  /** Fixes, merged per element so each element gets one edit. */
  const applyFixes = (fixes: Array<[Element, Record<string, string | null>]>) => {
    const by = new Map<Element, Record<string, string | null>>()
    for (const [el, styles] of fixes) by.set(el, { ...by.get(el), ...styles })
    for (const [el, styles] of by) host.onEdit(el, styles)
    // once the edits are back and drawn (refresh), what they changed glows green for a moment
    toFlash = [...by]
    clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => (toFlash = []), 4000)
  }
  /** A fix just made: what it changed, to light up when its edits arrive. */
  let toFlash: Array<[Element, Record<string, string | null>]> = []
  let flashTimer = 0
  const flashLayer = document.createElement("div")
  flashLayer.setAttribute("aria-hidden", "true")
  flashLayer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden"
  /**
   * Fixed: the padding bands, the gap, the corner or the element a fix changed light up green with their new number,
   * then fade (a pixel or two is hard to see change). Drawn apart from the overlay, which is redrawn as the pointer
   * moves, so the animation runs once, start to end.
   */
  const flash = () => {
    const list = toFlash.filter(([el]) => el.isConnected)
    toFlash = []
    if (!list.length) return
    const G = "#16a34a"
    const band = (r: Box, v?: string) => abs(r, `background:rgba(22,163,74,.28);outline:1.5px solid ${G};outline-offset:-1px`) + (v ? pill((r.left + r.right) / 2, (r.top + r.bottom) / 2, v, G) : "")
    const html: string[] = []
    for (const [el, styles] of list) {
      const b = boxOf(el)
      const cs = getComputedStyle(el)
      const n = (prop: string) => parseFloat(cs.getPropertyValue(prop)) || 0
      const [bt, br, bb, bl] = ["border-top-width", "border-right-width", "border-bottom-width", "border-left-width"].map(n)
      const inner: Box = { left: b.left + bl, top: b.top + bt, right: b.right - br, bottom: b.bottom - bb }
      const prev = el.previousElementSibling ? boxOf(el.previousElementSibling) : null
      const next = el.nextElementSibling ? boxOf(el.nextElementSibling) : null
      let outlined = false
      // the element it was done to, glowing softly, so the eye finds the change however small it is
      if (!Object.keys(styles).some((p) => /radius|translate/.test(p))) html.push(abs(b, `outline:1.5px dashed ${G};outline-offset:2px;box-shadow:0 0 0 6px rgba(22,163,74,.14);border-radius:${cs.borderRadius}`))
      for (const prop of Object.keys(styles)) {
        const v = px(n(prop))
        if (prop === "padding-top") html.push(band({ left: inner.left, top: inner.top, right: inner.right, bottom: inner.top + n(prop) }, v))
        else if (prop === "padding-bottom") html.push(band({ left: inner.left, top: inner.bottom - n(prop), right: inner.right, bottom: inner.bottom }, v))
        else if (prop === "padding-left") html.push(band({ left: inner.left, top: inner.top, right: inner.left + n(prop), bottom: inner.bottom }, v))
        else if (prop === "padding-right") html.push(band({ left: inner.right - n(prop), top: inner.top, right: inner.right, bottom: inner.bottom }, v))
        // a margin: the space it makes, to the one before or after (as the gap is seen)
        else if (prop === "margin-top" && prev && prev.bottom <= b.top) html.push(band({ left: Math.max(b.left, prev.left), top: prev.bottom, right: Math.min(b.right, prev.right), bottom: b.top }, px(b.top - prev.bottom)))
        else if (prop === "margin-left" && prev && prev.right <= b.left) html.push(band({ left: prev.right, top: Math.max(b.top, prev.top), right: b.left, bottom: Math.min(b.bottom, prev.bottom) }, px(b.left - prev.right)))
        else if (prop === "margin-bottom" && next && b.bottom <= next.top) html.push(band({ left: b.left, top: b.bottom, right: b.right, bottom: next.top }, px(next.top - b.bottom)))
        else if (prop === "margin-right" && next && b.right <= next.left) html.push(band({ left: b.right, top: b.top, right: next.left, bottom: b.bottom }, px(next.left - b.right)))
        else if (!outlined) {
          // a corner, a move, a margin with nothing beside it: the element itself, at its new radius
          outlined = true
          html.push(abs(b, `outline:2px solid ${G};outline-offset:1px;border-radius:${cs.borderRadius};box-shadow:0 0 0 5px rgba(22,163,74,.2)`))
          if (prop.includes("radius")) html.push(pill(b.left + 22, b.top + 2, `r ${px(n("border-top-left-radius"))}`, G, "t"))
        }
      }
    }
    flashLayer.innerHTML = `<style>@keyframes wonky-fixed{0%{opacity:0;transform:scale(1.04)}12%{opacity:1;transform:none}70%{opacity:1}100%{opacity:0}}@media (prefers-reduced-motion:reduce){#wonky-fixed{animation-duration:2.4s!important}}</style><div id="wonky-fixed" style="position:absolute;inset:0;--s:${scale};animation:wonky-fixed 1.8s ease-out forwards">${html.join("")}</div>`
    if (!flashLayer.isConnected) document.documentElement.append(flashLayer)
    clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => flashLayer.remove(), 1900)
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
   * A finding's tag pressed: its fixes, right under it (never somewhere else on the screen). Each way to fix it is a
   * button ("Left 12", "Right 14"), and where any number will do, a field for one number both sides take. Enter
   * applies the number, Escape or a click elsewhere closes it. It lives beside the layer, which is redrawn often.
   */
  const askBox = document.createElement("form")
  askBox.id = "canvas-fix-ask"
  let asking: { id: string; problem: Problem } | null = null
  const closeAsk = () => {
    if (!asking) return
    asking = null
    askBox.remove()
    redraw()
  }
  const openAsk = (id: string, problem: Problem, at: DOMRect) => {
    asking = { id, problem }
    const first = problem.options[problem.best]?.value
    const btn = "height:22px;border:0;border-radius:4px;padding:0 8px;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer;white-space:nowrap"
    askBox.style.cssText = `position:fixed;left:${at.left}px;top:${at.bottom + 4}px;z-index:2147483647;transform:scale(${scale});transform-origin:top left;display:flex;flex-direction:column;gap:6px;background:#fff;color:#111;border:1px solid ${C.bad};border-radius:8px;padding:8px;font:500 11px/1.3 ui-sans-serif,system-ui,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.18);max-width:280px;pointer-events:auto`
    askBox.innerHTML =
      `<div style="display:flex;align-items:start;gap:8px"><span style="flex:1;font-weight:600;color:${C.bad}">${esc(problem.text)}</span>` +
      `<button type="button" data-ask-close aria-label="Close" style="height:18px;width:18px;border:0;border-radius:4px;background:transparent;color:#777;font:14px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer;padding:0">×</button></div>` +
      `<div style="display:flex;flex-wrap:wrap;gap:4px">${problem.options.map((o, j) => `<button type="button" data-ask-option="${j}" style="${btn};background:#fff;color:#111;box-shadow:inset 0 0 0 1px #d4d4d8">${esc(o.label)}</button>`).join("")}</div>` +
      (problem.custom
        ? `<div style="display:flex;align-items:center;gap:4px"><span style="color:#555">${problem.kind === "gap" ? "Use other gap" : problem.kind === "radius" ? "Use other radius" : "Use other"}</span>` +
          `<input name="v" type="number" min="0" step="1" value="${first ?? ""}" aria-label="${esc(problem.text)}: a number for both" style="width:52px;height:22px;box-sizing:border-box;border:1px solid #ccc;border-radius:4px;padding:0 4px;font:inherit;color:inherit;background:#fff">` +
          `<span style="color:#555">px</span><button type="submit" style="${btn};background:#fff;color:#111;box-shadow:inset 0 0 0 1px #d4d4d8">Apply</button></div>`
        : "")
    document.documentElement.append(askBox)
    // kept inside the frame: a narrow phone would cut it off, so it lines up with the tag's right edge instead
    const r = askBox.getBoundingClientRect()
    if (r.right > innerWidth - 4) askBox.style.left = `${Math.max(4, Math.min(at.right, innerWidth - 4) - r.width)}px`
    if (r.bottom > innerHeight - 4) askBox.style.top = `${Math.max(4, at.top - 4 - r.height)}px`
    const input = askBox.querySelector("input")
    if (input) (input.focus(), input.select())
    else askBox.querySelector<HTMLElement>("[data-ask-option]")?.focus()
    redraw()
  }
  askBox.addEventListener("submit", (e) => {
    e.preventDefault()
    const v = Number((askBox.querySelector("input") as HTMLInputElement | null)?.value)
    if (asking && Number.isFinite(v) && v >= 0) applyFixes(asking.problem.apply(Math.round(v)))
    closeAsk()
  })
  askBox.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target : null
    const opt = t?.closest<HTMLElement>("[data-ask-option]")
    if (opt && asking) {
      const o = asking.problem.options[Number(opt.dataset.askOption)]
      if (o) applyFixes(asking.problem.apply(o.value))
      return closeAsk()
    }
    if (t?.closest("[data-ask-close]")) closeAsk()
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
  /** What a click on `hit` selects (see `selected`); never a part of a drawing: the drawing (an icon) as a whole. */
  const targetOf = (hit: Element | null, deep = false): Element | null => {
    if (!hit || hit === document.body) return hit
    let el = hit
    for (let svg = el.closest("svg"); svg; svg = svg.parentElement?.closest("svg") ?? null) el = svg
    const top = host.roots()[0]?.parentElement ?? document.body
    return pickTarget<Element>({ hit: el, selected: selected?.isConnected ? selected : null, top, parent: (n) => (n === document.body ? null : n.parentElement), box: boxOf, deep })
  }
  /** What a click would select, under the pointer now: outlined, so you know before you click. */
  let hoverTarget: Element | null = null

  function draw() {
    frame = 0
    if (tool === "off") return void layer.remove()
    if (!layer.isConnected) document.documentElement.append(layer)
    layer.style.setProperty("--s", String(scale))
    const html: string[] = []
    const sel = selected?.isConnected ? selected : null
    const busy = !!drag || !!editing
    if (lens) {
      // an area measured: the blueprint of everything under it
      const clip = `clip-path:inset(${lens.top}px calc(100% - ${lens.right}px) calc(100% - ${lens.bottom}px) ${lens.left}px)`
      const bp = blueprint(host.roots(), { clip: lens, movedBy: host.movedBy })
      html.push(`<div style="position:absolute;inset:0;${clip}"><div style="position:absolute;inset:0;background:${C.tint}"></div>${bp.html}</div>`)
      html.push(abs(lens, `outline:1.5px solid ${C.line};outline-offset:-1px`))
      html.push(abs({ left: lens.right - 5, top: lens.bottom - 5, right: lens.right + 5, bottom: lens.bottom + 5 }, `background:#fff;border:1.5px solid ${C.line};border-radius:2px;transform:scale(var(--s))`))
      html.push(pill((lens.left + lens.right) / 2, lens.bottom + 6, sizeOf(lens) + issueNote(bp.issues), bp.issues ? C.bad : C.pill, "t"))
    } else if (spacing && !busy) {
      // Wonky Watch: the selection's spacing, two levels in (select a part to see further in); what is off, at any depth
      if (scopeDirty) {
        const scope = sel ? [sel] : componentRoots()
        scopeHtml = blueprint(scope, { depth: 2, skipSize: sel ?? undefined, movedBy: host.movedBy }).html
        scopeDirty = false
      }
      html.push(scopeHtml)
    }
    // what a click would select: outlined, with its name
    if (hoverTarget?.isConnected && hoverTarget !== sel && !busy && !lens) {
      const b = boxOf(hoverTarget)
      html.push(abs(b, `outline:1.5px solid ${C.line};outline-offset:-1px`))
      const name = hoverTarget instanceof SVGElement ? "icon" : (host.nameOf?.(hoverTarget) ?? hoverTarget.tagName.toLowerCase())
      html.push(pill((b.left + b.right) / 2, b.bottom + 6, `${esc(name)} · ${sizeOf(b)}`, C.pill, "t"))
    }
    if (sel) {
      const b = boxOf(sel)
      const color = tool === "edit" ? C.sel : C.line
      html.push(abs(b, `outline:2px solid ${color};outline-offset:-1px`))
      if (tool === "edit" && !editing)
        for (const c of ["nw", "ne", "sw", "se"] as const) {
          const x = c.endsWith("w") ? b.left : b.right
          const y = c.startsWith("n") ? b.top : b.bottom
          html.push(`<div data-handle="${c}" style="position:absolute;left:${x - 4}px;top:${y - 4}px;width:8px;height:8px;background:#fff;border:1.5px solid ${C.sel};border-radius:1px;box-sizing:border-box;pointer-events:auto;cursor:${c === "nw" || c === "se" ? "nwse" : "nesw"}-resize;transform:scale(var(--s))"></div>`)
        }
      const more = also.filter((a) => a.isConnected)
      for (const a of more) html.push(abs(boxOf(a), `outline:1.5px solid ${C.sel};outline-offset:-1px`))
      html.push(pill((b.left + b.right) / 2, b.bottom + 7, more.length ? `${more.length + 1} selected` : sizeOf(b), color, "t"))
      // Alt: the distances from the selection to what the pointer is on, or to the box holding it
      if (alt && hovered && hovered !== sel && !drag) html.push(abs(boxOf(hovered), `outline:1px dashed ${C.dist};outline-offset:-1px`), distanceLines(b, boxOf(hovered)))
      else if (alt && sel.parentElement && !drag) html.push(distanceLines(b, boxOf(sel.parentElement)))
    } else if (alt && hovered?.parentElement && !drag) html.push(distanceLines(boxOf(hovered), boxOf(hovered.parentElement)))
    // Wonky Watch's findings in the selection: a tag each, laid out so none covers another; pressed, its fixes open
    if (spacing && host.canEdit && !busy) {
      const shown = chips.filter(([, p]) => p.el.isConnected)
      const placed = placeChips(shown.map(([, p]) => chipWanted(p, boxOf(p.el), scale)), 2 * scale)
      shown.forEach(([id, p], i) => html.push(fixChip(chips.findIndex(([x]) => x === id), p, placed[i], asking?.id === id, scale)))
    }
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
      if (el !== hovered) {
        hovered = el
        hoverTarget = targetOf(el, e.metaKey || e.ctrlKey)
      }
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
    // a finding's tag pressed: its fixes open under it (pressed again: they close)
    const chip = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-fix-chip]") : null
    if (chip) {
      block(e)
      const [id, found] = chips[Number(chip.dataset.fixChip)] ?? []
      if (!id || !found || !host.canEdit) return
      if (asking?.id === id) return void closeAsk()
      closeAsk()
      return void openAsk(id, found, chip.getBoundingClientRect())
    }
    closeAsk()
    if (editing && editing.el.contains(e.target as Node)) return
    if (editing) endText()
    block(e)
    // the press is the tool's, not the app's (no focus moves to what was pressed), but the keys are now the frame's:
    // arrows nudge, Escape goes up, Delete deletes, rather than acting on whatever had focus outside it
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur()
    window.focus()
    const target = (e.target as Element) ?? null
    const handle = target instanceof Element ? target.closest<HTMLElement>("[data-handle]") : null
    const el = at(e.clientX, e.clientY)
    const corner = lens && Math.abs(e.clientX - lens.right) < 10 * scale && Math.abs(e.clientY - lens.bottom) < 10 * scale
    const inside = lens && e.clientX >= lens.left && e.clientX <= lens.right && e.clientY >= lens.top && e.clientY <= lens.bottom
    if (tool === "edit" && handle && selected) {
      const h = selected as HTMLElement
      drag = { kind: "edit-size", x: e.clientX, y: e.clientY, el: selected, corner: handle.dataset.handle as "nw", start: { w: h.offsetWidth ?? width(boxOf(selected)), h: h.offsetHeight ?? height(boxOf(selected)) } }
    } else if (tool === "edit" && el && selected && (el === selected || selected.contains(el)) && host.canEdit)
      // the selection pressed: a drag moves it; a click (no drag) selects the part of it clicked, a level in
      drag = { kind: "edit-move", x: e.clientX, y: e.clientY, moved: false, el: selected, start: parseTranslate(getComputedStyle(selected).translate), target: el }
    else if (lens && corner) drag = { kind: "lens-size", x: e.clientX, y: e.clientY, lens }
    else if (lens && inside && tool === "measure") drag = { kind: "lens-move", x: e.clientX, y: e.clientY, lens }
    // anywhere else: a click selects, a drag measures an area
    else drag = { kind: "lens-new", x: e.clientX, y: e.clientY, moved: false, target: el ?? target }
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
    const deep = e.metaKey || e.ctrlKey
    if (d.kind === "lens-new" && !d.moved) {
      // a click closes the lens, and selects (Shift: adds to the selection, in Edit)
      lens = null
      select(targetOf(at(e.clientX, e.clientY) ?? d.target, deep), e.shiftKey)
    } else if (d.kind === "edit-move") {
      dropLine.remove()
      const flow = d.moved && host.onReorder ? flowOf(d.el) : null
      if (flow) {
        live.textContent = ""
        host.onReorder!(d.el, dropIn(d.el, e.clientX, e.clientY, flow).index)
      } else if (d.moved) host.onEdit(d.el, { translate: `${Math.round(d.start.x + e.clientX - d.x)}px ${Math.round(d.start.y + e.clientY - d.y)}px` })
      else select(targetOf(d.target, deep), e.shiftKey)
    } else if (d.kind === "edit-size" && d.last) host.onEdit(d.el, { width: `${d.last.w}px`, height: `${d.last.h}px`, "box-sizing": "border-box" })
    else if (d.kind === "click") select(targetOf(d.target, deep))
    hoverTarget = targetOf(hovered)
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
    if (e.key === "Meta" || e.key === "Control") (hoverTarget = targetOf(hovered, e.type === "keydown")), redraw()
    if (e.type !== "keydown") return
    if (editing) {
      if (e.key === "Escape") (e.preventDefault(), endText(false))
      else if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), endText())
      return
    }
    if (e.key === "Escape") {
      if (asking) return closeAsk()
      if (lens) return void ((lens = null), redraw())
      // Wonky Watch: up a level, as far as the component (the Editor does the same in Edit, with its layers)
      if (tool === "measure" && selected?.isConnected && !host.roots().includes(selected)) {
        const up = selected.parentElement
        if (up && up !== document.body && up.id !== "root") {
          e.preventDefault()
          select(up)
        }
      }
    }
  }

  for (const t of ["click", "mousedown", "mouseup", "touchstart", "touchend", "submit", "contextmenu"] as const) document.addEventListener(t, (e) => void (editing && editing.el.contains(e.target as Node) ? 0 : block(e)), true)
  document.addEventListener("pointermove", onMove, true)
  document.addEventListener("pointerdown", onDown, true)
  document.addEventListener("pointerup", onUp, true)
  document.addEventListener("dblclick", onDbl, true)
  document.addEventListener("keydown", onKey, true)
  document.addEventListener("keyup", onKey, true)
  document.addEventListener("pointerleave", () => ((hovered = hoverTarget = null), redraw()))
  addEventListener("scroll", () => ((scopeDirty = true), redraw()), true)
  addEventListener("resize", () => ((scopeDirty = true), redraw()))
  // the app drawing again (data arriving, a state changing): measured again
  // (at most every 400 ms: an app that animates would otherwise put the measuring off for as long as it moves)
  let changed = 0
  new MutationObserver(() => {
    if (tool === "off" || !spacing || changed) return
    changed = window.setTimeout(() => ((changed = 0), reportProblems()), 400)
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"], characterData: true })

  /** add (Shift-click, in Edit): select it with what is selected, or take it out again; a plain click selects it alone. */
  function select(el: Element | null, add = false) {
    if (tool === "off" || !el) return
    // adding a part of what is selected (the whole card, selected when Edit opens) starts the selection with that part
    if (tool === "edit" && add && selected && selected !== el && !selected.contains(el) && !el.contains(selected)) {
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
      // labels keep their size on screen whatever the canvas zoom (never larger than the app's own text when zoomed in)
      scale = Math.min(3, Math.max(0.5, 1 / (zoom || 1)))
      if (next === "edit" && !host.canEdit) next = "measure"
      if (next !== tool) {
        if (editing) endText()
        hovered = hoverTarget = null
        lens = null
        drag = null
        // the selection stays from Wonky Watch to Edit and back; it goes with the tool
        if (next === "off") (selected = null), (also = [])
        if (next !== "edit") also = []
        live.textContent = ""
      }
      tool = next
      reportProblems()
      cursor.textContent = tool !== "off" ? "*{cursor:default !important}" : ""
      if (tool === "off") layer.remove(), closeAsk()
      redraw()
    },
    /** Select by the canvas (from the Editor panel or Wonky Watch's list): the same element, or its parent. */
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
      // a fix's edits, now drawn: light up what changed (after a frame, so it is measured as it is now)
      if (toFlash.length) requestAnimationFrame(() => requestAnimationFrame(flash))
    },
    /** Wonky Watch on or off: the selection's spacing drawn, and its findings with their fixes. */
    setSpacing(on: boolean) {
      if (on === spacing) return
      spacing = on
      if (!on) closeAsk()
      reportProblems()
      redraw()
    },
    /** Fix one finding, with one of its numbers (or a number typed), or (null) all in the selection with their best. */
    fix(id: string | null, value?: number) {
      if (!host.canEdit) return
      if (id === null) return applyFixes(chips.flatMap(([, p]) => p.apply(p.options[p.best].value)))
      const p = problems.get(id)
      if (p) applyFixes(p.apply(value ?? p.options[p.best].value))
    },
    /**
     * Where a finding's option points, in this frame's viewport now: the number it takes (the left padding, the other
     * gaps, a corner), or the element itself (an option with no spot of its own, or "Use other").
     */
    spot(id: string, option: number): Box | null {
      const p = problems.get(id)
      if (!p?.el.isConnected) return null
      const a = boxOf(p.el)
      const s = spotsFrom.get(id)?.[option]
      return s ? { left: a.left + s.left, top: a.top + s.top, right: a.left + s.right, bottom: a.top + s.bottom } : a
    },
    /** What a number of your own would change, in this frame's viewport now: both sides, the gap, the corners. */
    changes(id: string): Box[] {
      const p = problems.get(id)
      if (!p?.el.isConnected) return []
      const a = boxOf(p.el)
      const all = changesFrom.get(id) ?? []
      return all.length ? all.map((s) => ({ left: a.left + s.left, top: a.top + s.top, right: a.left + s.right, bottom: a.top + s.bottom })) : [a]
    },
    /** True while a pointer is resizing or moving something, or text is being typed. */
    get busy() {
      return !!drag || !!editing
    },
  }
}
