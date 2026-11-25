import { describe, expect, it } from "vitest"
import { project } from "../../__fixtures__/project"
import { screenGraph } from "../map/map"
import { layout } from "../map/map-layout"
import type { LogicFinding } from "../flows/flow-logic"
import { flowColour, flowEnds, flowRoute, forks, joins, playedArrows, signals, strands } from "./journey-graphics"

const graph = screenGraph(project)
const node = (title: string) => graph.nodes.find((n) => n.title === title)!.id
const order = project.flows.map((f) => f.id)
const laid = layout(graph, { w: 100, h: 200, gapX: 300 })

describe("journey strands", () => {
  it("gives each flow its own colour, cycling through the theme's eight", () => {
    expect(flowColour(0)).toBe("var(--journey-1)")
    expect(flowColour(9)).toBe("var(--journey-2)")
  })
  it("draws an arrow several flows take as parallel strands, in the project's flow order", () => {
    const flat = { from: { x: 0, y: 0 }, c1: { x: 50, y: 0 }, c2: { x: 50, y: 0 }, to: { x: 100, y: 0 }, edge: { flows: ["share", "browse"] } }
    const s = strands(flat, order, 10)
    expect(s.map((x) => x.flow)).toEqual(["browse", "share"])
    // a horizontal arrow: the first flow's strand above it, the next below, 10 apart, and level
    expect(s[0].from.y).toBe(-5)
    expect(s[1].from.y).toBe(5)
    expect(s[0].to.y).toBe(s[0].from.y)
    expect(s[0].from.x).toBe(0)
  })
  it("keeps one strand on the arrow itself", () => {
    const one = strands({ from: { x: 0, y: 0 }, c1: { x: 0, y: 50 }, c2: { x: 100, y: 50 }, to: { x: 100, y: 0 }, edge: { flows: ["browse"] } }, order, 10)
    expect(one[0].d).toBe("M0,0 C0,50 100,50 100,0")
  })
  it("joins a flow's arrows into one route, step after step", () => {
    const browse = project.flows.find((f) => f.id === "browse")!
    const route = flowRoute(browse, laid.edges, order, 8, (a, b) => laid.edges.find((l) => l.edge.from === a && l.edge.to === b && l.edge.flows.includes("browse")), (k) => graph.byScreen[k])
    expect(route).toMatch(/^M[^M]*$/)
    expect(route!.split("C")).toHaveLength(3)
  })
})

describe("what Play proved", () => {
  it("marks the arrows Play pressed through, and the one it stopped at", () => {
    const browse = project.flows.find((f) => f.id === "browse")!
    const into = (i: number) => `into-${i}`
    expect(playedArrows(browse, [{ index: 0, ok: true }, { index: 1, ok: true }, { index: 2, ok: false }], into)).toEqual({ "into-1": "played", "into-2": "stopped" })
    // an arrow the layout does not have is left out
    expect(playedArrows(browse, [{ index: 1, ok: true }], () => undefined)).toEqual({})
  })
})

describe("forks and joins", () => {
  it("finds the screens where the map splits and where journeys join", () => {
    // Share leads on to Sent, to Details (an exit) and off the canvas (Print)
    expect(forks(graph).find((f) => f.node === node("Share"))?.to.length).toBe(3)
    // Share is reached from Home and from Details
    expect(joins(graph).find((f) => f.node === node("Share"))?.to.sort()).toEqual([node("Details"), node("Home")].sort())
  })
})

describe("signals", () => {
  const ends = (() => {
    const e = flowEnds(project.flows, (k) => graph.byScreen[k])
    return { starts: new Set(e.starts.keys()), goals: new Set(e.goals.keys()) }
  })()
  const finding = (check: LogicFinding["check"], level: LogicFinding["level"], at: string): LogicFinding => ({ id: `${check}:${at}`, check, level, node: at, title: `${check} here`, detail: "", source: "screen" })

  it("a start has no light for the way back; a screen not loaded yet is grey on both sides, even with arrows on", () => {
    const s = signals(graph, node("Home"), [], false, ends)
    expect(s.back).toBeNull()
    expect(s.on?.tone).toBe("unchecked")
    expect(s.ways).toBe(2) // Home leads to Details and to Share
    expect(signals(graph, node("Details"), [], false, ends).back?.tone).toBe("unchecked")
  })
  it("turns red for no way back on an overlay, amber for a page, and red for a dead end", () => {
    expect(signals(graph, node("Share"), [finding("no-way-back", "issue", node("Share"))], true, ends).back).toMatchObject({ tone: "issue", label: "no-way-back here" })
    expect(signals(graph, node("Details"), [finding("no-way-back", "warn", node("Details"))], true, ends).back?.tone).toBe("warn")
    expect(signals(graph, node("Sent"), [finding("dead-end", "issue", node("Sent"))], true, ends).on?.tone).toBe("issue")
  })
  it("leaves the way on to the Goal marker where a journey ends, and says where the map splits", () => {
    const sent = signals(graph, node("Sent"), [], true, ends)
    expect(sent.on).toBeNull()
    expect(sent.back?.tone).toBe("ok")
    expect(signals(graph, node("Share"), [], true, ends)).toMatchObject({ ways: 3, on: { tone: "ok", label: "fine, splits 3 ways" } })
  })
  it("turns the way in red when the canvas could not press its way to the screen", () => {
    expect(signals(graph, node("Details"), [], true, ends, { wanted: "tab:Open details" }).back).toMatchObject({ tone: "issue", label: "could not get here: no “Open details” to press on the way" })
  })
  it("draws nothing for a place off the canvas", () => {
    const end = graph.nodes.find((n) => n.terminal)!
    expect(signals(graph, end.id, [], true, ends)).toEqual({ back: null, on: null, ways: 0 })
  })
})
