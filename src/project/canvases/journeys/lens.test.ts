import { describe, expect, it } from "vitest"
import { project } from "../../__fixtures__/project"
import { screenGraph } from "../map/map"
import { flowLens, rowEdgeOf, rowLayout, stepLabel } from "./lens"

const graph = screenGraph(project)
const node = (title: string) => graph.nodes.find((n) => n.title === title)!.id
const browse = project.flows.find((f) => f.id === "browse")!
const share = project.flows.find((f) => f.id === "share")!

describe("flow lens", () => {
  it("numbers a flow's steps on the map nodes it passes through", () => {
    const lens = flowLens(graph, browse)
    expect(lens.steps[node("Home")]).toEqual([1])
    expect(lens.steps[node("Details")]).toEqual([2])
    expect(lens.steps[node("Share")]).toEqual([3])
    expect(stepLabel(lens, node("Sent"))).toBeUndefined()
    expect(stepLabel(null, node("Home"))).toBeUndefined()
  })
  it("lights up the flow's own arrows and its exits, and nothing else", () => {
    const lens = flowLens(graph, share)
    const mine = graph.edges.filter((e) => lens.edges.has(e.id))
    expect(mine.every((e) => e.flows.includes("share"))).toBe(true)
    expect(mine.some((e) => e.from === node("Home") && e.to === node("Details"))).toBe(false)
    // an exit's destination is on the path too
    expect(lens.nodes.has(node("Details"))).toBe(true)
    expect(lens.nodes.has(node("Sent"))).toBe(true)
  })
  it("lays a flow out in a row, one box per step, joined by each step's own arrow", () => {
    const row = rowLayout(graph, browse, { w: 100, h: 200, gapX: 50 })
    expect(Object.keys(row.boxes)).toEqual(["browse/home", "browse/details", "browse/share"])
    expect(row.boxes["browse/details"]).toEqual({ x: 150, y: 0, w: 100, h: 200 })
    expect(row.edges).toHaveLength(2)
    expect(row.edges[0].edge.action).toBe("Tap “Open details”")
    expect(graph.edges.some((e) => e.id === rowEdgeOf(row.edges[0].edge.id))).toBe(true)
    // moved by hand: the box follows
    expect(rowLayout(graph, browse, { w: 100, h: 200, gapX: 50, moved: { "browse/home": { x: 5, y: 7 } } }).boxes["browse/home"]).toMatchObject({ x: 5, y: 7 })
  })
})
