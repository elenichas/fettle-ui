import { describe, expect, it } from "vitest"
import { dispositionFor, lookupDisposition, measuredOf, settledOf, type Disposition } from "./decisions"

const accepted = (measured?: number): Disposition => ({ state: "accepted", note: "brand colour", at: "t", ...(measured !== undefined ? { measured } : {}) })

describe("settled findings are scoped to their owner (F04)", () => {
  // Alpha and Beta each have a "Save" button that fails contrast; Alpha's was accepted
  const map = { alpha: { "Text contrast on button “Save”": accepted(3.1) }, "*@Alpha": { "Text contrast on button “Save”": accepted(3.1) } }
  it("accepting Alpha's Save button does not accept Beta's", () => {
    expect(lookupDisposition(map, "alpha", "Accessibility: Text contrast 3.1:1 on button “Save”", "Alpha")).toBeDefined()
    expect(lookupDisposition(map, "beta", "Accessibility: Text contrast 1.2:1 on button “Save”", "Beta")).toBeUndefined()
  })
  it("is shared with every screen that shows the same owner", () => {
    expect(lookupDisposition(map, "booking/review", "Accessibility: Text contrast 3.1:1 on button “Save”", "Alpha")).toBeDefined()
  })
  it("a clearly worse result reopens it; a small drift does not", () => {
    expect(lookupDisposition(map, "alpha", "Accessibility: Text contrast 3.0:1 on button “Save”", "Alpha")).toBeDefined()
    expect(lookupDisposition(map, "alpha", "Accessibility: Text contrast 2.1:1 on button “Save”", "Alpha")).toBeUndefined()
  })
  it("reads target sizes by their smaller side", () => {
    expect(measuredOf("Accessibility: Target size 20×32px on button “x”")).toBe(20)
    const t = { e: { "Target size on button “x”": accepted(20) } }
    expect(lookupDisposition(t, "e", "Accessibility: Target size 14×32px on button “x”")).toBeUndefined()
    expect(lookupDisposition(t, "e", "Accessibility: Target size 19×32px on button “x”")).toBeDefined()
  })
  it("review notes stay with their entry", () => {
    const notes = { card: { "Uses none of the theme's tokens": accepted() } }
    expect(lookupDisposition(notes, "card", "Uses none of the theme's tokens")).toBeDefined()
    expect(lookupDisposition(notes, "other", "Uses none of the theme's tokens", "Card")).toBeUndefined()
  })
})

import { ownerIn } from "./decisions"
describe("whose finding it is", () => {
  it("matches a finding however the canvas words it (a width after it, a drifting number)", () => {
    const findings = [{ check: "Text contrast", value: "3.34:1", what: "text “202 days to Milos”", owner: { name: "BeforeStay" } }]
    expect(ownerIn(findings, "Accessibility: Text contrast 3.34:1 on text “209 days to Milos” (Phone)", "TodayTab")).toBe("BeforeStay")
    expect(ownerIn(findings, "Accessibility: Target size 20×20px on button “x”", "TodayTab")).toBe("TodayTab")
  })
})

describe("settled, as everywhere", () => {
  it("reads records saved before reasons existed", () => {
    expect(settledOf({ state: "accepted", note: "brand", at: "t" })).toEqual({ reason: "intentional", note: "brand", at: "t" })
    expect(settledOf({ state: "checked", note: "", at: "t" })).toEqual({ reason: "not-real", at: "t" })
    expect(settledOf({ state: "not-an-issue", note: "placeholder", at: "t" }).reason).toBe("not-real")
  })
  it("saves the reason with the state older readers know", () => {
    expect(dispositionFor("filed", "", "https://x/1")).toEqual({ state: "accepted", reason: "filed", note: "", url: "https://x/1" })
    expect(settledOf({ ...dispositionFor("filed", "", "https://x/1"), at: "t" })).toEqual({ reason: "filed", url: "https://x/1", at: "t" })
    expect(dispositionFor("not-real", "fine").state).toBe("not-an-issue")
  })
})

describe("settling a finding read from the code", () => {
  const d = { state: "accepted", note: "fine", at: "2026-11-21T00:00:00.000Z" } as unknown as Disposition
  const a = "Off the theme: text size text-[15px] is not on the theme's type scale (its nearest step is text-base)."
  const b = "Off the theme: text size text-[16px] is not on the theme's type scale (its nearest step is text-base)."
  it("settles that one only, not another that differs in a number", () => {
    const map = { counter: { [a]: d } }
    expect(lookupDisposition(map, "counter", a)).toBe(d)
    expect(lookupDisposition(map, "counter", b)).toBeUndefined()
  })
  it("still reads a settlement saved before code findings kept their numbers", () => {
    const map = { counter: { "Off the theme: text size text-[#px] is not on the theme's type scale (its nearest step is text-base).": d } }
    expect(lookupDisposition(map, "counter", a)).toBe(d)
  })
})
