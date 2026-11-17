import { describe, expect, it } from "vitest"
import { issueTitle } from "./audit"
import { withOtherWidths, type A11yResult } from "../../frames/project-frame"

describe("issue titles say the problem, for people", () => {
  it("names the problem, then the component", () => {
    expect(issueTitle("Target size", "Button", "button")).toBe("Tap target too small: Button")
    expect(issueTitle("Text contrast", "Card", "card")).toBe("Text contrast too low: Card")
  })
  it("a component that throws reads as not rendering", () => {
    expect(issueTitle("Renders", "StatusPill", "status-pill")).toBe("StatusPill doesn't render")
  })
  it("a group of hand-written buttons is named by where they are", () => {
    expect(issueTitle("Target size", "Others · 6 hand-written, 5 looks", "buttons~others")).toBe("Tap target too small: hand-written buttons (Others)")
  })
  it("a group's own consolidation issue does not repeat itself", () => {
    expect(issueTitle("Hand-written buttons", "Others · 6 hand-written, 5 looks", "buttons~others")).toBe("Hand-written buttons to consolidate (Others)")
  })
  it("an unknown check keeps its own name", () => {
    expect(issueTitle("Hand-written buttons", "Nav", "nav")).toBe("Hand-written buttons: Nav")
  })
})

describe("a frame's result keeps what other widths found until the server merges them", () => {
  const fail = (viewport: string) => ({ what: "button “Buy”", check: "Target size", value: "20×20px", level: "fail", viewport })
  const phone: A11yResult = { issues: 1, warnings: 0, findings: [fail("Phone")], viewports: ["Phone"] }
  it("a desktop pass does not hide the phone failure", () => {
    const r = withOtherWidths(phone, { issues: 0, warnings: 0, findings: [], viewports: ["Desktop"] })
    expect(r.issues).toBe(1)
    expect(r.viewports?.sort()).toEqual(["Desktop", "Phone"])
  })
  it("a new measurement at the same width replaces the old one", () => {
    const r = withOtherWidths(phone, { issues: 0, warnings: 0, findings: [], viewports: ["Phone"] })
    expect(r.issues).toBe(0)
  })
  it("with nothing before, it is the frame's own result", () => {
    const next: A11yResult = { issues: 0, warnings: 0, findings: [] }
    expect(withOtherWidths(undefined, next)).toBe(next)
  })
})
