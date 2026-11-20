import { describe, expect, it } from "vitest"
import { badgesFor, issueBadges, stateBadge } from "./badges"

const a11y = (t: string, level: "issue" | "warn" = "issue") => ({ level, text: `Accessibility: ${t}` })
const lint = { level: "warn" as const, text: 'Lint: "text-[15px]" hardcodes an off-token value.', check: "lint-no-arbitrary-values" }

describe("badges", () => {
  it("counts everything open in each group, whatever found it, as the panel does: red when any is an issue", () => {
    const axe = { level: "issue" as const, text: "Accessibility: Field has no label (axe) on input", rule: "axe/label", severity: "issue" as const }
    const badges = issueBadges([a11y("Text contrast 4.2:1 on text “A”"), axe, a11y("Font 11px on text “A”", "warn"), lint])
    expect(badges.map((b) => [b.tone, b.text])).toEqual([
      ["red", "3 a11y"],
      ["blue", "1 design"],
    ])
    // the hover splits it
    expect(badges[0].hint).toContain("2 issues, 1 warning")
  })
  it("shows a group with only warnings or things to check by eye in amber, with how many", () => {
    expect(issueBadges([a11y("Text contrast 2.1:1 on text “Over a photo”", "warn")]).map((b) => [b.tone, b.text])).toEqual([["amber", "1 a11y"]])
  })
  it("says Broken when it does not render", () => {
    expect(issueBadges([a11y("Renders TypeError on this preview")])[0]).toMatchObject({ tone: "red", text: "Broken" })
  })
  it("shows every badge that applies, side by side", () => {
    const text = (...a: Parameters<typeof badgesFor>) => badgesFor(...a).map((b) => b.text)
    expect(text("changed", undefined, [], true)).toEqual(["Changed", "No issues"])
    expect(text("changed", undefined, [lint], true)).toEqual(["Changed", "1 design"])
    expect(text("changed", undefined, [], false)).toEqual(["Changed", "Not checked"])
    expect(text("ok", undefined, [], true)).toEqual(["No issues"])
    expect(text("unseen", undefined, [lint], false)).toEqual(["Not checked", "1 design"])
  })
  it("gives each status one short state, or none when the issues say it", () => {
    expect(stateBadge("ok")).toMatchObject({ tone: "green", text: "No issues" })
    expect(stateBadge("changed")).toMatchObject({ tone: "purple", text: "Changed" })
    expect(stateBadge("in-branch")).toMatchObject({ tone: "purple", text: "Sent" })
    expect(stateBadge("unseen")).toMatchObject({ tone: "grey", text: "Not checked" })
    expect(stateBadge("needs-fix")).toBeNull()
    expect(stateBadge("needs-fix", { status: "merge", note: "Button" })).toMatchObject({ tone: "purple", text: "Merge" })
  })
})
