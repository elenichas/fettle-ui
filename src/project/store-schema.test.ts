import { describe, expect, it } from "vitest"
import { applyOps, diffOps, problemsOf } from "./store-schema"

describe("review state: changes per record (F05)", () => {
  it("two people changing different records from the same snapshot both keep their change", () => {
    const base = {}
    const a = diffOps(base, { "card.contrast": { state: "filed", url: "https://x/1", at: "t" } })
    const b = diffOps(base, { "nav.target": { state: "intentional", note: "fine", at: "t" } })
    const saved = applyOps(applyOps(base, a), b) as Record<string, unknown>
    expect(Object.keys(saved).sort()).toEqual(["card.contrast", "nav.target"])
  })
  it("works a level down: settling different findings of the same component", () => {
    const base = { card: { x: { state: "accepted", note: "a", at: "t" } } }
    const a = diffOps(base, { card: { ...base.card, y: { state: "checked", note: "b", at: "t" } } })
    const b = diffOps(base, { card: { ...base.card, z: { state: "checked", note: "c", at: "t" } } })
    const saved = applyOps(applyOps(base, a), b) as { card: Record<string, unknown> }
    expect(Object.keys(saved.card).sort()).toEqual(["x", "y", "z"])
  })
  it("two people settling different findings of a component nobody had settled both keep theirs (R02)", () => {
    const base = {}
    const a = diffOps(base, { alpha: { first: { state: "accepted", note: "a", at: "t" } } })
    const b = diffOps(base, { alpha: { second: { state: "accepted", note: "b", at: "t" } } })
    const saved = applyOps(applyOps(base, a), b) as { alpha: Record<string, unknown> }
    expect(Object.keys(saved.alpha).sort()).toEqual(["first", "second"])
  })
  it("removes a record, and a record left empty", () => {
    const base = { card: { x: { state: "accepted", note: "a", at: "t" } }, nav: { y: { state: "accepted", note: "b", at: "t" } } }
    const saved = applyOps(base, diffOps(base, { nav: base.nav })) as Record<string, unknown>
    expect(saved).toEqual({ nav: base.nav })
  })
})

describe("review state: shapes (F06)", () => {
  it("refuses a disposition that is not one", () => {
    expect(problemsOf("dispositions", { broken: null }).length).toBeGreaterThan(0)
    expect(problemsOf("dispositions", { card: { x: { state: "maybe", note: "" } } })[0]).toMatch(/state/)
    expect(problemsOf("dispositions", { card: { x: { state: "accepted", note: "ok", at: "t" } } })).toEqual([])
  })
  it("checks decisions, triage and policies, and lets unknown keys be any object", () => {
    expect(problemsOf("decisions", { card: { status: "explode" } }).length).toBe(1)
    expect(problemsOf("triage", { a: { state: "filed", url: "https://x", at: "t" } })).toEqual([])
    expect(problemsOf("policies", { "touch-target": 44 }).length).toBe(1)
    expect(problemsOf("consolidation", { anything: true })).toEqual([])
    expect(problemsOf("consolidation", 3).length).toBe(1)
  })
})
