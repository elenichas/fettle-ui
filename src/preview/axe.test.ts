import { describe, expect, it } from "vitest"
import type { AxeResults } from "axe-core"
import { OWNED, PAGE_RULES, axeOptions, severityOfImpact, toFindings } from "./axe"
import { ruleById } from "@/project/model/rules"

const result = (id: string, impact: "critical" | "serious" | "moderate" | "minor", target = `#${id}`) =>
  ({ id, impact, help: `help for ${id}`, nodes: [{ target: [target], impact }] }) as unknown as AxeResults["violations"][number]

describe("axe-core in the preview", () => {
  it("maps critical and serious to issues, moderate and minor to warnings, incomplete to check by eye", () => {
    expect(severityOfImpact("critical", false)).toBe("issue")
    expect(severityOfImpact("serious", false)).toBe("issue")
    expect(severityOfImpact("moderate", false)).toBe("warning")
    expect(severityOfImpact("minor", false)).toBe("warning")
    expect(severityOfImpact("serious", true)).toBe("eye")
  })
  it("runs page rules on screens only, and never the rules Fettle owns", () => {
    const component = axeOptions(false).rules!
    const screen = axeOptions(true).rules!
    for (const id of PAGE_RULES) expect(component[id]).toEqual({ enabled: false })
    expect(screen["region"]).toBeUndefined()
    for (const id of OWNED) {
      expect(component[id]).toEqual({ enabled: false })
      expect(screen[id]).toEqual({ enabled: false })
      // and the registry says who owns each
      expect(ruleById(`axe/${id}`)?.ownedBy).toBeTruthy()
    }
  })
  it("says a missing name the way Fettle's name check does, so the Name it fix applies", () => {
    const [f] = toFindings({ violations: [result("button-name", "critical")], incomplete: [] })
    expect(f).toMatchObject({ check: "Accessible name", value: "missing", level: "fail", rule: "axe/button-name", severity: "issue", target: "#button-name" })
  })
  it("names other rules by their registry label, and keeps axe's selector to find the element", () => {
    const [f] = toFindings({ violations: [], incomplete: [result("aria-valid-attr-value", "serious")] })
    expect(f).toMatchObject({ check: "Invalid ARIA attribute value", level: "warn", severity: "eye", rule: "axe/aria-valid-attr-value", target: "#aria-valid-attr-value" })
  })
  it("drops a rule Fettle owns even if axe reports it", () => {
    expect(toFindings({ violations: [result("color-contrast", "serious")], incomplete: [] })).toEqual([])
  })
})
