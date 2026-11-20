import { describe, expect, it } from "vitest"
import type { Project } from "@/projects"
import { project } from "../../__fixtures__/project"
import { screenGraph } from "../map/map"
import type { Flow } from "./flows"
import type { ScreenControls } from "../../model/types"
import { friction, frictionLogic, inconsistentSteps, missingStates, noFeedback, noProgress, unreached } from "./experience"
import { stateSignals } from "./state-signals"

const graph = screenGraph(project)
const node = (title: string) => graph.nodes.find((n) => n.title === title)!
const live = (more: Partial<ScreenControls> = {}): ScreenControls => ({ dialog: false, controls: [], fields: 0, submit: false, nav: false, react: true, ...more })
const browse = project.flows.find((f) => f.id === "browse")!

describe("missing states", () => {
  it("reads what code does about waiting and failing", () => {
    expect(stateSignals("const r = await fetch('/api/trips')")).toMatchObject({ fetches: true, loading: false, error: false })
    expect(stateSignals("const { data, isLoading, isError } = useQuery(q); if (!data.length) return <Empty />")).toEqual({ fetches: true, submits: false, loading: true, empty: true, error: true })
    expect(stateSignals("<form onSubmit={save}>")).toMatchObject({ submits: true, fetches: false })
    // comments do not count
    expect(stateSignals("// fetch( later\nconst x = 1").fetches).toBe(false)
  })
  it("fires on a step that fetches with a state missing, and stays quiet otherwise", () => {
    const home = project.scan.components.find((c) => c.name === "Home")!.file
    const f = missingStates(project, graph, { [home]: { fetches: true, submits: false, loading: true, empty: false, error: false } })
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ check: "missing-states", node: node("Home").id, title: "No empty, error state" })
    expect(missingStates(project, graph, { [home]: { fetches: true, submits: false, loading: true, empty: true, error: true } })).toEqual([])
    expect(missingStates(project, graph, { [home]: { fetches: false, submits: false, loading: false, empty: false, error: false } })).toEqual([])
  })
})

describe("no feedback", () => {
  it("fires on a press Play saw change nothing, on the screen it was pressed on", () => {
    const f = noFeedback(browse, graph, [{ index: 0, ok: true, presses: [] }, { index: 1, ok: false, presses: [], broken: { why: "no-change", step: "Open details" } }])
    expect(f).toEqual([expect.objectContaining({ check: "no-feedback", level: "issue", node: node("Home").id })])
    expect(noFeedback(browse, graph, [{ index: 1, ok: true, presses: [{ step: "Open details", change: { kind: "navigated" } }] }])).toEqual([])
  })
})

describe("inconsistent steps and no progress", () => {
  const wizard: Flow = {
    id: "w",
    title: "Sign up",
    goal: "",
    screens: [
      { id: "a", title: "Home", base: "screen-app", drive: [], component: "Home" },
      { id: "b", title: "Details", base: "screen-app", drive: ["Continue"], component: "Details" },
      { id: "c", title: "Share", base: "screen-app", drive: ["Continue", "Next"], component: "ShareSheet" },
    ],
  }
  const p: Project = { ...project, flows: [wizard] }
  const g = screenGraph(p)
  it("fires when a wizard's main button changes name, with the labels to fix", () => {
    const f = inconsistentSteps(wizard, g)
    expect(f[0]).toMatchObject({ check: "inconsistent-steps", flow: "w", labels: { said: ["Continue", "Next"] } })
    expect(inconsistentSteps(browse, graph)).toEqual([])
  })
  it("fires on three form steps with no progress shown, not when one shows it", () => {
    const forms = Object.fromEntries(g.nodes.map((n) => [n.id, live({ fields: 2 })]))
    expect(noProgress(wizard, g, forms)).toHaveLength(1)
    expect(noProgress(wizard, g, { ...forms, [g.nodes[1].id]: live({ fields: 2, progress: true }) })).toEqual([])
    expect(noProgress(wizard, g, {})).toEqual([])
  })
})

describe("unreached screens", () => {
  it("lists the app's pages no flow reaches", () => {
    const p: Project = { ...project, setup: { ...(project.setup ?? {}), screens: [{ id: "screen-app", component: "Home" }, { id: "screen-settings", title: "Settings", route: "/settings", component: "Settings" }] } as Project["setup"] }
    expect(unreached(p).map((f) => f.id)).toEqual(["unreached:screen-settings"])
  })
})

describe("friction", () => {
  it("counts presses and fields per flow, and flags one far longer than the others", () => {
    const long: Flow = { id: "long", title: "Long", goal: "", screens: [{ id: "a", title: "Home", base: "screen-app", drive: [] }, { id: "b", title: "Far", base: "screen-app", drive: ["a", "b", "c", "d", "e", "f", "g", "see:x"] }] }
    const short = (id: string): Flow => ({ id, title: id, goal: "", screens: [{ id: "a", title: "Home", base: "screen-app", drive: [] }, { id: "b", title: id, base: "screen-app", drive: ["x"] }] })
    const p: Project = { ...project, flows: [short("s1"), short("s2"), long] }
    const g = screenGraph(p)
    const all = friction(p, g, {})
    expect(all.find((x) => x.flow === "long")).toEqual({ flow: "long", presses: 7, fields: 0, steps: 2 })
    expect(frictionLogic(p, g, all).map((f) => f.id)).toEqual(["friction:long"])
    expect(frictionLogic(project, graph, friction(project, graph, {}))).toEqual([])
  })
})
