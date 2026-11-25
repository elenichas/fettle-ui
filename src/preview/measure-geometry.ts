/**
 * Geometry for the Measure tool and the Editor: distances between two boxes, the gaps between a container's children,
 * and which way they flow. Pure (boxes in, numbers out), so it is tested without a browser.
 */

export type Box = { left: number; top: number; right: number; bottom: number }

/** A distance to draw: a line from (x1, y1) to (x2, y2), and its length in px. */
export type Segment = { x1: number; y1: number; x2: number; y2: number; value: number; axis: "x" | "y" }

export const width = (b: Box) => b.right - b.left
export const height = (b: Box) => b.bottom - b.top
const round = (n: number) => Math.round(n * 10) / 10
/** "32", "12.5": sizes as a person reads them. */
export const px = (n: number) => String(round(n))

export const intersects = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const contains = (outer: Box, inner: Box) => outer.left <= inner.left && outer.top <= inner.top && outer.right >= inner.right && outer.bottom >= inner.bottom
const same = (a: Box, b: Box) => a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom

/** The box spanned by two corners, in any order (a drag from bottom right to top left is the same area). */
export const fromPoints = (x1: number, y1: number, x2: number, y2: number): Box => ({ left: Math.min(x1, x2), top: Math.min(y1, y2), right: Math.max(x1, x2), bottom: Math.max(y1, y2) })

/**
 * The distances between two boxes, the way design tools show them:
 * - one inside the other: from each side of the inner box to the same side of the outer one
 * - apart: the gap between them across, and the gap down, each drawn where the two overlap (else from the first's middle)
 * Sides that touch (0) are left out. Overlapping boxes that neither hold the other have no single distance: none.
 */
export function distances(a: Box, b: Box): Segment[] {
  if (same(a, b)) return []
  if (contains(b, a) || contains(a, b)) {
    const [inner, outer] = contains(b, a) ? [a, b] : [b, a]
    const cx = (inner.left + inner.right) / 2
    const cy = (inner.top + inner.bottom) / 2
    const out: Segment[] = [
      { x1: cx, y1: outer.top, x2: cx, y2: inner.top, value: inner.top - outer.top, axis: "y" },
      { x1: cx, y1: inner.bottom, x2: cx, y2: outer.bottom, value: outer.bottom - inner.bottom, axis: "y" },
      { x1: outer.left, y1: cy, x2: inner.left, y2: cy, value: inner.left - outer.left, axis: "x" },
      { x1: inner.right, y1: cy, x2: outer.right, y2: cy, value: outer.right - inner.right, axis: "x" },
    ]
    return out.filter((s) => s.value >= 0.5).map((s) => ({ ...s, value: round(s.value) }))
  }
  const out: Segment[] = []
  // across: one is to the left of the other
  const [l, r] = a.right <= b.left ? [a, b] : b.right <= a.left ? [b, a] : [null, null]
  if (l && r) {
    const top = Math.max(a.top, b.top)
    const bottom = Math.min(a.bottom, b.bottom)
    const y = top < bottom ? (top + bottom) / 2 : (a.top + a.bottom) / 2
    if (r.left - l.right >= 0.5) out.push({ x1: l.right, y1: y, x2: r.left, y2: y, value: round(r.left - l.right), axis: "x" })
  }
  // down: one is above the other
  const [t, d] = a.bottom <= b.top ? [a, b] : b.bottom <= a.top ? [b, a] : [null, null]
  if (t && d) {
    const left = Math.max(a.left, b.left)
    const right = Math.min(a.right, b.right)
    const x = left < right ? (left + right) / 2 : (a.left + a.right) / 2
    if (d.top - t.bottom >= 0.5) out.push({ x1: x, y1: t.bottom, x2: x, y2: d.top, value: round(d.top - t.bottom), axis: "y" })
  }
  return out
}

/**
 * Which way a container's children run, from where they are: across when each next one starts right of the one
 * before (a row), else down. A single child runs down.
 */
export function axisOf(children: Box[]): "x" | "y" {
  if (children.length < 2) return "y"
  let across = 0
  let down = 0
  for (let i = 1; i < children.length; i++) {
    const p = children[i - 1]
    const c = children[i]
    if (c.left >= p.right - 1 && c.top < p.bottom) across++
    else if (c.top >= p.bottom - 1) down++
  }
  return across > down ? "x" : "y"
}

/**
 * The space between consecutive children along their axis: each gap's two sides and its size.
 * Children are taken in the order they are on screen; ones that overlap (stacked, absolutely placed) have no gap.
 */
export function gapsBetween(children: Box[], axis: "x" | "y"): Array<{ from: number; to: number; value: number }> {
  const sorted = [...children].sort((a, b) => (axis === "x" ? a.left - b.left : a.top - b.top))
  const out: Array<{ from: number; to: number; value: number }> = []
  for (let i = 1; i < sorted.length; i++) {
    const from = axis === "x" ? sorted[i - 1].right : sorted[i - 1].bottom
    const to = axis === "x" ? sorted[i].left : sorted[i].top
    if (to - from >= 0.5) out.push({ from, to, value: round(to - from) })
  }
  return out
}

/** A CSS `translate` value ("none", "4px", "4px 8px") as x and y in px. */
export function parseTranslate(v: string | undefined): { x: number; y: number } {
  if (!v || v === "none") return { x: 0, y: 0 }
  const [x, y] = v.trim().split(/\s+/).map((s) => parseFloat(s) || 0)
  return { x: x ?? 0, y: y ?? 0 }
}

/**
 * The style changes that move an element by `delta` px along one axis (right or down when positive), for a fix of
 * Wonky Watch. What put it there is what changes: a drag's translate on that axis takes the difference; else, when its
 * top margin collapses with the bottom margin of the one before (a block parent, as Tailwind's space-y draws it, where
 * only the larger of the two counts), the one before gives up its margin and this one's top margin is the whole gap;
 * else its own margin on that side grows or shrinks.
 */
export function shiftBy(o: {
  delta: number
  axis: "x" | "y"
  translate: string | undefined
  /** Its margin on the side towards the one before (margin-top for y, margin-left for x). */
  margin: number
  /** Vertical margins collapse between it and the one before: its parent is not a flex or grid layout. */
  collapses: boolean
  /** The bottom margin of the one before (when they collapse). */
  prevMargin: number
}): Array<{ on: "self" | "prev"; styles: Record<string, string> }> {
  const t = parseTranslate(o.translate)
  if ((o.axis === "y" ? t.y : t.x) !== 0) {
    const x = Math.round(t.x + (o.axis === "x" ? o.delta : 0))
    const y = Math.round(t.y + (o.axis === "y" ? o.delta : 0))
    return [{ on: "self", styles: { translate: `${x}px ${y}px` } }]
  }
  if (o.axis === "y" && o.collapses && o.prevMargin > 0) {
    return [
      { on: "prev", styles: { "margin-bottom": "0px" } },
      { on: "self", styles: { "margin-top": `${Math.round(Math.max(o.prevMargin, o.margin) + o.delta)}px` } },
    ]
  }
  return [{ on: "self", styles: { [o.axis === "y" ? "margin-top" : "margin-left"]: `${Math.round(o.margin + o.delta)}px` } }]
}

/**
 * A resize from one corner: the new width and height for a pointer moved by (dx, dy). The corner says which sides
 * move ("se": right and bottom grow with the pointer, "nw": they grow against it). With `keep`, the aspect ratio holds.
 */
export function resize(start: { w: number; h: number }, corner: "nw" | "ne" | "sw" | "se", dx: number, dy: number, keep = false): { w: number; h: number } {
  const sx = corner === "ne" || corner === "se" ? 1 : -1
  const sy = corner === "sw" || corner === "se" ? 1 : -1
  let w = Math.max(1, start.w + dx * sx)
  let h = Math.max(1, start.h + dy * sy)
  if (keep && start.w > 0 && start.h > 0) {
    const k = Math.max(w / start.w, h / start.h)
    w = start.w * k
    h = start.h * k
  }
  return { w: Math.round(w), h: Math.round(h) }
}

/* ── what looks like a mistake: drawn in red ── */

/**
 * Two lengths that are meant to be the same but are not: 1 or 2 px apart once rounded (12 and 13). Further apart,
 * the difference is taken as meant (16 and 24); equal, there is nothing to say. Sub-pixel noise (98.8 vs 99) is not a miss.
 */
export function nearMiss(a: number, b: number): boolean {
  const d = Math.abs(Math.round(a) - Math.round(b))
  return d >= 1 && d <= 2
}

/** The most common value, rounded (the first of the most common, on a tie); null for none. */
function mode(values: number[]): number | null {
  const counts = new Map<number, number>()
  for (const v of values.map(Math.round)) counts.set(v, (counts.get(v) ?? 0) + 1)
  let best: number | null = null
  let n = 0
  for (const [v, c] of counts) if (c > n) (best = v), (n = c)
  return n >= 2 ? best : null
}

/** Which gaps in a run stand out: 1–2 px off the gap most of them have (8, 8, 9: the 9). Needs two alike to know the rule. */
export function unevenGaps(values: number[]): boolean[] {
  const m = mode(values)
  return values.map((v) => m !== null && nearMiss(v, m))
}

/**
 * Children that sit just off the line the others share. In a column (axis y) the line is their left edges, centres or
 * right edges, whichever most of them share; in a row (axis x), their tops, middles or bottoms. A child 1–2 px off
 * that line is off. Children that wrap onto several lines are judged line by line. Two children that share no line
 * and are 1–2 px apart on one are both off: which one moved cannot be told.
 */
export function offLine(children: Box[], axis: "x" | "y"): boolean[] {
  const out = children.map(() => false)
  // the lines they wrap onto: in a row, the ones whose heights overlap are on one line
  const cross = (b: Box) => (axis === "x" ? [b.top, b.bottom] : [b.left, b.right])
  const order = children.map((_, i) => i).sort((i, j) => cross(children[i])[0] - cross(children[j])[0])
  const groups: number[][] = []
  for (const i of order) {
    const [lo, hi] = cross(children[i])
    const g = groups.find((g) => g.some((j) => cross(children[j])[0] < hi - 1 && lo < cross(children[j])[1] - 1))
    if (g) g.push(i)
    else groups.push([i])
  }
  const lines: Array<(b: Box) => number> =
    axis === "y" ? [(b) => b.left, (b) => (b.left + b.right) / 2, (b) => b.right] : [(b) => b.top, (b) => (b.top + b.bottom) / 2, (b) => b.bottom]
  for (const g of groups) {
    const boxes = g.map((i) => children[i])
    if (boxes.length === 2) {
      const shared = lines.some((at) => Math.round(at(boxes[0])) === Math.round(at(boxes[1])))
      if (!shared && lines.some((at) => nearMiss(at(boxes[0]), at(boxes[1])))) for (const i of g) out[i] = true
      continue
    }
    if (boxes.length < 3) continue
    let best: { at: (b: Box) => number; m: number; n: number } | null = null
    for (const at of lines) {
      const m = mode(boxes.map(at))
      if (m === null) continue
      const n = boxes.filter((b) => Math.round(at(b)) === m).length
      if (!best || n > best.n) best = { at, m, n }
    }
    if (!best) continue
    const { at, m } = best
    g.forEach((i) => (out[i] = nearMiss(at(children[i]), m)))
  }
  return out
}

/**
 * Boxes that overlap each other by more than a pixel each way, and the area they share. With `minShare`, only overlaps
 * covering at least that share of the smaller box (lines of text whose boxes touch through their line height are not
 * on top of each other).
 */
export function overlapping(boxes: Box[], minShare = 0): Array<{ i: number; j: number; box: Box }> {
  const out: Array<{ i: number; j: number; box: Box }> = []
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      const box: Box = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) }
      if (width(box) <= 1 || height(box) <= 1) continue
      const smaller = Math.min(width(a) * height(a), width(b) * height(b))
      if (smaller > 0 && (width(box) * height(box)) / smaller < minShare) continue
      out.push({ i, j, box })
    }
  return out
}

/* ── Wonky Watch: what a click selects, and where its chips go ── */

/** Where an element would be without its translate: where its layout puts it. */
export const unmoved = (b: Box, t: { x: number; y: number }): Box => ({ left: b.left - t.x, top: b.top - t.y, right: b.right - t.x, bottom: b.bottom - t.y })

/** A move to say in words: "3 px down", "4 px left and 2 px up". */
export function movedWords(t: { x: number; y: number }): string {
  const parts: string[] = []
  if (Math.round(t.x)) parts.push(`${px(Math.abs(t.x))} px ${t.x > 0 ? "right" : "left"}`)
  if (Math.round(t.y)) parts.push(`${px(Math.abs(t.y))} px ${t.y > 0 ? "down" : "up"}`)
  return parts.join(" and ")
}

/**
 * The two ways to even out two sides that should match, named by the side whose number they take ("Use left",
 * "Use right": the line from the button shows which number that is), and which of them Straighten all takes: the one on the 4 px grid, else the first.
 */
export function sides(a: number, b: number, names: [string, string]): { options: Array<{ label: string; value: number }>; best: number } {
  const [x, y] = [Math.round(a), Math.round(b)]
  return { options: [{ label: `Use ${names[0].toLowerCase()}`, value: x }, { label: `Use ${names[1].toLowerCase()}`, value: y }], best: y % 4 === 0 && x % 4 !== 0 ? 1 : 0 }
}

/**
 * What a click selects, as in a design tool, given the element under the pointer (`hit`) and what is selected:
 * - inside the selection: one level deeper, towards the pointer (a click again goes deeper still);
 * - elsewhere: the element at the selection's level, i.e. the child of what holds both that leads to the pointer;
 * - with nothing selected: the child of `top` that leads to it.
 * Wrappers exactly the size of what they hold are passed through (a click that changes nothing you can see is no use),
 * and `deep` (⌘-click) takes the element under the pointer itself.
 */
export function pickTarget<N>(o: { hit: N; selected: N | null; top: N | null; parent: (n: N) => N | null; box: (n: N) => Box; deep?: boolean }): N {
  const { hit, parent, box } = o
  if (o.deep) return hit
  const chain: N[] = []
  for (let n: N | null = hit; n; n = parent(n)) chain.unshift(n)
  const sameBox = (a: N, b: N) => {
    const [p, q] = [box(a), box(b)]
    return Math.abs(p.left - q.left) < 0.5 && Math.abs(p.top - q.top) < 0.5 && Math.abs(p.right - q.right) < 0.5 && Math.abs(p.bottom - q.bottom) < 0.5
  }
  /** The element after `from` on the way to the hit, past wrappers the same size as it. */
  const below = (from: N | null) => {
    let i = from === null ? 0 : chain.indexOf(from) + 1
    if (i <= 0 && from !== null) return hit
    if (i >= chain.length) return hit
    while (i < chain.length - 1 && from !== null && sameBox(chain[i], from)) i++
    while (i < chain.length - 1 && sameBox(chain[i], chain[i + 1])) i++
    return chain[i]
  }
  const sel = o.selected
  if (sel !== null && sel === hit) return hit
  if (sel !== null && chain.includes(sel)) return below(sel)
  // what holds both the selection and the hit (else the top): the hit's ancestor just below it
  let common: N | null = o.top !== null && chain.includes(o.top) ? o.top : null
  if (sel !== null) {
    const holds = new Set<N>()
    for (let n: N | null = sel; n; n = parent(n)) holds.add(n)
    const shared = [...chain].reverse().find((n) => holds.has(n))
    if (shared !== undefined && (common === null || chain.indexOf(shared) > chain.indexOf(common))) common = shared
  }
  return common === null ? chain[0] : below(common)
}

/**
 * Chips placed one after another, each moved down until it covers none placed before it (so two findings on one
 * element, or on neighbours, never hide each other).
 */
export function placeChips(wanted: Box[], gapPx = 2): Box[] {
  const out: Box[] = []
  for (const w of wanted) {
    let b = { ...w }
    for (let tries = 0; tries < 40 && out.some((o) => intersects(o, b)); tries++) {
      const hit = out.filter((o) => intersects(o, b))
      const dy = Math.max(...hit.map((o) => o.bottom)) + gapPx - b.top
      b = { ...b, top: b.top + dy, bottom: b.bottom + dy }
    }
    out.push(b)
  }
  return out
}

/* ── corners ── */

/** A corner radius as drawn: never more than half the shorter side (a pill's 9999px is half its height). */
export const drawnRadius = (r: number, w: number, h: number) => Math.min(r, Math.min(w, h) / 2)
/** Fully round (a pill, a circle): its radius follows its size, so it is not compared with fixed ones. */
export const isFull = (r: number, w: number, h: number) => r >= Math.min(w, h) / 2 - 0.5

/**
 * A corner that sits inside another (a card inside a panel, a button inside a field) looks right when its radius is
 * the outer radius less the space between them; rounder than that, the two curves pull apart. The radius it should
 * have, or null when it is fine (or too far in for the outer corner to matter).
 */
export function nestedRadius(o: { outer: number; inner: number; inset: number }): number | null {
  const { outer, inner, inset } = o
  if (outer < 1 || inner < 1 || inset < 0 || inset >= outer) return null
  const fit = Math.max(0, Math.round(outer - inset))
  return Math.round(inner) > Math.max(fit, Math.round(outer)) ? fit : null
}
