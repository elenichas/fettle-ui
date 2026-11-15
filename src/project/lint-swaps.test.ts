import { describe, expect, it } from "vitest"
import { lintSwaps } from "../../vite.autofix"

const f = (message: string) => ({ file: "a.tsx", line: 1, rule: "no-arbitrary-values", message })

describe("lintSwaps", () => {
  it("swaps a same-value class wherever it is a whole class", () => {
    const r = lintSwaps(`<p className="text-[14px] md:text-[14px] font-medium" /><p className="x-text-[14px]" />`, [f('"text-[14px]" hardcodes an off-token value. Use "text-sm" instead (same value, on the scale).')])
    expect(r.code).toBe(`<p className="text-sm md:text-sm font-medium" /><p className="x-text-[14px]" />`)
    expect(r.changes).toHaveLength(1)
  })
  it("snaps to the nearer step, the larger on a tie, and only under snap", () => {
    const near = [f('"text-[15px]" hardcodes an off-token value. Nearest on the scale: text-sm (14px), text-base (16px).'), f('"text-[13px]" hardcodes an off-token value. Nearest on the scale: text-xs (12px), text-sm (14px).'), f('"text-[13.5px]" hardcodes an off-token value. Nearest on the scale: text-sm (14px), text-xs (12px).')]
    expect(lintSwaps(`"text-[15px] text-[13px] text-[13.5px]"`, near).code).toBe(`"text-base text-sm text-sm"`)
    expect(lintSwaps(`"text-[15px]"`, near, { "type-size": "keep" }).changes).toHaveLength(0)
  })
  it("leaves values with no step alone", () => {
    expect(lintSwaps(`"z-[var(--z-nav)]"`, [f('"z-[var(--z-nav)]" hardcodes an off-token value. Use a theme token or scale value instead.')]).changes).toHaveLength(0)
  })
})
