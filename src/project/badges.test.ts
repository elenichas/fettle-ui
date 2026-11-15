import { describe, expect, it } from "vitest"
import { badgesFor, issueBadges, stateBadge } from "./badges"

const a11y = (t: string, level: "issue" | "warn" = "issue") => ({ level, text: `Accessibility: ${t}` })
const lint = { level: "warn" as const, text: 'Lint: "text-[15px]" hardcodes an off-token value.', check: "lint-no-arbitrary-values" }

describe("badges", () => {
  it("counts accessibility (failing and by eye) in red and lint in blue, in few words", () => {
    expect(issueBadges([a11y("Text contrast 4.2:1 on text “A”"), a11y("Font 11px on text “A”", "warn"), lint]).map((b) => [b.tone, b.text])).toEqual([
      ["red", "2 a11y"],
      ["blue", "1 lint"],
    ])
  })
  it("says Broken when it does not render", () => {
    expect(issueBadges([a11y("Renders TypeError on this preview")])[0]).toMatchObject({ tone: "red", text: "Broken" })
  })
  it("shows every badge that applies, side by side", () => {
    const text = (...a: Parameters<typeof badgesFor>) => badgesFor(...a).map((b) => b.text)
    expect(text("approved", undefined, [], true)).toEqual(["Approved", "No issues"])
    expect(text("fix-drafted", undefined, [lint], true)).toEqual(["Draft", "1 lint"])
    expect(text("fix-drafted", undefined, [], false)).toEqual(["Draft", "Not checked"])
    expect(text("ok", undefined, [], true)).toEqual(["No issues"])
    expect(text("unseen", undefined, [lint], false)).toEqual(["Not checked", "1 lint"])
  })
  it("gives each status one short state, or none when the issues say it", () => {
    expect(stateBadge("ok")).toMatchObject({ tone: "green", text: "No issues" })
    expect(stateBadge("fix-drafted")).toMatchObject({ tone: "purple", text: "Draft" })
    expect(stateBadge("in-branch")).toMatchObject({ tone: "purple", text: "In branch" })
    expect(stateBadge("unseen")).toMatchObject({ tone: "grey", text: "Not checked" })
    expect(stateBadge("needs-fix")).toBeNull()
    expect(stateBadge("needs-fix", { status: "merge", note: "Button" })).toMatchObject({ tone: "purple", text: "Merge" })
  })
})
