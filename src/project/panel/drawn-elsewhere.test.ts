import { describe, expect, it } from "vitest"
import { drawnElsewhere } from "./fix-remaining"
import type { Entry, Note } from "../model/types"

const note = (text: string): Note => ({ level: "issue", text })
const findings = [
  { check: "List item outside a list", value: "1", what: "li “Today”", owner: { name: "TabBar" } },
  { check: "Text contrast", value: "3.1:1", what: "text “Note”", owner: { name: "JournalEntry" } },
]
const notes = [note("Accessibility: List item outside a list 1 on li “Today”"), note("Accessibility: Text contrast 3.1:1 on text “Note”"), note("Lint: \"text-[13px]\" hardcodes an off-token value.")]

describe("what another component draws is counted on it", () => {
  it("leaves a live finding on an element TabBar draws out of JournalEntry's count", () => {
    const { mine, theirs } = drawnElsewhere(notes, { entry: { id: "journal", title: "JournalEntry" } as Entry, findings, owners: { TabBar: {}, JournalEntry: {} } })
    expect(mine.map((n) => n.text)).toEqual([notes[1].text, notes[2].text])
    expect(theirs.map((n) => n.owner)).toEqual(["TabBar"])
  })
  it("keeps it when the owner is not on the canvas, and on a screen, which counts all it shows", () => {
    expect(drawnElsewhere(notes, { entry: { id: "j", title: "JournalEntry" } as Entry, findings, owners: { JournalEntry: {} } }).mine).toHaveLength(3)
    expect(drawnElsewhere(notes, { entry: { id: "s", title: "Today", pageFile: "src/today.tsx" } as Entry, findings, owners: { TabBar: {} } }).mine).toHaveLength(3)
  })
})
