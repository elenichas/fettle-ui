/**
 * The flow lens on Journeys: one flow picked out of the map. Its screens are numbered by step, its arrows light up,
 * and the rest fades. "Lay out in a row" straightens the same flow into a row, one screen per step, the way User
 * flows used to show it. Pure functions over the screen graph (map.ts) and its layout (map-layout.ts).
 */
import { screenKey, type Flow } from "../flows/flows"
import type { MapEdge, ScreenGraph } from "../map/map"
import type { Box, Layout } from "../map/map-layout"

export type Lens = {
  flow: string
  /** Map node → the steps of the flow that are that screen (from 1). A flow can come back to a screen: then two. */
  steps: Record<string, number[]>
  /** Map nodes the flow passes through, its exits' destinations included. */
  nodes: Set<string>
  /** Map edges the flow follows (its steps and its exits). */
  edges: Set<string>
}

export function flowLens(graph: ScreenGraph, flow: Flow): Lens {
  const steps: Record<string, number[]> = {}
  flow.screens.forEach((s, i) => {
    const n = graph.byScreen[screenKey(flow.id, s.id)]
    if (n) (steps[n] ??= []).push(i + 1)
  })
  const edges = new Set(graph.edges.filter((e) => e.flows.includes(flow.id)).map((e) => e.id))
  const nodes = new Set([...Object.keys(steps), ...graph.edges.filter((e) => edges.has(e.id)).flatMap((e) => [e.from, e.to])])
  return { flow: flow.id, steps, nodes, edges }
}

/** The step numbers a screen shows under the lens: "2", or "2 · 5" when the flow comes back to it. */
export const stepLabel = (lens: Lens | null, node: string) => (lens?.steps[node]?.length ? lens.steps[node].join(" · ") : undefined)

/**
 * The flow in a row: each step its own screen, left to right, joined by the press that leads to it. Boxes are keyed
 * by flow screen ("<flow>/<screen>"); each arrow is the map's edge for that step (one the map does not draw, a
 * press that stays on the same screen, gets an arrow of its own).
 */
export function rowLayout(graph: ScreenGraph, flow: Flow, o: { w: number; h: number; gapX?: number; moved?: Record<string, { x: number; y: number }> }): Layout {
  const gapX = o.gapX ?? 400
  const boxes: Record<string, Box> = {}
  flow.screens.forEach((s, i) => {
    const k = screenKey(flow.id, s.id)
    const m = o.moved?.[k]
    boxes[k] = { x: i * (o.w + gapX) + (m?.x ?? 0), y: m?.y ?? 0, w: o.w, h: o.h }
  })
  const edges: Layout["edges"] = []
  flow.screens.forEach((s, i) => {
    if (!i) return
    const fromKey = screenKey(flow.id, flow.screens[i - 1].id)
    const toKey = screenKey(flow.id, s.id)
    const from = graph.byScreen[fromKey]
    const to = graph.byScreen[toKey]
    const action = s.action ?? ""
    const edge: MapEdge = graph.edges.find((e) => e.from === from && e.to === to && e.flows.includes(flow.id) && e.action === action) ??
      graph.edges.find((e) => e.from === from && e.to === to && e.flows.includes(flow.id)) ?? { id: `row:${toKey}`, from, to, action, vias: s.via ? [s.via] : [], state: "unchecked", flows: [flow.id] }
    const a = boxes[fromKey]
    const b = boxes[toKey]
    const p = { x: a.x + a.w, y: a.y + a.h * 0.4 }
    const q = { x: b.x, y: b.y + b.h * 0.4 }
    const dx = Math.max(60, (q.x - p.x) / 2)
    edges.push({ edge: { ...edge, id: `${edge.id}@${toKey}` }, back: false, from: p, to: q, c1: { x: p.x + dx, y: p.y }, c2: { x: q.x - dx, y: q.y }, d: `M${p.x},${p.y} C${p.x + dx},${p.y} ${q.x - dx},${q.y} ${q.x},${q.y}`, label: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } })
  })
  const width = Math.max(0, ...Object.values(boxes).map((b) => b.x + b.w))
  const height = Math.max(0, ...Object.values(boxes).map((b) => b.y + b.h))
  return { boxes, edges, width, height: height + 280 }
}

/** The edge id a row arrow stands for (rowLayout gives each step's arrow its own id). */
export const rowEdgeOf = (id: string) => id.replace(/@[^@]*$/, "")
