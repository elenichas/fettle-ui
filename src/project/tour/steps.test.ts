import { describe, expect, it } from "vitest"
import { placeCard, tourSteps } from "./steps"
import { canResume, readTour } from "./tour-store"

describe("the tour's stops", () => {
  it("skip the stops about journeys when the project has no traced flows", () => {
    const withFlows = tourSteps({ hasFlows: true }).map((s) => s.id)
    const without = tourSteps({ hasFlows: false }).map((s) => s.id)
    expect(withFlows).toContain("journeys")
    expect(without).not.toContain("journeys")
    expect(without).not.toContain("journey-key")
    expect(without).not.toContain("journeys-measured")
    expect(without).toContain("studies")
    expect(without.length).toBe(withFlows.length - 3)
  })
  it("start with the welcome and end on how to take it again", () => {
    const s = tourSteps({ hasFlows: true })
    expect(s[0].id).toBe("welcome")
    expect(s.at(-1)?.id).toBe("done")
    expect(new Set(s.map((x) => x.id)).size).toBe(s.length)
  })
  it("say which stop uses AI", () => {
    const ai = tourSteps({ hasFlows: true }).filter((s) => s.ai).map((s) => s.id)
    expect(ai).toEqual(["studies"])
  })
})

describe("where the card goes", () => {
  const card = { w: 300, h: 150 }
  const view = { w: 1200, h: 800 }
  it("goes in the middle with nothing to point at", () => {
    expect(placeCard(null, card, view)).toEqual({ x: 450, y: 325, side: "centre" })
  })
  it("goes below a control in the toolbar, inside the window", () => {
    const p = placeCard({ x: 4, y: 10, w: 40, h: 32 }, card, view)
    expect(p).toEqual({ x: 16, y: 54, side: "below" })
  })
  it("goes above a control at the bottom", () => {
    expect(placeCard({ x: 500, y: 740, w: 200, h: 40 }, card, view)).toMatchObject({ y: 740 - 12 - 150, side: "above" })
  })
  it("goes beside a sidebar as tall as the window", () => {
    expect(placeCard({ x: 8, y: 8, w: 260, h: 784 }, card, view)).toMatchObject({ x: 280, side: "right" })
  })
  it("stays inside a phone-width window", () => {
    const p = placeCard({ x: 300, y: 10, w: 60, h: 30 }, { w: 343, h: 150 }, { w: 375, h: 700 })
    expect(p.x).toBe(16)
  })
})

describe("what the tour remembers", () => {
  it("starts fresh from nothing or from something it cannot read", () => {
    const fresh = { active: false, step: 0, finished: false, offered: false }
    expect(readTour(null)).toEqual(fresh)
    expect(readTour("not json")).toEqual(fresh)
    expect(readTour(JSON.stringify({ step: -3, active: "yes" }))).toEqual(fresh)
  })
  it("offers to resume only a tour stopped part-way", () => {
    expect(canResume(readTour(JSON.stringify({ step: 4 })))).toBe(true)
    expect(canResume(readTour(JSON.stringify({ step: 4, active: true })))).toBe(false)
    expect(canResume(readTour(JSON.stringify({ step: 0 })))).toBe(false)
    expect(canResume(readTour(JSON.stringify({ step: 4, finished: true })))).toBe(false)
  })
})
