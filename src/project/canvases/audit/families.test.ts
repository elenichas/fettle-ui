import { describe, expect, it } from "vitest"
import { choiceBrief, familyCheck, familyKey, familyOfCheck, toAlign, type FamilyChoices } from "./families"
import { problemsOf } from "../../model/store-schema"

const d = (family: string, prop: string) => ({ family, prop })
const popup = d("surface bg-popover rounded-xl", "border")
const card = d("component Card", "border")

describe("decisions per consistency family", () => {
  it("keys a family and its property, and reads it back from the check", () => {
    expect(familyKey(popup)).toBe("surface-bg-popover-rounded-xl-border")
    expect(familyOfCheck(familyCheck(familyKey(popup)))).toBe(familyKey(popup))
    expect(familyOfCheck("lint-no-raw-colors")).toBeUndefined()
  })
  it("a family's decision wins over the policy; the rest follow the policy", () => {
    const at = "2026-11-15T00:00:00Z"
    const choices: FamilyChoices = { [familyKey(popup)]: { choice: "align", at }, [familyKey(card)]: { choice: "keep", note: "marketing cards", at } }
    const other = d("surface bg-card rounded-lg", "shadow")
    expect(toAlign([popup, card, other], choices, "majority")).toEqual([popup, other])
    expect(toAlign([popup, card, other], choices, "keep")).toEqual([popup])
    expect(toAlign([popup, card, other], {}, "keep")).toEqual([])
    expect(toAlign([popup, card, other], { [familyKey(popup)]: { choice: "variant", variant: "bordered", at } }, "majority")).toEqual([card, other])
  })
  it("says what the decision means for the fix", () => {
    expect(choiceBrief({ choice: "variant", variant: "bordered", at: "" }, "Surface bg-popover, rounded-xl")).toMatch(/named variant "bordered"/)
    expect(choiceBrief({ choice: "keep", note: "on purpose", at: "" }, "x")).toMatch(/intended: on purpose/)
  })
  it("the store refuses a bad decision", () => {
    expect(problemsOf("families", { a: { choice: "align", at: "now" } })).toEqual([])
    expect(problemsOf("families", { a: { choice: "merge", at: "now" } })).toHaveLength(1)
  })
})
