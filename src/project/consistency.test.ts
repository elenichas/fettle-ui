import { describe, expect, it } from "vitest"
// @ts-expect-error: a plain .mjs module of the scanner
import { consistency } from "../../scripts/consistency.mjs"

type Deviation = { family: string; prop: string; value: string; majority: string; agree: number; of: number; file: string; line: number }
const at = (i: number, cls: string) => ({ file: `app/popups/${i}.tsx`, line: 10, cls })

describe("the consistency check", () => {
  it("finds the popup cards that have a border when most do not", () => {
    const cards = Array.from({ length: 10 }, (_, i) => at(i, i < 3 ? "bg-popover rounded-xl p-4 shadow-md border border-border" : "bg-popover rounded-xl p-6 shadow-md"))
    const { families, deviations } = consistency(cards, [])
    expect(families).toHaveLength(1)
    const d = deviations as Deviation[]
    expect(d).toHaveLength(3)
    expect(d.every((x) => x.prop === "border" && x.value === "border border-border" && x.majority === "no border" && x.agree === 7 && x.of === 10)).toBe(true)
  })
  it("leaves padding alone, and says nothing without a clear majority", () => {
    const cards = Array.from({ length: 6 }, (_, i) => at(i, `bg-card rounded-lg p-${i + 2} ${i % 2 ? "border" : ""}`))
    expect(consistency(cards, []).deviations).toEqual([])
  })
  it("finds uses of a library component that change its border", () => {
    const uses = Array.from({ length: 9 }, (_, i) => ({ file: `app/p${i}.tsx`, line: 3, component: "Card", cls: i < 2 ? "border-0 mb-4" : i < 5 ? "mb-8" : null }))
    const d = consistency([], uses).deviations as Deviation[]
    expect(d.map((x) => [x.file, x.value, x.majority])).toEqual([
      ["app/p0.tsx", "no border", "its own border"],
      ["app/p1.tsx", "no border", "its own border"],
    ])
  })
  it("ignores pills, hover states and transparent fills", () => {
    const pills = Array.from({ length: 5 }, (_, i) => at(i, `bg-muted rounded-full px-2 ${i ? "" : "border"}`))
    const hover = Array.from({ length: 4 }, (_, i) => at(i, `bg-card rounded-md ${i ? "" : "hover:border"}`))
    expect(consistency([...pills, ...hover], []).deviations).toEqual([])
  })
})

import { alignClasses, alignToFamilies } from "../../vite.autofix"
describe("aligning with the family (Autofix, policy consistency)", () => {
  it("swaps only the differing property's classes", () => {
    expect(alignClasses("bg-popover rounded-xl p-4 shadow-md border border-border hover:border-primary", "border", "no border")).toBe("bg-popover rounded-xl p-4 shadow-md hover:border-primary")
    expect(alignClasses("bg-card rounded-lg p-6", "border", "border border-border")).toBe("bg-card rounded-lg p-6 border border-border")
    expect(alignClasses("border-0 mb-4", "border", "its own border")).toBe("mb-4")
  })
  it("edits the class lists in a component's code and says what it did", () => {
    const code = `export function Popup() { return <div className="bg-popover rounded-xl p-4 border border-border">Hi</div> }`
    const r = alignToFamilies(code, [{ family: "f", label: "Surface bg-popover, rounded-xl", prop: "border", value: "border border-border", majority: "no border", agree: 7, of: 10, file: "a.tsx", line: 1, cls: "bg-popover rounded-xl p-4 border border-border" }])
    expect(r.code).toContain(`className="bg-popover rounded-xl p-4"`)
    expect(r.changes[0]).toMatchObject({ rule: "Consistency", policy: "consistency" })
  })
  it("aligns a class list that differs in two properties, both", () => {
    const cls = "mb-8 border-0 shadow-none"
    const base = { family: "component-Card", label: "Card uses", agree: 10, of: 12, file: "a.tsx", line: 1, cls, value: "" }
    const { code, changes } = alignToFamilies(`<Card className="${cls}" />`, [
      { ...base, prop: "border", majority: "its own border" },
      { ...base, prop: "shadow", majority: "its own shadow" },
    ])
    expect(code).toBe('<Card className="mb-8" />')
    expect(changes).toHaveLength(2)
  })
})
