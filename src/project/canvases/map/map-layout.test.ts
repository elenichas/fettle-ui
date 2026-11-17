import { describe, expect, it } from "vitest"
import { project } from "../../__fixtures__/project"
import { screenGraph } from "./map"
import { fitBoxes, layout, type Box, type Point } from "./map-layout"
import type { Project } from "@/projects"

const graph = screenGraph(project)
const size = { w: 390, h: 844 }

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const onBorder = (p: Point, b: Box) => {
  const inX = p.x >= b.x - 0.5 && p.x <= b.x + b.w + 0.5
  const inY = p.y >= b.y - 0.5 && p.y <= b.y + b.h + 0.5
  const edgeX = Math.abs(p.x - b.x) < 0.5 || Math.abs(p.x - (b.x + b.w)) < 0.5
  const edgeY = Math.abs(p.y - b.y) < 0.5 || Math.abs(p.y - (b.y + b.h)) < 0.5
  return inX && inY && (edgeX || edgeY)
}
function check(g: ReturnType<typeof screenGraph>) {
  const l = layout(g, size)
  const boxes = Object.entries(l.boxes)
  expect(boxes).toHaveLength(g.nodes.length)
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i][1], boxes[j][1]), `${boxes[i][0]} overlaps ${boxes[j][0]}`).toBe(false)
  for (const e of l.edges) {
    expect(onBorder(e.from, l.boxes[e.edge.from]), `${e.edge.id} starts on its screen`).toBe(true)
    expect(onBorder(e.to, l.boxes[e.edge.to]), `${e.edge.id} ends on its screen`).toBe(true)
  }
  return l
}

describe("layout", () => {
  it("moves a screen moved by hand, and its arrows with it", () => {
    const id = graph.nodes.find((n) => n.title === "Details")!.id
    const before = layout(graph, size)
    const after = layout(graph, { ...size, moved: { [id]: { x: 40, y: -300 } } })
    expect(after.boxes[id]).toEqual({ ...before.boxes[id], x: before.boxes[id].x + 40, y: before.boxes[id].y - 300 })
    for (const e of after.edges.filter((x) => x.edge.to === id || x.edge.from === id)) {
      const end = e.edge.to === id ? e.to : e.from
      expect(onBorder(end, after.boxes[id])).toBe(true)
    }
  })
  it("places every screen without overlaps, and every edge from box to box", () => {
    const l = check(graph)
    const x = (title: string) => l.boxes[graph.nodes.find((n) => n.title === title)!.id].x
    // left to right along the flows
    expect(x("Home")).toBeLessThan(x("Details"))
    expect(x("Details")).toBeLessThan(x("Share"))
    expect(x("Share")).toBeLessThan(x("Sent"))
  })
  it("draws a step back to an earlier screen as a loop underneath", () => {
    const l = layout(graph, size)
    const toDetails = l.edges.find((e) => e.edge.action === "See the item")!
    expect(toDetails.back).toBe(true)
    expect(l.edges.filter((e) => e.back)).toHaveLength(1)
  })
  it("copes with a cycle and with many screens in one column", () => {
    const flows = [
      { id: "a", title: "A", goal: "", screens: [{ id: "1", title: "One", base: "p", drive: [] }, { id: "2", title: "Two", base: "p", drive: ["x"], action: "x" }, { id: "1b", title: "One", base: "p", drive: [], action: "back" }] },
      ...Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, title: `F${i}`, goal: "", screens: [{ id: "s", title: `Start ${i}`, base: `p${i}`, drive: [] }, { id: "t", title: "Two", base: "p", drive: ["x"], action: "x" }] })),
    ]
    const g = screenGraph({ ...project, flows } as Project)
    check(g)
  })
})

describe("fitBoxes", () => {
  it("fits boxes inside the viewport", () => {
    const v = fitBoxes([{ x: 0, y: 0, w: 1000, h: 1000 }], 1200, 800)!
    expect(1000 * v.z).toBeLessThanOrEqual(800)
    expect(v.x).toBeGreaterThanOrEqual(0)
  })
})
