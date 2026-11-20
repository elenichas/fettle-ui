import { describe, expect, it } from "vitest"
import { familyText } from "./family-text"

describe("a family finding in plain words", () => {
  it("says a component's own look is the component's, not a riddle", () => {
    expect(familyText("Consistency: Card uses: this one has border border-border for its border; 4 of 6 have its own border.")).toBe(
      "This Card has “border border-border” for its border, but 4 of the 6 Cards in the app keep the Card's own border and add no border classes.",
    )
    expect(familyText("Consistency: Card uses: this one has its own shadow for its shadow; 5 of 6 have shadow-md.")).toBe("This Card keeps the Card's own shadow, but 5 of the 6 Cards in the app use “shadow-md”.")
  })
  it("says a surface family the same way, and leaves anything else as it is", () => {
    expect(familyText("Consistency: Surface bg-popover, rounded-xl: this one has border border-border for its border; 7 of 10 have no border.")).toBe(
      "Surface bg-popover, rounded-xl: this one has “border border-border” for its border, but 7 of the 10 like it have “no border”.",
    )
    expect(familyText("Consistency: something else")).toBe("something else")
  })
})
