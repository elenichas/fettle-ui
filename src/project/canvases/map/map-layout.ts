/**
 * Where the Map draws each screen: a hand-written layered layout (flows are short and mostly linear, so a layout
 * library is not needed yet). Columns are the step a screen is at, counted along the longest path from where flows
 * start; a screen keeps to the row of the one before it where it can, so a flow reads left to right as on User
 * flows. Steps that go back (to an earlier column) are drawn as loops under the screens.
 */
import type { MapEdge, ScreenGraph } from "./map"

export type Box = { x: number; y: number; w: number; h: number }
export type Point = { x: number; y: number }
/** `c1`, `c2`: the curve's control points (the path is M from C c1 c2 to), for drawing it again offset, per flow. */
export type LaidEdge = { edge: MapEdge; d: string; from: Point; to: Point; c1: Point; c2: Point; label: Point; back: boolean }
export type Layout = { boxes: Record<string, Box>; edges: LaidEdge[]; width: number; height: number }
/** `moved`: screens moved by hand, as offsets from where the layout puts them; their arrows follow. */
export type LayoutOptions = { w: number; h: number; gapX?: number; gapY?: number; moved?: Record<string, Point> }

export function layout(graph: ScreenGraph, o: LayoutOptions): Layout {
  const gapX = o.gapX ?? 320
  const gapY = o.gapY ?? 280
  const endH = Math.round(o.h * 0.3)
  const ids = graph.nodes.map((n) => n.id)
  const out = new Map<string, MapEdge[]>(ids.map((id) => [id, []]))
  const into = new Map<string, MapEdge[]>(ids.map((id) => [id, []]))
  for (const e of graph.edges) (out.get(e.from)?.push(e), into.get(e.to)?.push(e))

  // 1. back edges: found by a depth-first walk from where flows start, in flow order
  const back = new Set<string>()
  const state = new Map<string, 1 | 2>()
  const order: string[] = []
  const walk = (id: string) => {
    state.set(id, 1)
    for (const e of out.get(id) ?? []) {
      const s = state.get(e.to)
      if (s === 1) back.add(e.id)
      else if (!s) walk(e.to)
    }
    state.set(id, 2)
    order.push(id)
  }
  for (const id of graph.starts) if (!state.has(id)) walk(id)
  for (const id of ids) if (!into.get(id)!.length && !state.has(id)) walk(id)
  for (const id of ids) if (!state.has(id)) walk(id) // screens only reached through a cycle
  // 2. columns: longest path over the forward edges (reverse post-order is a topological order)
  const col = new Map<string, number>(ids.map((id) => [id, 0]))
  for (const id of [...order].reverse()) for (const e of out.get(id)!) if (!back.has(e.id)) col.set(e.to, Math.max(col.get(e.to)!, col.get(id)! + 1))

  // 3. rows: a screen stays in the row of the screen that leads to it (so a flow reads along one row), or takes the
  //    next free row below; screens no step leads to start from the top. Left to right, in flow order.
  const taken = new Set<string>()
  const row = new Map<string, number>()
  const seenAt = new Map(ids.map((id, i) => [id, i]))
  for (const id of [...ids].sort((a, b) => col.get(a)! - col.get(b)! || seenAt.get(a)! - seenAt.get(b)!)) {
    const before = into.get(id)!.filter((e) => !back.has(e.id) && row.has(e.from))
    let r = before.length ? row.get(before[0].from)! : 0
    while (taken.has(`${col.get(id)}:${r}`)) r++
    taken.add(`${col.get(id)}:${r}`)
    row.set(id, r)
  }

  const boxes: Record<string, Box> = {}
  for (const n of graph.nodes) {
    const h = n.terminal ? endH : o.h
    const m = o.moved?.[n.id]
    boxes[n.id] = { x: col.get(n.id)! * (o.w + gapX) + (m?.x ?? 0), y: row.get(n.id)! * (o.h + gapY) + (n.terminal ? (o.h - h) / 2 : 0) + (m?.y ?? 0), w: o.w, h }
  }

  // 4. edges: forward ones leave the right side and enter the left, spread along the side so they do not overlap
  const isBack = (e: MapEdge) => back.has(e.id) || col.get(e.to)! <= col.get(e.from)!
  const port = (list: MapEdge[], e: MapEdge, other: (x: MapEdge) => string) => {
    const sorted = list.filter((x) => !isBack(x)).sort((a, b) => boxes[other(a)].y - boxes[other(b)].y)
    const i = sorted.indexOf(e)
    return (i + 1) / (sorted.length + 1)
  }
  const bottom = Math.max(0, ...Object.values(boxes).map((b) => b.y + b.h))
  const edges: LaidEdge[] = graph.edges.map((e, i) => {
    const a = boxes[e.from]
    const b = boxes[e.to]
    if (!isBack(e)) {
      const from = { x: a.x + a.w, y: a.y + a.h * (0.3 + 0.4 * port(out.get(e.from)!, e, (x) => x.to)) }
      const to = { x: b.x, y: b.y + b.h * (0.3 + 0.4 * port(into.get(e.to)!, e, (x) => x.from)) }
      const dx = Math.max(80, (to.x - from.x) / 2)
      const c1 = { x: from.x + dx, y: from.y }
      const c2 = { x: to.x - dx, y: to.y }
      return { edge: e, back: false, from, to, c1, c2, d: `M${from.x},${from.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${to.x},${to.y}`, label: bez(from, c1, c2, to) }
    }
    // a loop under both screens, below the lowest of them (each loop a little lower, so they stay apart)
    const from = { x: a.x + a.w * 0.6, y: a.y + a.h }
    const to = { x: b.x + b.w * 0.4, y: b.y + b.h }
    const dip = Math.min(bottom + 60, Math.max(from.y, to.y) + gapY * 0.45 + (i % 4) * 24)
    const c1 = { x: from.x, y: dip }
    const c2 = { x: to.x, y: dip }
    return { edge: e, back: true, from, to, c1, c2, d: `M${from.x},${from.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${to.x},${to.y}`, label: bez(from, c1, c2, to) }
  })

  const width = Math.max(0, ...Object.values(boxes).map((b) => b.x + b.w))
  return { boxes, edges, width, height: bottom + gapY }
}

/** The midpoint of a cubic Bézier curve. */
function bez(p0: Point, p1: Point, p2: Point, p3: Point): Point {
  return { x: (p0.x + 3 * p1.x + 3 * p2.x + p3.x) / 8, y: (p0.y + 3 * p1.y + 3 * p2.y + p3.y) / 8 }
}

/** Fit boxes (all, or some) into a viewport: the view (pan and zoom) that shows them. */
export function fitBoxes(boxes: Box[], vw: number, vh: number, o: { left?: number; top?: number; maxZ?: number; minZ?: number } = {}) {
  if (!boxes.length) return null
  const x0 = Math.min(...boxes.map((b) => b.x))
  const y0 = Math.min(...boxes.map((b) => b.y)) - 120 // the label above a screen
  const x1 = Math.max(...boxes.map((b) => b.x + b.w))
  const y1 = Math.max(...boxes.map((b) => b.y + b.h))
  const left = o.left ?? 0
  const top = o.top ?? 0
  const pad = 60
  const z = Math.max(o.minZ ?? 0.06, Math.min((vw - pad * 2) / (x1 - x0), (vh - top - pad) / (y1 - y0), o.maxZ ?? 1))
  return { z, x: left + (vw - (x1 - x0) * z) / 2 - x0 * z, y: top + Math.max(0, (vh - top - (y1 - y0) * z) / 2) - y0 * z }
}
