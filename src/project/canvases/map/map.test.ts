import { describe, expect, it } from "vitest"
import type { Project } from "@/projects"
import { project } from "../../__fixtures__/project"
import type { Flow } from "../flows/flows"
import { gapStub, guessKind, screenGraph } from "./map"

const graph = screenGraph(project)
const node = (title: string) => graph.nodes.find((n) => n.title === title)!

describe("screenGraph", () => {
  it("shows a screen several flows pass through once (JM-1)", () => {
    const home = graph.nodes.filter((n) => n.title === "Home")
    expect(home).toHaveLength(1)
    expect(home[0].at.map((a) => `${a.flow}/${a.screen}`)).toEqual(["browse/home", "share/start"])
    // the same component under the same title, reached by different presses
    const share = graph.nodes.filter((n) => n.title === "Share")
    expect(share).toHaveLength(1)
    expect(share[0].at).toHaveLength(2)
    expect(graph.byScreen["browse/share"]).toBe(graph.byScreen["share/sheet"])
  })
  it("renders a merged screen from the occurrence with the fewest presses", () => {
    expect(node("Share").drive).toEqual(["Share"])
  })
  it("keeps screens apart, or merges them, when mapId says so", () => {
    const split: Project = { ...project, flows: project.flows.map((f) => (f.id !== "share" ? f : { ...f, screens: f.screens.map((s) => (s.id === "sheet" ? { ...s, mapId: "share-from-home" } : s)) })) }
    expect(screenGraph(split).nodes.filter((n) => n.title === "Share")).toHaveLength(2)
  })
  it("turns each step into an edge labelled with its action, merging parallel ones (JM-2)", () => {
    const home = node("Home").id
    const out = graph.edges.filter((e) => e.from === home)
    expect(out.map((e) => [e.to, e.action])).toEqual([
      [node("Details").id, "Tap “Open details”"],
      [node("Share").id, "Tap “Share”"],
    ])
    // the exit back to Details is an edge too
    expect(graph.edges.some((e) => e.from === node("Share").id && e.to === node("Details").id && e.action === "See the item")).toBe(true)
  })
  it("marks an edge whose call is gone from the repo as changed (JM-2)", () => {
    const sent = graph.edges.find((e) => e.to === node("Sent").id)!
    expect(sent.state).toBe("changed")
    expect(graph.edges.find((e) => e.to === node("Details").id && e.action === "Tap “Open details”")!.state).toBe("traced")
  })
  it("shows an exit with no screen as a terminal node (JM-3)", () => {
    const end = graph.nodes.find((n) => n.terminal)!
    expect(end.title).toBe("Print dialog (not on the canvas)")
    expect(graph.edges.find((e) => e.to === end.id)!.action).toBe("Print")
  })
  it("guesses kinds from the state change, and an explicit kind wins (JM-4)", () => {
    expect(node("Share").kind).toBe("sheet")
    expect(node("Share").kindGuessed).toBe(true)
    expect(node("Sent").kind).toBe("confirmation")
    expect(node("Sent").kindGuessed).toBe(false)
    expect(node("Details").kind).toBe("page")
    expect(guessKind(project, { file: "x", call: "setIsWarnModal(true)" })).toBe("modal")
    expect(guessKind(project, { file: "x", call: "setView(next)" })).toBe("page")
  })
  it("counts coverage per transition, leaving providers out (JM-5)", () => {
    // 4 distinct transitions in the scan (setView("settings") is written twice); the provider's is not counted
    expect(graph.coverage).toEqual({ traced: 3, total: 4 })
    expect(graph.gaps).toEqual([{ call: 'setView("settings")', file: "src/screens/home.tsx", lines: [40, 44], inside: "Home", near: node("Home").id }])
  })
})

describe("gapStub (JM-6)", () => {
  it("is a flow that, once added, covers the gap", () => {
    const stub = gapStub(graph.gaps[0], graph)
    const flow = new Function(`return (${stub.trim().replace(/,$/, "")})`)() as Flow
    expect(flow.screens[0]).toMatchObject({ base: "screen-app", drive: [], component: "Home" })
    expect(flow.screens[1].via).toEqual({ file: "src/screens/home.tsx", call: 'setView("settings")' })
    const covered = screenGraph({ ...project, flows: [...project.flows, flow] })
    expect(covered.gaps).toEqual([])
    expect(covered.coverage).toEqual({ traced: 4, total: 4 })
  })
  it("escapes quotes in calls", () => {
    expect(gapStub(graph.gaps[0], graph)).toContain(`call: "setView(\\"settings\\")"`)
  })
})
