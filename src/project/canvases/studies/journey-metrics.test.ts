import { describe, expect, it } from "vitest"
import type { Flow } from "../flows/flows"
import type { ScreenGraph } from "../map/map"
import { type JourneyMeasure, type MeasuredPress, type ScreenMeasure, KLM, contractOf, coverage, fewestSteps, fittsId, pressesOf, sharedScreens, sharedStarts, stepMetrics, thumbZone, totals } from "./journey-metrics"

const screen = (o: Partial<ScreenMeasure> = {}): ScreenMeasure => ({ viewport: { w: 1000, h: 800 }, scrollY: 0, pageH: 800, dialog: false, controls: [], offscreen: 0, blocks: [], words: 0, wordsAll: 0, back: false, asks: [], labels: [], ...o })
const press = (step: string, to: string, from: ScreenMeasure, found = true): MeasuredPress => ({ step, to, from, found })
const target = (name: string, rect: { x: number; y: number; w: number; h: number }, o: Partial<NonNullable<ScreenMeasure["target"]>> = {}) => ({ name, rect, filled: false, kind: "button" as const, fill: [], ...o })

describe("the models", () => {
  it("Fitts's index of difficulty is log2(D / W + 1)", () => {
    expect(fittsId(300, 30)).toBeCloseTo(Math.log2(11), 6)
    expect(fittsId(0, 40)).toBe(0)
  })
  it("thumb reach: easy at the bottom middle, hard at the top, a stretch at the side", () => {
    const vp = { w: 400, h: 800 }
    expect(thumbZone({ x: 200, y: 700 }, vp)).toBe("easy")
    expect(thumbZone({ x: 200, y: 100 }, vp)).toBe("hard")
    expect(thumbZone({ x: 20, y: 700 }, vp)).toBe("stretch")
    expect(thumbZone({ x: 200, y: 360 }, vp)).toBe("stretch")
    expect(thumbZone({ x: 380, y: 260 }, vp)).toBe("hard")
  })
})

describe("stepMetrics and totals", () => {
  // three presses on a 1000×800 desktop: one in view, one below the fold, one that fills two fields first
  const j: JourneyMeasure = {
    subject: { kind: "flow", flow: "f" },
    viewport: "desktop",
    at: "",
    presses: [
      press("Continue", "Two", screen({ heading: "One", target: target("Continue", { x: 450, y: 390, w: 100, h: 20 }), controls: [{ name: "Continue", rect: { x: 450, y: 390, w: 100, h: 20 }, kind: "button", back: false }], words: 12 })),
      press("Next", "Three", screen({ heading: "Two", back: true, target: target("Next", { x: 100, y: 1000, w: 200, h: 50 }) })),
      press("Save", "Done", screen({ heading: "Three", target: target("Save", { x: 800, y: 700, w: 100, h: 40 }, { fill: [{ label: "Name", chars: 10, kind: "type" }, { label: "Size", chars: 0, kind: "choose" }] }) })),
    ],
    final: screen({ heading: "Done" }),
  }
  const steps = stepMetrics(j)

  it("clicks the middle of a control in view, and the middle of the screen after scrolling to one outside it", () => {
    expect(steps.map((s) => s.click)).toEqual([{ x: 500, y: 400 }, { x: 200, y: 400 }, { x: 850, y: 720 }])
    expect(steps.map((s) => s.scrolled)).toEqual([false, true, false])
  })
  it("measures pointer travel from the last click (the first from the middle of the screen)", () => {
    expect(steps.map((s) => s.travel)).toEqual([0, 300, Math.round(Math.hypot(650, 320))])
  })
  it("flags targets under 24 px and under 44 px", () => {
    expect(steps.map((s) => s.small)).toEqual(["under-min", null, "under-comfortable"])
  })
  it("adds the Keystroke-Level Model's seconds: decide, point, click; a scroll; each field, a hand to the keyboard, the keys", () => {
    expect(steps[0].seconds).toBeCloseTo(1.35 + 1.1 + 0.2, 2)
    expect(steps[1].seconds).toBeCloseTo(1.35 + 1.1 + 0.2 + 1.1, 2)
    expect(steps[2].seconds).toBeCloseTo(1.35 + 1.1 + 0.2 + 2 * (1.35 + 1.1 + 0.2) + 0.4 + 10 * 0.28, 2)
  })
  it("totals the journey", () => {
    const t = totals(j, steps)
    expect(t).toMatchObject({ presses: 3, fields: 2, typed: 10, scrolls: 1, underMin: 1, underComfortable: 1, travel: 300 + Math.round(Math.hypot(650, 320)), maxChoices: 1, words: 12, broken: false })
    expect(t.seconds).toBeCloseTo(2.65 + 3.75 + 11.15, 0)
    // the screens after the first with no way back
    expect(t.noBack).toEqual(["Three"])
    // Continue → Next → Save are main actions in a row: the largest jump between them
    expect(t.mainMoves).toBe(Math.round(Math.hypot(650, 320)))
  })
  it("on a phone, typing needs no hand to move to a keyboard", () => {
    const phone = stepMetrics({ ...j, viewport: "phone" })
    expect(phone[2].seconds).toBeCloseTo(steps[2].seconds - 0.4, 2)
  })
  it("counts a press whose control was not there as not found, and leaves it out of the totals", () => {
    const broken: JourneyMeasure = { ...j, presses: [j.presses[0], press("Gone", "x", screen(), false)], broken: { step: "Gone", message: "no Gone" } }
    const s = stepMetrics(broken)
    expect(s[1].found).toBe(false)
    expect(totals(broken).presses).toBe(1)
    expect(totals(broken).broken).toBe(true)
  })
})

describe("what a journey must keep", () => {
  const j: JourneyMeasure = {
    subject: { kind: "flow", flow: "f" },
    viewport: "phone",
    at: "",
    presses: [
      press("Skip intro", "a", screen({ target: target("Skip intro", { x: 0, y: 0, w: 50, h: 50 }) })),
      press("Find booking", "b", screen({ heading: "Welcome", asks: ["Booking reference", "Last name"], target: target("Find booking", { x: 0, y: 0, w: 50, h: 50 }) })),
      press("Save", "c", screen({ asks: ["Pillows"], target: target("Save", { x: 0, y: 0, w: 50, h: 50 }, { fill: [{ label: "Notes", chars: 6, kind: "type" }] }) })),
    ],
    final: screen({ heading: "Today, before arrival" }),
  }
  it("is what the screens ask for, where it ends, and its first screen with a heading", () => {
    expect(contractOf(j)).toEqual({ asks: ["Booking reference", "Last name", "Pillows", "Notes"], ends: "Today, before arrival", starts: { heading: "Welcome", within: 1 } })
  })
  const alt: JourneyMeasure = {
    ...j,
    subject: { kind: "alt", flow: "f", alt: "a" },
    presses: [press("Go", "", screen({ heading: "WELCOME!", asks: ["Booking reference:", "Last name"], target: target("Go", { x: 0, y: 0, w: 1, h: 1 }, { fill: [{ label: "pillows", chars: 0, kind: "choose" }] }) }))],
    final: screen({ heading: "Today, before arrival" }),
  }
  it("an alternative keeps an item when a field or choice group is labelled with it, in any case and punctuation", () => {
    expect(coverage(contractOf(j), alt).asks).toEqual([
      { item: "Booking reference", met: true },
      { item: "Last name", met: true },
      { item: "Pillows", met: true },
      { item: "Notes", met: false },
    ])
  })
  it("a heading, plain text or a button with the words does not count as asking", () => {
    const said: JourneyMeasure = { ...alt, presses: [press("Go", "", screen({ heading: "Booking reference", labels: ["Last name"], controls: [{ name: "Pillows", rect: { x: 0, y: 0, w: 1, h: 1 }, kind: "button", back: false }] }))] }
    expect(coverage(contractOf(j), said).asks.every((a) => !a.met)).toBe(true)
  })
  it("ends on the same heading, and starts where the journey starts (within as many presses)", () => {
    const c = coverage(contractOf(j), alt)
    expect(c.ends).toBe(true)
    expect(c.starts).toBe(true)
    expect(coverage(contractOf(j), { ...alt, final: screen({ heading: "Thanks" }) }).ends).toBe(false)
    expect(coverage(contractOf(j), { ...alt, presses: [press("Go", "", screen({ heading: "Your last trip" }))] }).starts).toBe(false)
  })
})

describe("review fixes", () => {
  const base = { subject: { kind: "flow" as const, flow: "f" }, viewport: "phone" as const, at: "" }
  it("a control behind a phone's menu costs one more press, and its time", () => {
    const plain: JourneyMeasure = { ...base, presses: [press("Plan", "b", screen({ target: target("Plan", { x: 0, y: 0, w: 50, h: 50 }) }))] }
    const viaMenu: JourneyMeasure = { ...base, presses: [press("Plan", "b", screen({ target: target("Plan", { x: 0, y: 0, w: 50, h: 50 }, { viaMenu: true }) }))] }
    expect(totals(plain).presses).toBe(1)
    expect(totals(viaMenu).presses).toBe(2)
    expect(stepMetrics(viaMenu)[0].seconds - stepMetrics(plain)[0].seconds).toBeCloseTo(KLM.M + KLM.P + KLM.BB, 2)
    expect(stepMetrics(viaMenu)[0].menu).toBe(true)
  })
  it("a screen with no heading and no way back is named by the step pressed on it", () => {
    const j: JourneyMeasure = { ...base, presses: [press("A", "x", screen({ heading: "One", back: true, target: target("A", { x: 0, y: 0, w: 50, h: 50 }) })), press("B", "y", screen({ target: target("B", { x: 0, y: 0, w: 50, h: 50 }) }))] }
    expect(totals(j).noBack).toEqual(["the screen before step 2"])
  })
  it("the contract keeps choice groups and the fields the journey fills, not every field on the way", () => {
    const j: JourneyMeasure = { ...base, presses: [press("Go", "x", screen({ asks: ["Search", "Suites"], groups: ["Suites"], target: target("Go", { x: 0, y: 0, w: 50, h: 50 }, { fill: [{ label: "Email", chars: 9, kind: "type" }] }) }))] }
    expect(contractOf(j).asks).toEqual(["Suites", "Email"])
  })
  it("matching is by whole words: “name” does not stand for “Full name”, “Suite” does for “Suites”", () => {
    const c = { asks: ["Full name", "Suites"] }
    const alt = (asks: string[]): JourneyMeasure => ({ ...base, presses: [press("Go", "", screen({ asks }))] })
    expect(coverage(c, alt(["Name", "Suite"])).asks).toEqual([
      { item: "Full name", met: false },
      { item: "Suites", met: true },
    ])
    expect(coverage(c, alt(["Your full name"])).asks[0].met).toBe(true)
  })
  it("it ends on the journey's heading only: a label that says part of it does not count", () => {
    const alt = (final: ScreenMeasure): JourneyMeasure => ({ ...base, presses: [], final })
    expect(coverage({ asks: [], ends: "Booking confirmed" }, alt(screen({ heading: "Thanks", labels: ["Booking"] }))).ends).toBe(false)
    expect(coverage({ asks: [], ends: "Booking confirmed" }, alt(screen({ heading: "Booking confirmed!" }))).ends).toBe(true)
    expect(coverage({ asks: [], ends: "Booking confirmed" }, alt(screen({ heading: "Confirm your booking" }))).ends).toBe(false)
    expect(coverage({ asks: [], ends: "Booking confirmed" }, alt(screen({ heading: "Booking not confirmed" }))).ends).toBe(false)
  })
})

describe("from the traced flows", () => {
  const s = (id: string, drive: string[], base = "screen-app") => ({ id, title: id.toUpperCase(), base, drive })
  const plan: Flow = { id: "plan", title: "Plan", goal: "", screens: [s("gate", ["Skip intro"]), s("suite", ["Skip intro", "Plan a stay"]), s("dates", ["Skip intro", "Plan a stay", "Continue"]), s("today", ["Skip intro", "Plan a stay", "Continue", "Open my trip"])] }
  const booked: Flow = { id: "booked", title: "Booked", goal: "", screens: [s("gate", ["Skip intro"]), s("find", ["Skip intro", "I have a booking"]), s("today", ["Skip intro", "I have a booking", "Save"])] }
  const other: Flow = { id: "other", title: "Other", goal: "", screens: [s("x", [], "screen-other")] }

  it("a flow's presses in order", () => {
    expect(pressesOf(plan)).toEqual(["Skip intro", "Plan a stay", "Continue", "Open my trip"])
  })
  it("journeys that start with the same presses, from the same screen", () => {
    expect(sharedStarts([plan, booked, other], "plan")).toEqual([{ flow: "booked", title: "Booked", presses: ["Skip intro"] }])
  })
  const graph: ScreenGraph = {
    nodes: ["gate", "suite", "dates", "today", "find"].map((id) => ({ id, title: id.toUpperCase(), kind: "page", kindGuessed: true, base: "screen-app", drive: [], at: id === "gate" || id === "today" ? [{ flow: "plan", screen: id, title: id }, { flow: "booked", screen: id, title: id }] : [{ flow: id === "find" ? "booked" : "plan", screen: id, title: id }] })),
    edges: [
      { id: "1", from: "gate", to: "suite", action: "", vias: [], state: "unchecked", flows: ["plan"] },
      { id: "2", from: "suite", to: "dates", action: "", vias: [], state: "unchecked", flows: ["plan"] },
      { id: "3", from: "dates", to: "today", action: "", vias: [], state: "unchecked", flows: ["plan"] },
      { id: "4", from: "gate", to: "find", action: "", vias: [], state: "unchecked", flows: ["booked"] },
      { id: "5", from: "find", to: "today", action: "", vias: [], state: "unchecked", flows: ["booked"] },
    ],
    gaps: [],
    coverage: { traced: 0, total: 0 },
    byScreen: { "plan/gate": "gate", "plan/suite": "suite", "plan/dates": "dates", "plan/today": "today", "booked/gate": "gate", "booked/find": "find", "booked/today": "today" },
    starts: ["gate"],
  }
  it("the fewest screen changes from the journey's first screen to its last, over any journey's transitions", () => {
    expect(fewestSteps(graph, plan)).toEqual({ own: 3, fewest: 2, route: ["GATE", "FIND", "TODAY"] })
    expect(fewestSteps(graph, booked)).toEqual({ own: 2, fewest: 2, route: ["GATE", "FIND", "TODAY"] })
  })
  it("screens other journeys pass through too", () => {
    expect(sharedScreens(graph, plan)).toEqual([
      { screen: "GATE", flows: ["booked"] },
      { screen: "TODAY", flows: ["booked"] },
    ])
  })
})
