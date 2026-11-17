import { describe, expect, it } from "vitest"
import { hasLint, idiomCount, isIdiom, lintNotes, type ScanLint } from "./lint"

const arbitrary = (message: string) => ({ file: "a.tsx", line: 1, column: 1, rule: "no-arbitrary-values", message })

describe("lint idioms", () => {
  const none = (cls: string) => arbitrary(`"${cls}" hardcodes an off-token value. Use a theme token or scale value instead.`)
  it("does not report a value that has no scale to move to", () => {
    for (const cls of ["z-[var(--z-sheet)]", "max-h-[90svh]", "pb-[max(env(safe-area-inset-bottom),16px)]", "transition-[background-color,color]", "active:scale-[0.98]", "min-h-[100svh]", "w-[calc(100%-2rem)]"]) expect(isIdiom(none(cls)), cls).toBe(true)
  })
  it("still reports one-off sizes, with or without a suggestion", () => {
    expect(isIdiom(none("backdrop-blur-[2px]"))).toBe(false)
    expect(isIdiom(arbitrary('"text-[15px]" hardcodes an off-token value. Nearest on the scale: text-sm (14px), text-base (16px).'))).toBe(false)
    expect(isIdiom(arbitrary('"max-w-[440px]" hardcodes an off-token value. Use "max-w-110" instead (same value, on the scale).'))).toBe(false)
  })
  it("keeps the count honest, and shows findings kept from an older scan", () => {
    const lint: ScanLint = { ran: false, tool: "@shadcn/lint", reason: "not installed (npm run setup:ui-lint)", stale: { commit: "abc1234" }, findings: [none("z-[var(--z-sheet)]"), none("backdrop-blur-[2px]")] }
    expect(idiomCount(lint)).toBe(1)
    expect(hasLint(lint)).toBe(true)
    expect(lintNotes(lint, [{ file: "a.tsx", line: 1 }], "a.tsx:1")).toHaveLength(1)
    expect(hasLint({ ...lint, stale: undefined, findings: [] })).toBe(false)
  })
})
