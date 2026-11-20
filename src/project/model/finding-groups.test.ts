import { describe, expect, it } from "vitest"
import { RULES, ruleById } from "./rules"
import { countGroups, dropOwned, groupOf, refLabel, ruleIdOf, ruleOf, severityOf } from "./finding-groups"
import type { Note } from "./types"

const live = (t: string, level: "issue" | "warn" = "issue", extra: Partial<Note> = {}): Note => ({ level, text: `Accessibility: ${t}`, ...extra })

describe("rule registry", () => {
  it("has one rule per id, each with a group, a source and a ref", () => {
    const ids = RULES.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const r of RULES) {
      expect(r.id.startsWith(`${r.source}/`)).toBe(true)
      expect(["broken", "a11y", "design", "logic"]).toContain(r.group)
    }
  })
  it("explains every rule a component or a study can show, in plain words: why it matters and how to fix it", () => {
    const missing = RULES.filter((r) => r.group !== "logic" || r.source === "study").filter((r) => !r.why || !r.fix).map((r) => r.id)
    expect(missing).toEqual([])
  })
  it("points every owner at a rule it knows", () => {
    for (const r of RULES.filter((x) => x.ownedBy)) expect(ruleById(r.ownedBy), `${r.id} → ${r.ownedBy}`).toBeDefined()
  })
})

describe("which rule a note is", () => {
  it("reads the live checks by their label, and the rule they say when they say one", () => {
    expect(ruleIdOf(live("Text contrast 3.1:1 on text “A”"))).toBe("fettle/contrast")
    expect(ruleIdOf(live("Keyboard 3 Tab stops on radio group “Rooms”"))).toBe("fettle/roving")
    expect(ruleIdOf(live("Keyboard scrolls but can't be reached on scrolling area “Tags”"))).toBe("fettle/scroll-focus")
    expect(ruleIdOf(live("Renders TypeError on this preview"))).toBe("fettle/renders")
    expect(ruleIdOf(live("Field has no label on input", "issue", { rule: "axe/label" }))).toBe("axe/label")
  })
  it("reads the scan's notes, the linter and the theme by their check or their words", () => {
    expect(ruleIdOf({ level: "warn", text: 'Lint: "text-[15px]" …', check: "lint-no-arbitrary-values" })).toBe("shadcn-lint/no-arbitrary-values")
    expect(ruleIdOf({ level: "warn", text: "Consistency: …", check: "consistency-card-border" })).toBe("fettle/consistency")
    expect(ruleIdOf({ level: "warn", text: "Corner radii off the theme's radius scale", check: "theme-radii" })).toBe("fettle/theme-radii")
    expect(ruleIdOf({ level: "issue", text: "2 images without alt text." })).toBe("fettle/img-alt")
    expect(ruleIdOf({ level: "issue", text: "No disabled state: it only fades." })).toBe("fettle/missing-states")
    expect(ruleIdOf({ level: "warn", text: "Something else entirely." })).toBe("fettle/review")
  })
  it("sorts into broken, a11y and design; info is not a finding", () => {
    expect(groupOf(live("Renders TypeError on this preview"))).toBe("broken")
    expect(groupOf(live("Target size 24×24px on button “+”"))).toBe("a11y")
    expect(groupOf(live("Font 11px · 400 on text “A”", "warn"))).toBe("a11y")
    expect(groupOf({ level: "issue", text: "Text at 11px, under the 12px minimum for readability." })).toBe("a11y")
    expect(groupOf({ level: "warn", text: "Duplicate of Card with the same props." })).toBe("design")
    expect(groupOf({ level: "warn", text: "No loading state." })).toBe("design")
    expect(groupOf({ level: "info", text: "Sample data was made up." })).toBe("info")
  })
  it("says what each is measured against", () => {
    expect(refLabel(ruleOf(live("Text contrast 3.1:1 on text “A”")))).toBe("WCAG 1.4.3 AA")
    expect(refLabel(ruleOf(live("Font 11px on text “A”", "warn")))).toBe("best practice")
    expect(refLabel(ruleOf({ level: "warn", text: "", check: "theme-radii" }))).toBe("theme")
  })
})

describe("severity", () => {
  it("maps a failed live check to an issue, a live estimate to check by eye, the minimum text size to a warning", () => {
    expect(severityOf(live("Text contrast 3.1:1 on text “A”"))).toBe("issue")
    expect(severityOf(live("Text contrast 3.1:1 on text “A”", "warn"))).toBe("eye")
    expect(severityOf(live("Font 11px on text “A”", "warn"))).toBe("warning")
  })
  it("keeps what the source says (axe's impact)", () => {
    expect(severityOf(live("Heading levels skip on h3", "warn", { rule: "axe/heading-order", severity: "warning" }))).toBe("warning")
  })
  it("counts a code note Autofix fixes as an issue, others as warnings", () => {
    expect(severityOf({ level: "warn", text: "", check: "lint-no-arbitrary-values" })).toBe("issue")
    expect(severityOf({ level: "warn", text: "Imports nothing from the component library." })).toBe("warning")
  })
})

describe("nothing is counted twice", () => {
  const alt: Note = { level: "issue", text: "1 image without alt text." }
  const axeAlt = live("Image without alt text on img", "issue", { rule: "axe/image-alt" })
  it("drops the scan's note once its owner found it, or once the live checks ran", () => {
    expect(dropOwned([alt, axeAlt], true)).toEqual([axeAlt])
    expect(dropOwned([alt], true)).toEqual([])
    // not rendered (no live checks): the scan's note is all there is
    expect(dropOwned([alt], false)).toEqual([alt])
  })
  it("keeps a code note whose owner did not find the same thing", () => {
    const inline: Note = { level: "warn", text: "2 inline style objects: styling the scanner and theme cannot see." }
    expect(dropOwned([inline], true)).toEqual([inline])
    expect(dropOwned([inline, { level: "warn", text: "Lint: Inline style sets color", check: "lint-no-inline-styles" }], true)).toHaveLength(1)
  })
  it("counts each group by severity, the theme's notes by place", () => {
    const theme: Note = { level: "warn", text: "Corner radii off the theme's radius scale", check: "theme-radii", items: [{ count: 2 }, { count: 1 }] as Note["items"] }
    expect(countGroups([live("Text contrast 3:1 on text “A”"), live("Text contrast 3:1 on text “B”", "warn"), theme])).toEqual([
      { group: "a11y", n: 2, issue: 1, warning: 0, eye: 1, decide: 0 },
      { group: "design", n: 3, issue: 3, warning: 0, eye: 0, decide: 0 },
    ])
  })
})

describe("one finding per element", () => {
  it("counts the same check on the same element once, whatever its value in each sample state", async () => {
    const { openFindings } = await import("./review-model")
    const f = (value: string, what: string) => ({ check: "Keyboard", value, what, level: "fail" as const, viewport: "Frame" })
    const notes = openFindings({ entry: { findings: [] } as never, result: { findings: [f("3 Tab stops", "radio group “Room type”"), f("2 Tab stops", "radio group “Room type”"), f("2 Tab stops", "radio group “Size”")] } as never })
    expect(notes.map((n) => n.text)).toEqual(["Accessibility: Keyboard 3 Tab stops on radio group “Room type”", "Accessibility: Keyboard 2 Tab stops on radio group “Size”"])
  })
})
