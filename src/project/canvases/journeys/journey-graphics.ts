/**
 * What the Journeys canvas draws besides the screens, worked out from the map (pure, tested):
 *   - each flow its own colour, and an arrow several flows share drawn as parallel strands, one per flow, the way a
 *     metro map draws lines that share a track (so you can follow one journey through the screens it shares);
 *   - the route a flow takes through the layout, for the dot that travels along the followed flow;
 *   - where the map splits (a screen with several ways on) and where journeys join (several ways in);
 *   - each screen's two signals, a light at either top corner: is there a way back (left) and a way on (right).
 *     Red is an issue, amber a warning, green fine (once checked on the live screen), grey not checked yet.
 */
import { screenKey, type Flow } from "../flows/flows"
import type { LogicFinding } from "../flows/flow-logic"
import type { ScreenGraph } from "../map/map"
import type { LaidEdge, Point } from "../map/map-layout"

/** How many journey colours the theme has (--journey-1 … --journey-8 in src/index.css); more flows reuse them. */
const JOURNEY_COLOURS = 8
export const flowColour = (index: number) => `var(--journey-${(((index % JOURNEY_COLOURS) + JOURNEY_COLOURS) % JOURNEY_COLOURS) + 1})`

const unit = (x: number, y: number): Point => {
  const l = Math.hypot(x, y) || 1
  return { x: x / l, y: y / l }
}
/** The normal (to the left of the way it goes) of a direction. */
const normal = (from: Point, to: Point, fallback: Point): Point => {
  const d = Math.hypot(to.x - from.x, to.y - from.y) > 0.5 ? unit(to.x - from.x, to.y - from.y) : fallback
  return { x: -d.y, y: d.x }
}
const add = (p: Point, n: Point, k: number): Point => ({ x: p.x + n.x * k, y: p.y + n.y * k })
const r = (n: number) => Math.round(n * 10) / 10

export type Strand = { flow: string; d: string; from: Point; to: Point; c1: Point; c2: Point }

/**
 * An arrow as one strand per flow that takes it, side by side `gap` apart. Each end moves along the curve's normal
 * there, so the strands stay parallel where they leave and enter a screen. `order` (every flow, in the project's
 * order) keeps a flow on the same side of every arrow it shares.
 */
export function strands(l: Pick<LaidEdge, "from" | "to" | "c1" | "c2"> & { edge: { flows: string[] } }, order: string[], gap: number): Strand[] {
  const flows = [...l.edge.flows].sort((a, b) => order.indexOf(a) - order.indexOf(b))
  const chord = unit(l.to.x - l.from.x, l.to.y - l.from.y)
  const n0 = normal(l.from, l.c1, chord)
  const n1 = normal(l.c2, l.to, chord)
  return flows.map((flow, i) => {
    const k = (i - (flows.length - 1) / 2) * gap
    const from = add(l.from, n0, k)
    const c1 = add(l.c1, n0, k)
    const c2 = add(l.c2, n1, k)
    const to = add(l.to, n1, k)
    return { flow, from, to, c1, c2, d: `M${r(from.x)},${r(from.y)} C${r(c1.x)},${r(c1.y)} ${r(c2.x)},${r(c2.y)} ${r(to.x)},${r(to.y)}` }
  })
}

/**
 * The route a flow takes on the canvas, as one path: each of its arrows (its own strand), joined through the screens
 * between them. `keyOf` turns a step's flow screen into the key its box has (a map node, or the flow screen in a row);
 * `edgeOf` finds the laid arrow of a step.
 */
export function flowRoute(flow: Flow, laid: LaidEdge[], order: string[], gap: number, edgeOf: (from: string, to: string, i: number) => LaidEdge | undefined, keyOf: (k: string) => string): string | null {
  const parts: string[] = []
  flow.screens.forEach((s, i) => {
    if (!i) return
    const a = keyOf(screenKey(flow.id, flow.screens[i - 1].id))
    const b = keyOf(screenKey(flow.id, s.id))
    const l = edgeOf(a, b, i)
    if (!l || !laid.includes(l)) return
    const st = strands(l, order, gap).find((x) => x.flow === flow.id)
    if (!st) return
    parts.push(parts.length ? st.d.replace(/^M/, "L") : st.d)
  })
  return parts.length ? parts.join(" ") : null
}

/**
 * What Play proved about a journey's arrows, the way usability tools mark a path walked (Maze draws the expected path
 * green and where people dropped off red): each step Play pressed through is "played", the step it stopped at
 * "stopped". `results` are Play's, by step index (step 0 is the first screen, reached without a press). `edgeOf`
 * finds the laid arrow into step i, by its id.
 */
export function playedArrows(flow: Flow, results: Array<{ index: number; ok: boolean }>, edgeOf: (i: number) => string | undefined): Record<string, "played" | "stopped"> {
  const out: Record<string, "played" | "stopped"> = {}
  for (const r of results) {
    if (r.index < 1 || r.index >= flow.screens.length) continue
    const id = edgeOf(r.index)
    if (id) out[id] = r.ok ? "played" : "stopped"
  }
  return out
}

export type Fork = { node: string; to: string[] }
/** Screens with more than one way on (to different screens): where the user chooses, and journeys split. */
export function forks(graph: ScreenGraph): Fork[] {
  return graph.nodes.flatMap((n) => {
    const to = [...new Set(graph.edges.filter((e) => e.from === n.id).map((e) => e.to))]
    return to.length > 1 ? [{ node: n.id, to }] : []
  })
}
/** Screens more than one screen leads to: where journeys join. */
export function joins(graph: ScreenGraph): Fork[] {
  return graph.nodes.flatMap((n) => {
    const from = [...new Set(graph.edges.filter((e) => e.to === n.id).map((e) => e.from))]
    return from.length > 1 ? [{ node: n.id, to: from }] : []
  })
}

export type SignalTone = "issue" | "warn" | "ok" | "unchecked"
export type Signal = { tone: SignalTone; label: string; finding?: LogicFinding }
/** `ways`: how many screens the way on leads to (more than one: the journey splits here). */
export type Signals = { back: Signal | null; on: Signal | null; ways: number }

const BACK = new Set(["no-way-back"])
const ON = new Set(["dead-end", "no-submit"])

/**
 * A screen's two signals. `findings`: its open logic findings; `checked`: whether its live screen has reported what
 * it offers. Green only once checked: the map alone says where arrows go, not that the screen lets the user press
 * them. A screen where a flow starts needs no way back (no left light); one where a flow ends, and nothing leads on,
 * needs no way on (its Goal marker says so).
 */
export function signals(graph: ScreenGraph, node: string, findings: LogicFinding[] | undefined, checked: boolean, ends: { starts: Set<string>; goals: Set<string> }, unreached?: { wanted?: string }): Signals {
  const n = graph.nodes.find((x) => x.id === node)
  if (!n || n.terminal) return { back: null, on: null, ways: 0 }
  const worst = (set: Set<string>) => (findings ?? []).filter((f) => set.has(f.check)).sort((a, b) => (a.level === "issue" ? -1 : 1) - (b.level === "issue" ? -1 : 1))[0]
  const waysIn = graph.edges.filter((e) => e.to === node).length
  const ways = new Set(graph.edges.filter((e) => e.from === node).map((e) => e.to)).size

  const b = worst(BACK)
  // the canvas pressed its way here and a press was not there: the way in is broken (the app changed, or the flow)
  const back: Signal | null = unreached
    ? { tone: "issue", label: `could not get here: no “${(unreached.wanted ?? "").replace(/^tab:/, "")}” to press on the way` }
    : b
      ? { tone: b.level === "issue" ? "issue" : "warn", label: b.title, finding: b }
      : ends.starts.has(node) && !waysIn
        ? null
        : checked
          ? { tone: "ok", label: "fine" }
          : { tone: "unchecked", label: "not checked yet (checked once the screen loads)" }

  const o = worst(ON)
  const on: Signal | null = o
    ? { tone: o.level === "issue" ? "issue" : "warn", label: o.title, finding: o }
    : !ways && ends.goals.has(node)
      ? null
      : !checked
        ? { tone: "unchecked", label: "not checked yet (checked once the screen loads)" }
        : { tone: "ok", label: ways > 1 ? `fine, splits ${ways} ways` : "fine" }
  return { back, on, ways }
}

/** Where each flow starts and ends, as keys of the boxes drawn (map nodes, or flow screens in a row). */
export function flowEnds(flows: Flow[], keyOf: (k: string) => string | undefined) {
  const starts = new Map<string, string[]>()
  const goals = new Map<string, string[]>()
  for (const f of flows) {
    const first = f.screens[0]
    const last = f.screens[f.screens.length - 1]
    const a = first && keyOf(screenKey(f.id, first.id))
    const z = last && keyOf(screenKey(f.id, last.id))
    if (a) starts.set(a, [...(starts.get(a) ?? []), f.id])
    if (z) goals.set(z, [...(goals.get(z) ?? []), f.id])
  }
  return { starts, goals }
}
