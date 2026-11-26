import { describe, expect, it } from "vitest"
import type { Project } from "@/projects"
import { project } from "../../__fixtures__/project"
import { screenGraph } from "../map/map"
import type { LogicFinding } from "../flows/flow-logic"
import type { ScreenControls } from "../../model/types"
import { confirmationsElsewhere, flowContext, journeyFixFor, waysBackElsewhere } from "./journey-fix"

const graph = screenGraph(project)
const node = (title: string) => graph.nodes.find((n) => n.title === title)!
const finding = (f: Partial<LogicFinding>): LogicFinding => ({ id: "x", check: "no-way-back", level: "warn", title: "t", detail: "d", source: "screen", ...f })

const live = (controls: Array<{ name: string; back?: boolean }>, dialog = false): ScreenControls => ({ dialog, fields: 0, submit: false, nav: false, react: true, controls: controls.map((c) => ({ name: c.name, role: "button", disabled: false, handler: true, back: !!c.back })) })

describe("journey fixes: which are Autofix's, and what is asked", () => {
  it("never adds a way back or a confirmation by rule: they follow how the app does it, so they are the AI fix's", () => {
    for (const check of ["no-way-back", "dead-end", "no-confirm"] as const) expect(journeyFixFor(finding({ check, node: node("Details").id }), project, graph)).toHaveProperty("notAutofix")
  })
  it("finds the app's other ways back: the map's arrows back towards the start, then the live screens' back controls, like for like first", () => {
    const p: Project = { ...project, flows: project.flows.map((f) => (f.id === "browse" ? { ...f, exits: [{ from: "details", label: "Back to home", to: "Home", toScreen: "browse/home" }] } : f)) }
    const g = screenGraph(p)
    const n = (t: string) => g.nodes.find((x) => x.title === t)!
    const shown = { [n("Share").id]: live([{ name: "Close", back: true }, { name: "Send" }], true) }
    // for a page: the page's arrow back comes first; the screen itself is never its own example
    expect(waysBackElsewhere(g, n("Sent"), shown).map((x) => [x.label, x.screen])).toEqual([["Back to home", "Details"], ["Close", "Share"]])
    expect(waysBackElsewhere(g, n("Details"), shown).map((x) => x.screen)).toEqual(["Share"])
    // for an overlay: another overlay's Close first
    expect(waysBackElsewhere(g, n("Share"), { [n("Sent").id]: live([{ name: "Done", back: true }], true) }).map((x) => x.label)).toEqual(["Done", "Back to home"])
  })
  it("finds the app's other confirmations: a destructive step that asks first, not a result screen", () => {
    const p: Project = {
      ...project,
      flows: [
        { id: "del", title: "Delete", goal: "", screens: [{ id: "a", title: "Home", base: "screen-app", drive: [], component: "Home" }, { id: "b", title: "Delete this item?", base: "screen-app", drive: ["Delete item"], action: "Press Delete item", kind: "modal", via: { file: "src/screens/home.tsx", call: "setAsk(true)" } }] },
        { id: "buy", title: "Buy", goal: "", screens: [{ id: "a", title: "Home", base: "screen-app", drive: [], component: "Home" }, { id: "b", title: "Order confirmed", base: "screen-app", drive: ["Buy"], action: "Press Buy", kind: "confirmation" }] },
      ],
    }
    expect(confirmationsElsewhere(screenGraph(p), undefined)).toEqual([expect.objectContaining({ screen: "Delete this item?", label: "Press Delete item", code: "setAsk(true) in src/screens/home.tsx" })])
  })
  it("does not take an arrow to a screen nearer the start for a way back unless it says so or undoes another", () => {
    // Share sheet → Details (“See the item”) goes nearer the start, but is a way on
    expect(waysBackElsewhere(graph, undefined).map((x) => x.label)).toEqual([])
  })
  it("tells the AI fix to make a way back like the others, and to change nothing when there is none to follow", () => {
    const shown = { [node("Share").id]: live([{ name: "Close", back: true }], true) }
    const c = flowContext(project, graph, finding({ node: node("Details").id }), shown)
    expect(c).toContain("HOW THIS APP ALREADY DOES A WAY BACK ELSEWHERE")
    expect(c).toContain("- “Close” on Share [overlay] · screen drawn by ShareSheet")
    expect(c).toContain("Do not add a lone button the app has nowhere else")
    expect(flowContext(project, graph, finding({ node: node("Details").id }))).toContain("(none found on the map or the screens checked so far")
    expect(flowContext(project, graph, finding({ check: "deep", node: node("Details").id }))).not.toContain("HOW THIS APP")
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
