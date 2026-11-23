import { describe, expect, it } from "vitest"
import { markedBy, markedWords } from "./mark-finding"

describe("what pointing at a finding marks (decided from the finding alone)", () => {
  it("reads the live checks' words: a named element, a group, a size, an unnamed control", () => {
    expect(markedBy({ level: "issue", text: "Accessibility: Text contrast 3.1:1 on text “Total”" })).toEqual({ by: "live-name", role: "text", name: "Total", ratio: "3.1" })
    expect(markedBy({ level: "issue", text: "Accessibility: Keyboard 3 Tab stops on radio group “Guests”" })).toEqual({ by: "live-group", role: "radio group", name: "Guests" })
    expect(markedBy({ level: "issue", text: "Accessibility: Target size 32×32px on button" })).toEqual({ by: "live-size", width: 32, height: 32 })
    expect(markedBy({ level: "issue", text: "Accessibility: Accessible name missing on button" })).toEqual({ by: "live-unnamed" })
  })
  it("reads the linter's quoted class and the theme's values", () => {
    expect(markedBy({ level: "warn", check: "lint-no-raw-colors", text: 'Lint: "bg-blue-500" hardcodes a color.' })).toEqual({ by: "classes", classes: ["bg-blue-500"], from: "lint" })
    expect(markedBy({ level: "warn", check: "theme-radii", text: "", items: [{ value: "rounded-[5px]", count: 1, files: [] }] })).toEqual({ by: "theme-value", value: "rounded-[5px]" })
  })
  it("says so when the finding names no element, and that axe-core's name one", () => {
    expect(markedWords({ level: "warn", text: "2 hard-coded colours (#fff, #000) instead of brand tokens." })).toMatch(/^nothing/)
    expect(markedWords({ level: "issue", rule: "axe/listitem", text: "Accessibility: List item outside a list <li> on li" })).toMatch(/^the element axe-core names/)
  })
})
