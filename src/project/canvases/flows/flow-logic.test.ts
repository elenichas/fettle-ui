import { describe, expect, it } from "vitest"
import type { Project } from "@/projects"
import { project } from "../../__fixtures__/project"
import type { Flow } from "./flows"
import { screenGraph } from "../map/map"
import { appLogic, depths, flowLogic, labelLogic, mapLogic, screenLogic } from "./flow-logic"
import type { ScreenControl, ScreenControls } from "../../model/types"

const graph = screenGraph(project)
const node = (title: string) => graph.nodes.find((n) => n.title === title)!
const btn = (name: string, more: Partial<ScreenControl> = {}): ScreenControl => ({ name, role: "button", disabled: false, handler: true, back: /^(back|close|cancel|done)$/i.test(name), ...more })
const live = (controls: ScreenControl[], more: Partial<ScreenControls> = {}): ScreenControls => ({ dialog: false, controls, fields: 0, submit: false, nav: false, react: true, ...more })
const withFlows = (flows: Flow[]): Project => ({ ...project, flows })

describe("mapLogic", () => {
  it("is quiet on a map with nothing wrong", () => {
    expect(mapLogic(project, graph)).toEqual([])
  })
  it("counts presses from the nearest start", () => {
    const d = depths(graph)
    expect(d[node("Home").id]).toBe(0)
    expect(d[node("Details").id]).toBe(1)
    expect(d[node("Share").id]).toBe(1)
    expect(d[node("Sent").id]).toBe(2)
  })
  it("flags one action that leads to two screens", () => {
    const p = withFlows([
      ...project.flows,
      { id: "x", title: "Other", goal: "", screens: [{ id: "a", title: "Home", base: "screen-app", drive: [] }, { id: "b", title: "Settings", base: "screen-app", drive: ["maybe:Menu", "Open details"], action: "Tap “Open details”" }] },
    ])
    const g = screenGraph(p)
    const f = mapLogic(p, g).filter((x) => x.check === "ambiguous")
    expect(f).toHaveLength(1)
    expect(f[0].title).toContain("goes to 2 different screens")
    expect(f[0].node).toBe(g.nodes.find((n) => n.title === "Home")!.id)
  })
  it("flags a destructive step with no confirmation, and not one that asks first", () => {
    const flow = (kind?: "confirmation"): Flow => ({ id: "del", title: "Delete", goal: "", screens: [{ id: "a", title: "Item", base: "b", drive: [] }, { id: "b", title: "List", base: "b", drive: ["Delete"], action: "Press Delete", kind }] })
    expect(mapLogic(withFlows([flow()]), screenGraph(withFlows([flow()]))).map((x) => x.check)).toEqual(["no-confirm"])
    expect(mapLogic(withFlows([flow("confirmation")]), screenGraph(withFlows([flow("confirmation")])))).toEqual([])
  })
  it("flags an overlay opened on an overlay", () => {
    const p = withFlows([{ id: "o", title: "O", goal: "", screens: [{ id: "a", title: "Page", base: "b", drive: [] }, { id: "s", title: "Sheet", base: "b", drive: ["x"], kind: "sheet" }, { id: "m", title: "Modal", base: "b", drive: ["x", "y"], kind: "modal" }] }])
    const f = mapLogic(p, screenGraph(p))
    expect(f.map((x) => [x.check, x.title])).toEqual([["stacked", "A modal opens on top of a sheet"]])
  })
  it("flags a screen buried more than five presses deep", () => {
    const steps = ["a", "b", "c", "d", "e", "f", "g"]
    const p = withFlows([{ id: "d", title: "D", goal: "", screens: steps.map((s, i) => ({ id: s, title: s.toUpperCase(), base: "b", drive: steps.slice(0, i) })) }])
    const f = mapLogic(p, screenGraph(p)).filter((x) => x.check === "deep")
    expect(f.map((x) => x.title)).toEqual(["6 presses to reach"])
    // a wizard's Continue presses are the task, not getting around
    const wiz = withFlows([{ id: "w", title: "W", goal: "", screens: steps.map((s, i) => ({ id: s, title: s.toUpperCase(), base: "b", drive: ["Start", ...Array(i).fill("Continue")] })) }])
    expect(mapLogic(wiz, screenGraph(wiz)).filter((x) => x.check === "deep")).toEqual([])
  })
  it("flags an exit to a flow screen that does not exist", () => {
    const p = withFlows(project.flows.map((f) => (f.id !== "share" ? f : { ...f, exits: [{ from: "sheet", label: "See it", to: "Details", toScreen: "browse/gone" }] })))
    const f = mapLogic(p, screenGraph(p))
    expect(f.map((x) => x.check)).toEqual(["broken-exit"])
    expect(f[0].node).toBe(node("Share").id)
  })
})

describe("screenLogic", () => {
  it("finds a sheet with no way to close it", () => {
    const f = screenLogic(node("Share"), graph, live([btn("Send")]))
    // the map's exit back to Details is not nearer the start than Share (both one press): no way back
    expect(f.map((x) => [x.check, x.level, x.title])).toEqual([["no-way-back", "issue", "No way to close this sheet"]])
    expect(screenLogic(node("Share"), graph, live([btn("Send"), btn("Close")]))).toEqual([])
  })
  it("asks a page reached by pressing for Back, Home or a navigation bar", () => {
    expect(screenLogic(node("Details"), graph, live([btn("Share")])).map((x) => x.check)).toEqual(["no-way-back"])
    expect(screenLogic(node("Details"), graph, live([btn("Share")], { nav: true }))).toEqual([])
    // where a flow starts, there is nowhere to go back to
    expect(screenLogic(node("Home"), graph, live([btn("Share")]))).toEqual([])
  })
  it("calls a screen with nothing to press a dead end, and says nothing else", () => {
    expect(screenLogic(node("Details"), graph, live([btn("Share", { disabled: true })])).map((x) => x.check)).toEqual(["dead-end"])
  })
  it("finds controls with no handler, but not when it cannot tell", () => {
    const f = screenLogic(node("Home"), graph, live([btn("Share"), btn("Learn more", { handler: false }), btn("Help", { handler: false })]))
    expect(f.map((x) => x.title)).toEqual(["2 controls seem to do nothing"])
    expect(screenLogic(node("Home"), graph, live([btn("Share"), btn("Learn more", { handler: null })]))).toEqual([])
  })
  it("finds fields with no way to submit them", () => {
    expect(screenLogic(node("Home"), graph, live([btn("Share")], { fields: 2 })).map((x) => x.title)).toEqual(["2 fields and no way to submit"])
    expect(screenLogic(node("Home"), graph, live([btn("Share")], { fields: 2, submit: true }))).toEqual([])
  })
  it("finds links named alike that go to different places", () => {
    const link = (href: string) => btn("Learn more", { role: "link", href })
    expect(screenLogic(node("Home"), graph, live([link("/a"), link("/b")])).map((x) => x.check)).toEqual(["same-name"])
    expect(screenLogic(node("Home"), graph, live([link("/a"), link("/a#top")]))).toEqual([])
  })
})

describe("appLogic", () => {
  it("finds an action with no counterpart on any screen checked", () => {
    const f = appLogic(graph, { [node("Home").id]: live([btn("Sign in")]) })
    expect(f.map((x) => x.title)).toEqual(["Sign in, but no Sign out"])
    expect(appLogic(graph, { [node("Home").id]: live([btn("Sign in")]), [node("Details").id]: live([btn("Log out")]) })).toEqual([])
    // nothing checked yet: nothing to say
    expect(appLogic(graph, {})).toEqual([])
  })
})

describe("flowLogic", () => {
  it("puts the worst first", () => {
    const f = flowLogic(project, graph, { [node("Share").id]: live([btn("Send", { handler: false })]) })
    expect(f.map((x) => x.level)).toEqual(["issue", "warn"])
  })
})

describe("labelLogic", () => {
  it("flags one action named differently on different screens, with the screens and labels to fix", () => {
    const f = labelLogic(graph, { [node("Home").id]: live([btn("Back")]), [node("Details").id]: live([btn("Go back")]), [node("Share").id]: live([btn("Back"), btn("Close")]) })
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ id: "inconsistent-label:back", check: "inconsistent-label", level: "warn" })
    expect(f[0].labels).toEqual({ said: ["Back", "Go back", "Back"], nodes: [node("Home").id, node("Details").id, node("Share").id] })
  })
  it("is quiet when every screen says the same", () => {
    expect(labelLogic(graph, { [node("Home").id]: live([btn("Back")]), [node("Details").id]: live([btn("Back"), btn("Close")]) })).toEqual([])
  })
})
