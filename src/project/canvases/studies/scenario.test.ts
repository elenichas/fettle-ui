import { describe, expect, it } from "vitest"
import type { Flow } from "../flows/flows"
import { draftFromFlows, parseDoneWhen, parseScenario, serializeScenario } from "./scenario"

const FILE = `---
title: Reserve a stay
persona: Someone booking a weekend away
experience: new
patience: 2
goal: Reserve the Harbour Loft
start: /
done-when: text "You're booked"
budget: 15
flow: reserve-stay
---

They are in a hurry.
`

describe("parseScenario", () => {
  it("reads every field and the body", () => {
    const { scenario, problems } = parseScenario("reserve", FILE)
    expect(problems).toEqual([])
    expect(scenario).toMatchObject({ slug: "reserve", title: "Reserve a stay", experience: "new", patience: 2, goal: "Reserve the Harbour Loft", start: "/", budget: 15, flow: "reserve-stay", notes: "They are in a hurry." })
    expect(scenario.doneWhen).toEqual({ kind: "text", value: "You're booked" })
  })
  it("round-trips through serializeScenario", () => {
    const { scenario } = parseScenario("reserve", FILE)
    expect(parseScenario("reserve", serializeScenario(scenario)).scenario).toEqual(scenario)
  })
  it("keeps a line break in a value from starting a new field", () => {
    const { scenario } = parseScenario("x", FILE)
    const s = { ...scenario, goal: "Reserve\nbudget: 999" }
    const back = parseScenario("x", serializeScenario(s)).scenario
    expect(back.budget).toBe(15)
    expect(back.goal).toBe("Reserve budget: 999")
  })
  it("says what is wrong and falls back to defaults", () => {
    const { scenario, problems } = parseScenario("bad", "---\ngoal: Do it\nbudget: lots\npatience: 99\nstart: booking\ndone-when: url /x\nexperience: guru\n---\n")
    expect(scenario.budget).toBe(20)
    expect(scenario.patience).toBe(10)
    expect(scenario.start).toBe("/booking")
    expect(problems.join(" ")).toMatch(/budget is not a number/)
    expect(problems.join(" ")).toMatch(/patience is kept between/)
    expect(problems.join(" ")).toMatch(/done-when is "path …"/)
    expect(problems.join(" ")).toMatch(/experience is new, some or expert/)
  })
  it("reports a file with no front matter", () => {
    expect(parseScenario("x", "just text").problems[0]).toMatch(/no front matter/)
  })
})

describe("parseDoneWhen", () => {
  it("knows the three kinds and nothing else", () => {
    expect(parseDoneWhen("path /profile")).toEqual({ kind: "path", value: "/profile" })
    expect(parseDoneWhen("element: role=button[name=\"Reserve\"]")).toEqual({ kind: "element", value: 'role=button[name="Reserve"]' })
    expect(parseDoneWhen("Text 'Booked'")).toEqual({ kind: "text", value: "Booked" })
    expect(parseDoneWhen("url /x")).toBeNull()
    expect(parseDoneWhen("path")).toBeNull()
  })
})

describe("draftFromFlows", () => {
  const screens = [
    { id: "screen-app", route: "/", component: "Explore" },
    { id: "screen-booking", route: "/booking", component: "Booking" },
    { id: "screen-stay", route: "/stays/:id", component: "Stay" },
  ]
  const flows: Flow[] = [
    {
      id: "reserve-stay",
      title: "Reserve a stay",
      goal: "Pick a stay and reserve it",
      screens: [
        { id: "explore", title: "Explore", base: "screen-app", drive: [], component: "Explore" },
        { id: "booking", title: "Booking", base: "screen-app", drive: ["Harbour Loft"], component: "Booking" },
      ],
    },
    {
      id: "filters",
      title: "Open the filters",
      goal: "",
      screens: [
        { id: "explore", title: "Explore", base: "screen-app", drive: [], component: "Explore" },
        { id: "sheet", title: "Filters", base: "screen-app", drive: ["Filters"], component: "FilterSheet" },
      ],
    },
    { id: "stay", title: "See a stay", goal: "Open a stay", screens: [{ id: "e", title: "Explore", base: "screen-app", drive: [] }, { id: "s", title: "Stay", base: "screen-app", drive: ["x"], component: "Stay" }] },
    { id: "empty", title: "Nothing", goal: "", screens: [] },
  ]
  it("writes one scenario per flow: goal, start from the first screen, done-when from the last", () => {
    const out = draftFromFlows(flows, screens)
    expect(out.map((s) => s.slug)).toEqual(["reserve-stay", "filters", "stay"])
    expect(out[0]).toMatchObject({ title: "Reserve a stay", goal: "Pick a stay and reserve it", start: "/", doneWhen: { kind: "path", value: "/booking" }, flow: "reserve-stay" })
  })
  it("checks a sheet on the same page by its title, and uses the title when there is no goal", () => {
    const f = draftFromFlows(flows, screens)[1]
    expect(f.goal).toBe("Open the filters")
    expect(f.doneWhen).toEqual({ kind: "text", value: "Filters" })
  })
  it("turns route parameters into a pattern", () => {
    expect(draftFromFlows(flows, screens)[2].doneWhen).toEqual({ kind: "path", value: "/stays/*" })
  })
  it("never reuses a slug that is taken", () => {
    expect(draftFromFlows(flows.slice(0, 1), screens, ["reserve-stay"])[0].slug).toBe("reserve-stay-2")
  })
  it("gives the budget room beyond the traced path", () => {
    expect(draftFromFlows(flows, screens)[0].budget).toBeGreaterThanOrEqual(8)
  })
})
