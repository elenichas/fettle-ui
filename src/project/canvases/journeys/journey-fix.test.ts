import { describe, expect, it } from "vitest"
import type { Project } from "@/projects"
import { project } from "../../__fixtures__/project"
import { screenGraph } from "../map/map"
import type { LogicFinding } from "../flows/flow-logic"
import { flowContext, journeyFixFor } from "./journey-fix"

const graph = screenGraph(project)
const node = (title: string) => graph.nodes.find((n) => n.title === title)!
const finding = (f: Partial<LogicFinding>): LogicFinding => ({ id: "x", check: "no-way-back", level: "warn", title: "t", detail: "d", source: "screen", ...f })

describe("journey fixes: which are Autofix's, and what is asked", () => {
  it("adds a way back to a screen, as a ghost arrow to where the flow came from", () => {
    const r = journeyFixFor(finding({ id: "no-way-back:d", node: node("Details").id }), project, graph)
    if ("notAutofix" in r) throw new Error(r.notAutofix)
    expect(r.wayBack).toMatchObject({ component: "Details", overlay: false })
    expect(r.journey.ghost).toEqual({ kind: "arrow", from: node("Details").id, to: node("Home").id, label: "Back" })
    // an overlay gets a Close
    const sheet = journeyFixFor(finding({ node: node("Share").id }), project, graph)
    expect("wayBack" in sheet && sheet.wayBack?.overlay).toBe(true)
  })
  it("treats a dead end reached by pressing as no way back, but not the start screen", () => {
    expect(journeyFixFor(finding({ check: "dead-end", node: node("Details").id }), project, graph)).toHaveProperty("wayBack")
    expect(journeyFixFor(finding({ check: "dead-end", node: node("Home").id }), project, graph)).toHaveProperty("notAutofix")
  })
  it("asks to confirm the control pressed on a destructive step, as a ghost step", () => {
    const p: Project = { ...project, flows: [{ id: "del", title: "Delete", goal: "", screens: [{ id: "a", title: "Home", base: "screen-app", drive: [], component: "Home" }, { id: "b", title: "Gone", base: "screen-app", drive: ["Delete item"], action: "Press Delete" }] }] }
    const g = screenGraph(p)
    const e = g.edges[0]
    const r = journeyFixFor(finding({ id: `no-confirm:${e.id}`, check: "no-confirm", node: e.from }), p, g)
    if ("notAutofix" in r) throw new Error(r.notAutofix)
    expect(r.confirm).toMatchObject({ label: "Delete item", question: "Delete item? This cannot be undone." })
    expect(r.confirm!.files[0]).toBe("src/screens/home.tsx")
    expect(r.journey.ghost).toMatchObject({ kind: "step", from: e.from, to: e.to })
  })
  it("renames labels across the screens that have them; leaves the rest to AI or a person", () => {
    const r = journeyFixFor(finding({ check: "inconsistent-label", labels: { said: ["Back", "Go back"], nodes: [node("Home").id, node("Details").id] } }), project, graph)
    expect(r).toMatchObject({ labels: { from: ["Back", "Go back"] }, journey: { ghost: { kind: "label", from: ["Back", "Go back"] } } })
    expect(journeyFixFor(finding({ check: "deep", node: node("Details").id }), project, graph)).toHaveProperty("notAutofix")
  })
  it("gives the AI fix every flow through the screen, in order, with presses and code", () => {
    const c = flowContext(project, graph, finding({ node: node("Share").id, title: "No way to close" }))
    expect(c).toContain("FINDING: No way to close")
    expect(c).toContain("Browse and share")
    expect(c).toMatch(/3\. Share \[ShareSheet\] ← Tap “Share” · presses: Open details › Share · code: setShareOpen\(true\)/)
  })
})
