import { describe, expect, it } from "vitest"
import type { Flow } from "../flows/flows"
import { bestPath, causeOf, compare, findings, hesitations, misreads, tally, visited } from "./report"
import { type AgentRun, type Step, type StudyRun, estimate, DEFAULT_PANEL } from "./run"
import { parseScenario } from "./scenario"

let n = 0
const think = (sees: string, expects = "it opens", intends = "press it") => ({ sees, expects, intends })
const click = (x: number, y: number, url: string, changed: boolean, hit: Step["hit"], sees = "a page"): Step => ({ n: ++n, at: "", ms: 0, tool: "click", args: { x, y }, think: think(sees), url, changed, hit })
const step = (tool: Step["tool"], url: string, extra: Partial<Step> = {}): Step => ({ n: ++n, at: "", ms: 0, tool, args: {}, url, ...extra })
const agent = (id: string, steps: Step[], o: Partial<AgentRun> = {}): AgentRun => ({ id, model: "claude-haiku-5-5", effort: "low", state: "finished", steps: steps.map((s, i) => ({ ...s, n: i + 1 })), actions: steps.filter((s) => ["click", "type", "key", "scroll", "back"].includes(s.tool)).length, ...o })
const BUTTON = { tag: "button", name: "Reserve", interactive: true }
const DIV = { tag: "div", interactive: false }
const scenario = parseScenario("s", "---\ngoal: Reserve\nstart: /\ndone-when: path /profile\nbudget: 10\nflow: reserve\n---\n").scenario
const run = (agents: AgentRun[]): StudyRun => ({ id: "r", project: "p", scenario, source: "dev", startedAt: "", state: "finished", agents, concurrency: 3, estimate: estimate(DEFAULT_PANEL, 10), viewport: { width: 1024, height: 768 } })

describe("visited", () => {
  it("lists each address once in a row, from the start", () => {
    const a = agent("a", [step("screenshot", "/"), click(1, 1, "/booking", true, BUTTON), click(1, 1, "/booking", false, BUTTON), step("back", "/")])
    expect(visited(a, "/")).toEqual(["/", "/booking", "/"])
  })
})

describe("bestPath and compare", () => {
  const flow: Flow = { id: "reserve", title: "Reserve", goal: "", screens: [{ id: "e", title: "Explore", base: "screen-app", drive: [], component: "Explore" }, { id: "b", title: "Booking", base: "screen-app", drive: ["x"], component: "Booking", action: "Choose a stay" }, { id: "p", title: "Profile", base: "screen-app", drive: ["x", "y"], component: "Profile", action: "Reserve" }] }
  const screens = [{ id: "screen-app", route: "/", component: "Explore" }, { id: "b", route: "/booking", component: "Booking" }, { id: "p", route: "/profile", component: "Profile" }]
  it("takes the traced flow's screens and addresses", () => {
    expect(bestPath(flow, screens).map((b) => b.path)).toEqual(["/", "/booking", "/profile"])
  })
  it("counts the actions beyond the best path, and pages it never goes to", () => {
    const a = agent("a", [click(1, 1, "/booking", true, BUTTON), click(1, 1, "/help", true, BUTTON), step("back", "/booking", { think: think("x"), changed: true }), click(1, 1, "/profile", true, BUTTON)])
    expect(compare(a, bestPath(flow, screens))).toEqual({ ideal: 2, taken: 4, extra: 2, detours: ["/help"] })
  })
})

describe("hesitations", () => {
  it("finds a repeat, going back, and an action that did nothing", () => {
    const a = agent("a", [
      click(500, 400, "/booking", false, BUTTON),
      click(505, 402, "/booking", false, BUTTON),
      click(100, 100, "/help", true, { tag: "a", name: "Help", interactive: true }),
      step("back", "/booking", { think: think("help page"), changed: true }),
      step("key", "/booking", { args: { name: "Enter" }, think: think("x"), changed: false }),
    ])
    const kinds = hesitations(a).map((h) => [h.step, h.kind])
    expect(kinds).toEqual([[1, "no-change"], [2, "repeat"], [4, "reversed"], [5, "no-change"]])
  })
  it("notes a refused call as the agent's, and very long notes", () => {
    const long = "word ".repeat(200)
    const a = agent("a", [step("click", "/", { refused: "Every action needs…" }), click(1, 1, "/", true, BUTTON), click(1, 1, "/x", true, BUTTON), click(1, 1, "/y", true, BUTTON, long)])
    const h = hesitations(a)
    expect(h.find((x) => x.kind === "refused")?.cause).toBe("agent")
    expect(h.find((x) => x.kind === "long-note")?.step).toBe(4)
  })
})

describe("causeOf (a guess)", () => {
  it("blames the agent's aim when a click beside a control did nothing and one close by worked", () => {
    const a = agent("a", [click(200, 300, "/", false, DIV), click(230, 310, "/booking", true, BUTTON)])
    expect(causeOf(a, a.steps[0])).toMatchObject({ cause: "agent", why: expect.stringMatching(/landed beside the control/) })
  })
  it("blames the agent on a canvas, or when its notes say it missed", () => {
    const a = agent("a", [click(1, 1, "/", false, { tag: "canvas", interactive: false }), click(2, 2, "/", false, DIV, "I think I missed the pin slightly")])
    expect(causeOf(a, a.steps[0]).cause).toBe("agent")
    expect(causeOf(a, a.steps[1]).cause).toBe("agent")
  })
  it("blames the interface when a real control did nothing, or the notes say it was unclear", () => {
    const a = agent("a", [click(1, 1, "/", false, BUTTON), click(9, 99, "/", true, DIV, "Not sure which of these is the booking")])
    expect(causeOf(a, a.steps[0])).toMatchObject({ cause: "interface", why: expect.stringMatching(/“Reserve”, a real control/) })
    expect(causeOf(a, a.steps[1]).cause).toBe("interface")
  })
  it("blames the interface when it pressed something that is not a control, expecting it to work", () => {
    const a = agent("a", [click(1, 1, "/profile", false, { tag: "div", name: "Upcoming Harbour Loft", interactive: false })])
    expect(causeOf(a, a.steps[0])).toMatchObject({ cause: "interface", why: expect.stringMatching(/not a control.*may look like one/) })
  })
  it("says so when nothing points either way", () => {
    const a = agent("a", [click(1, 1, "/", true, DIV)])
    expect(causeOf(a, a.steps[0]).cause).toBe("unclear")
  })
})

describe("misreads", () => {
  it("pairs what it expected with what it saw next", () => {
    const a = agent("a", [click(1, 1, "/booking", true, BUTTON), click(1, 1, "/booking", true, BUTTON, "Hmm, it still shows the form instead of a confirmation")])
    expect(misreads(a)).toEqual([expect.objectContaining({ step: 1, expected: "it opens", saw: expect.stringMatching(/still shows the form/) })])
  })
  it("does not count a screen that is only described, disabled controls and all", () => {
    const a = agent("a", [click(1, 1, "/booking", true, BUTTON), click(1, 1, "/booking", true, BUTTON, "Booking page; Reserve is disabled and greyed out, nothing ticked")])
    expect(misreads(a)).toEqual([])
  })
  it("counts an action that changed nothing as a misread", () => {
    const a = agent("a", [click(1, 1, "/booking", false, BUTTON)])
    expect(misreads(a)[0].saw).toMatch(/did not change/)
  })
})

describe("findings", () => {
  const stuckOnBooking = (id: string) => agent(id, [click(500, 600, "/booking", false, BUTTON), click(500, 600, "/booking", false, BUTTON), step("give_up", "/booking", { said: "The Reserve button does nothing" })], { outcome: "gave-up", ended: "give_up", said: "The Reserve button does nothing" })
  it("turns a problem two agents hit into findings, and leaves one agent's alone", () => {
    const f = findings(run([stuckOnBooking("a1"), stuckOnBooking("a2"), agent("a3", [click(1, 1, "/profile", true, BUTTON)], { outcome: "done" })]))
    const rules = f.map((x) => x.rule)
    expect(rules).toContain("study/dead-end")
    expect(rules).toContain("study/hesitation")
    expect(rules).toContain("study/misread")
    const dead = f.find((x) => x.rule === "study/dead-end")!
    expect(dead).toMatchObject({ url: "/booking", agents: ["a1", "a2"], cause: "interface", severity: "issue" })
    expect(f.find((x) => x.rule === "study/hesitation")!.title).toMatch(/2 agents hesitated on \/booking: “Reserve”/)
    expect(findings(run([stuckOnBooking("a1"), agent("a2", [], { outcome: "done" })]))).toEqual([])
  })
  it("reports agents that said done when they were not", () => {
    const wrong = (id: string) => agent(id, [step("done", "/booking", { said: "Booked" })], { outcome: "wrong-outcome", said: "Booked", verify: { ok: false, detail: "The page is /booking, not /profile." } })
    expect(findings(run([wrong("a1"), wrong("a2")])).map((f) => f.rule)).toEqual(["study/wrong-outcome"])
  })
  it("leaves out agents that never ran (setup failures)", () => {
    expect(findings(run([agent("a1", [], { outcome: "setup" }), agent("a2", [], { outcome: "setup" })]))).toEqual([])
  })
})

describe("tally and estimate", () => {
  it("says the result in a few words", () => {
    expect(tally(run([agent("a", [], { outcome: "done" }), agent("b", [], { outcome: "gave-up" })]))).toBe("1 of 2 done")
  })
  it("gives a cost range that grows with the budget, and costs Opus more than Haiku", () => {
    const small = estimate(DEFAULT_PANEL, 10)
    const big = estimate(DEFAULT_PANEL, 30)
    expect(small.usd[0]).toBeLessThan(small.usd[1])
    expect(big.usd[1]).toBeGreaterThan(small.usd[1])
    expect(estimate([DEFAULT_PANEL[2]], 10).usd[1]).toBeGreaterThan(estimate([DEFAULT_PANEL[0]], 10).usd[1])
  })
})
