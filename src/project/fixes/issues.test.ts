import { describe, expect, it } from "vitest"
import { ISSUES, buttonsFor, issueOf } from "./issues"

const type = (id: string) => ISSUES.find((t) => t.id === id)!

describe("the buttons a group of findings gets (specs/fixes.json)", () => {
  it("Autofix when the rules can act; when they cannot, the agent, with Edit beside it for one small visual change", () => {
    expect(buttonsFor(type("contrast"), true)).toEqual(["autofix"])
    expect(buttonsFor(type("contrast"), false)).toEqual(["agent", "edit"])
    expect(buttonsFor(type("media"), false)).toEqual(["agent"])
  })
  it("the agent for a kind with no Autofix, beside a person's own tool where there is one", () => {
    expect(buttonsFor(type("axe"), true)).toEqual(["agent"])
    expect(buttonsFor(type("names"), true)).toEqual(["name", "agent"])
    expect(buttonsFor(type("photo"), true)).toEqual(["check-by-eye"])
    expect(buttonsFor(type("photo"), false)).toEqual(["agent", "edit"])
  })
  it("a finding no kind takes asks the agent: No automatic fix is for nothing the agent can attempt", () => {
    const n = { level: "warn" as const, text: "The price is computed in two places." }
    expect(issueOf(n)).toBeNull()
    expect(buttonsFor(null, true)).toEqual(["agent"])
    for (const t of ISSUES) for (const can of [true, false]) expect(buttonsFor(t, can), `${t.id} ${can}`).not.toContain("other")
  })
})
