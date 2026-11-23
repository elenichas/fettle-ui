import { describe, expect, it } from "vitest"
import { askFor } from "./agent-panel"
import { ISSUES } from "../fixes/issues"
import type { Note } from "../model/types"

describe("the request Checks puts in the agent's box", () => {
  it("reads well for every kind the spec gives the agent: the kind as a label, its findings listed", () => {
    for (const t of ISSUES.filter((x) => x.spec.actions.some((a) => a.action === "agent") && x.id !== "other")) {
      const ex = t.spec.examples?.[0] as Note | undefined
      const note: Note = ex ?? { level: "warn", text: `${t.title} here`, check: t.id }
      const ask = askFor(t.id, [note].filter((n) => t.match(n)), "Card")
      expect(ask).toMatch(new RegExp(`^Fix (this finding|these findings) on Card \\(${t.title.replace(/[()]/g, ".")}`))
      expect(ask).toMatch(/theme's tokens and the library's components/)
    }
  })
  it("lists at most four, and asks about notes with no automatic fix rather than ordering a fix", () => {
    const notes: Note[] = Array.from({ length: 6 }, (_, i) => ({ level: "warn", text: `Accessibility: Something odd ${i}` }))
    const ask = askFor("other", notes, "Card")
    expect(ask).toMatch(/^These notes on Card have no automatic fix:/)
    expect(ask).toMatch(/and 2 more/)
    expect(ask).toMatch(/Is it a real problem\?/)
    expect(ask).not.toMatch(/Accessibility: /)
  })
})
