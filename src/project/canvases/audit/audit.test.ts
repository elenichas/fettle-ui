import { describe, expect, it } from "vitest"
import { pages, project } from "../../__fixtures__/project"
import { byPriority, checkOf, filterIssues, impactOf, issuesOf, patternsOf, PATTERN_MIN, priorityOf, reconcileTriage, type AuditInput, type AuditIssue } from "./audit"
import type { A11yResult } from "../../frames/project-frame"
import type { Entry } from "../../model/types"

const entries: Entry[] = pages.flatMap((p) => p.sections.flatMap((s) => s.entries))
const owner = { name: "Card", file: "src/ui/card.tsx", line: 1, library: true }
const results: Record<string, A11yResult> = {
  card: {
    issues: 2,
    warnings: 1,
    findings: [
      { what: "text “Price”", check: "Contrast", value: "3.1:1", level: "fail", viewport: "Phone", owner, scope: "component" },
      { what: "text “Price”", check: "Contrast", value: "3.1:1", level: "fail", viewport: "Tablet", owner, scope: "component" },
      { what: "button “Buy”", check: "Target size", value: "32×32px", level: "fail", viewport: "Phone" },
      { what: "text “Sale”", check: "Contrast", value: "2.9:1", level: "warn", viewport: "Phone" },
      { what: "button “Buy”", check: "Name", value: "ok", level: "pass", viewport: "Phone" },
    ],
  },
}
const input: AuditInput = { project, entries, results }
const issues = issuesOf(input)
const get = (id: string) => issues.find((x) => x.id === id)!

describe("issue ids (AU-1)", () => {
  it("do not change when another entry with the same name is added (R04)", () => {
    const card = entries.find((e) => e.id === "card")!
    const before = issuesOf(input).filter((x) => x.entry === "card").map((x) => x.id).sort()
    // a second entry showing the same Card (shown in place elsewhere, say)
    const twin: Entry = { ...card, id: "card-one" }
    const after = issuesOf({ ...input, entries: [...entries, twin], results: { ...results, "card-one": results.card } })
    expect(after.filter((x) => x.entry === "card").map((x) => x.id).sort()).toEqual(before)
    expect(after.filter((x) => x.entry === "card-one").every((x) => x.id.startsWith("card~card-one."))).toBe(true)
  })
  it("still finds a ticket filed under an id from the earlier scheme", () => {
    const shown: Entry = { id: "place~src/ui/card.tsx~Card", title: "Card", confidence: "assumed", where: "src/ui/card.tsx:1" }
    const only = issuesOf({ ...input, entries: [shown], results: { [shown.id]: results.card }, triage: { "card.contrast": { state: "filed", url: "https://t/9", at: "t" } } })
    const x = only.find((i) => i.check === "contrast")!
    expect(x.id).not.toBe("card.contrast")
    expect(x.triage?.url).toBe("https://t/9")
  })
  describe("an earlier-scheme decision after a same-named component is added (N02)", () => {
    const shown: Entry = { id: "place~src/ui/card.tsx~Card", title: "Card", confidence: "assumed", where: "src/ui/card.tsx:1" }
    const twin: Entry = { id: "place~src/other/card.tsx~Card", title: "Card", confidence: "assumed", where: "src/other/card.tsx:3" }
    const filed = { state: "filed" as const, url: "https://t/9", at: "t" }
    const both = (triage: AuditInput["triage"]) => issuesOf({ ...input, entries: [shown, twin], results: { [shown.id]: results.card, [twin.id]: results.card }, triage }).filter((x) => x.check === "contrast")
    it("is moved to the issue's own id while the match is certain", () => {
      const only = issuesOf({ ...input, entries: [shown], results: { [shown.id]: results.card }, triage: { "card.contrast": filed } })
      const x = only.find((i) => i.check === "contrast")!
      expect(reconcileTriage(only, { "card.contrast": filed }).migrate).toEqual([{ from: "card.contrast", to: x.id, entry: shown.id }])
    })
    it("stays with the entry it names", () => {
      const list = both({ "card.contrast": { ...filed, entry: shown.id } })
      expect(list.find((x) => x.entry === shown.id)?.status).toBe("filed")
      expect(list.find((x) => x.entry === twin.id)?.status).toBe("open")
    })
    it("that names no entry is not guessed, but listed to reattach", () => {
      const triage = { "card.contrast": filed }
      const list = both(triage)
      expect(list.every((x) => x.status === "open")).toBe(true)
      const { unmatched, migrate } = reconcileTriage(list, triage)
      expect(migrate).toEqual([])
      expect(unmatched).toHaveLength(1)
      expect(unmatched[0].candidates.map((x) => x.entry).sort()).toEqual([twin.id, shown.id].sort())
    })
    it("of an issue that is gone (fixed) is kept quietly", () => {
      expect(reconcileTriage(both({}), { "header.contrast": filed }).unmatched).toEqual([])
    })
  })
  it("do not depend on the order entries come in (F07)", () => {
    // a second entry showing Card (in another file): which one comes first must not change either id
    const card = entries.find((e) => e.id === "card")!
    const twin: Entry = { ...card, id: "card-copy", where: "src/other/card.tsx:3" }
    const idsBy = (list: Entry[]) => Object.fromEntries(issuesOf({ ...input, entries: list, results: { ...results, "card-copy": results.card } }).map((x) => [x.id, x.entry]))
    const forward = idsBy([...entries, twin])
    const reversed = idsBy([twin, ...[...entries].reverse()])
    expect(reversed).toEqual(forward)
    expect(new Set(Object.values(forward).filter((e) => e === "card" || e === "card-copy"))).toEqual(new Set(["card", "card-copy"]))
  })
  it("are <component>.<check>", () => {
    expect(issues.map((x) => x.id).sort()).toEqual([
      "button.hard-coded-colours",
      "button.inline-styles",
      "card.contrast",
      "card.hard-coded-colours",
      "card.small-text",
      "card.target-size",
      "details.hard-coded-colours",
      "details.layout-fixed-width",
      "home.states-submit-button-has-no-disabled",
      "sharesheet.duplicate-two-hand-written-copies-same-sheet",
    ])
  })
  it("do not change when only counts or values in the finding change", () => {
    const n = { level: "issue" as const, text: "13 hard-coded colours (#ff00cc, #00ff00) instead of brand tokens." }
    expect(checkOf(n)).toBe(checkOf({ ...n, text: "14 hard-coded colours (#ff00cd) instead of brand tokens." }))
    const note = { level: "warn" as const, text: "Fixed width of 420px: it scrolls sideways on a phone." }
    expect(checkOf(note)).toBe(checkOf({ ...note, text: "Fixed width of 375px: it scrolls sideways on a phone." }))
    expect(checkOf(note)).not.toMatch(/\d/)
  })
  it("prefer a check the source gives", () => {
    expect(checkOf({ level: "issue", text: "Anything at all", check: "Own Font" })).toBe("own-font")
  })
  it("differ for two checks on one component", () => {
    expect(get("card.contrast")).toBeDefined()
    expect(get("card.target-size")).toBeDefined()
  })
  it("carry a dedupe key per project", () => {
    expect(get("card.contrast").dedupeKey).toBe("motioncn:fixture:card.contrast")
  })
})

describe("one issue per check and component", () => {
  it("merges the same element at several widths, and keeps a warning apart from a pass", () => {
    const c = get("card.contrast")
    expect(c.evidence).toEqual(["Contrast 3.1:1 on text “Price” (Phone, Tablet)", "Contrast 2.9:1 on text “Sale” (Phone)"])
    expect(c.severity).toBe("high")
    expect(c.evidenceType).toBe("live-check")
  })
  it("shows settled findings as intentional issues, with the reason, and leaves out info notes", () => {
    const reason = { state: "accepted", note: "A resize handle: arrow keys work" }
    const settled = issuesOf({ ...input, settled: (_e, text) => (text.includes("Target size") || text.includes("inline style") ? reason : undefined) })
    const target = settled.find((x) => x.id === "card.target-size")!
    expect(target.status).toBe("intentional")
    expect(target.triage?.note).toBe(reason.note)
    expect(settled.find((x) => x.id === "button.inline-styles")?.status).toBe("intentional")
    expect(settled.find((x) => x.id === "card.contrast")?.status).toBe("open")
    expect(issues.some((x) => x.evidence.some((e) => e.includes("Used on two screens")))).toBe(false)
  })
  it("keeps the findings' own wording, so Intentional can settle them on the canvas", () => {
    expect(get("card.contrast").findings.every((f) => f.startsWith("Accessibility: "))).toBe(true)
  })
  it("leaves out review notes once a fix is merged, but keeps live checks", () => {
    const closed = issuesOf({ ...input, reviewClosed: (e) => e === "card" })
    expect(closed.filter((x) => x.entry === "card").map((x) => x.id).sort()).toEqual(["card.contrast", "card.target-size"])
  })
})

describe("priority (AU-2)", () => {
  it("follows the rubric", () => {
    expect(priorityOf("accessibility", "high")).toBe("P1")
    expect(priorityOf("broken-task", "medium")).toBe("P2")
    expect(priorityOf("accessibility", "low")).toBe("P3")
    expect(priorityOf("consistency", "high")).toBe("P2")
    expect(priorityOf("consistency", "medium")).toBe("P3")
    expect(priorityOf("consistency", "low")).toBe("P4")
    expect(priorityOf("cosmetic", "high")).toBe("P3")
    expect(priorityOf("cosmetic", "medium")).toBe("P4")
    expect(impactOf("states", "high")).toBe("broken-task")
    expect(impactOf("layout", "medium")).toBe("consistency")
    expect(impactOf("tokens", "high")).toBe("consistency")
    expect(impactOf("other", "high")).toBe("cosmetic")
  })
  it("ranks the fixture's issues", () => {
    expect(get("card.contrast").priority.level).toBe("P1")
    expect(get("home.states-submit-button-has-no-disabled").priority.level).toBe("P1")
    expect(get("button.hard-coded-colours").priority.level).toBe("P2")
    expect(get("button.inline-styles").priority.level).toBe("P3")
  })
  it("breaks ties by reach: uses, then screens", () => {
    // all three hard-coded colour issues are P2; Button is used 4 times, Card twice, Details once
    const colours = issues.filter((x) => x.check === "hard-coded-colours").map((x) => x.component)
    expect(colours).toEqual(["Button", "Card", "Details"])
    const a = { ...get("card.contrast"), reach: { uses: 1, screens: 5 } } as AuditIssue
    const b = { ...get("card.contrast"), id: "z", reach: { uses: 1, screens: 1 } } as AuditIssue
    expect([b, a].sort(byPriority)[0]).toBe(a)
  })
})

describe("ownership, screens and reproduce steps (AU-3, AU-4)", () => {
  it("carries the owner of a live finding and the source", () => {
    const c = get("card.contrast")
    expect(c.ownership).toEqual({ owner, via: undefined, scope: "component", why: undefined })
    expect(c.where).toBe("src/ui/card.tsx:1")
  })
  it("lists the screens it shows on, and the steps to the quickest one", () => {
    const c = get("card.contrast")
    // Home is in both flows: one screen
    expect(c.screens.map((s) => s.key)).toEqual(["browse/home", "browse/details"])
    expect(c.reach.screens).toBe(2)
    expect(c.reproduce[0]).toContain("“screen-app”")
    expect(c.reproduce.at(-1)).toBe("You are on “Home”. Look at Card.")
    const sheet = get("sharesheet.duplicate-two-hand-written-copies-same-sheet")
    // the sheet: the quickest way there is one press
    expect(sheet.reproduce).toEqual(["Open the app at its “screen-app” start (on the canvas: User flows › Share from home).", "Press “Share”", "You are on “Share”. Look at ShareSheet."])
  })
  it("names the fix route from the issue type", () => {
    expect(get("card.contrast").fix.route).toBe("autofix")
    expect(get("home.states-submit-button-has-no-disabled").fix.route).toBe("agent")
  })
})

describe("patterns (AU-5)", () => {
  it("rolls up a check found in enough components", () => {
    const list = issuesOf(input)
    const patterns = patternsOf(list)
    expect(PATTERN_MIN).toBe(3)
    expect(patterns.map((p) => p.id)).toEqual(["pattern.hard-coded-colours"])
    expect(patterns[0].children).toHaveLength(3)
    expect(list.find((x) => x.id === "card.hard-coded-colours")!.patterns).toEqual(["pattern.hard-coded-colours"])
  })
  it("does not, below the threshold", () => {
    const fewer = entries.map((e) => (e.id === "details" ? { ...e, findings: [] } : e))
    expect(patternsOf(issuesOf({ ...input, entries: fewer }))).toEqual([])
  })
  it("rolls hand-written button groups into a consolidation pattern", () => {
    const group: Entry = { id: "buttons~pill", title: "Pills · 4 hand-written", confidence: "rendered", findings: [{ level: "issue", text: "4 buttons written by hand in 2 different looks (a ×2, b ×2). Decide which are real variants and which are copies." }] }
    const p = patternsOf(issuesOf({ ...input, entries: [...entries, group] }))
    expect(p.find((x) => x.kind === "consolidation")!.children).toEqual(["buttons-pill.hand-written-buttons"])
  })
})

describe("filters and triage (AU-6, AU-8)", () => {
  it("filters by priority, impact, kind, status and text", () => {
    expect(filterIssues(issues, { priority: ["P1"] }).map((x) => x.id).sort()).toEqual(["card.contrast", "card.small-text", "card.target-size", "home.states-submit-button-has-no-disabled"])
    expect(filterIssues(issues, { impact: "broken-task" }).map((x) => x.id)).toEqual(["home.states-submit-button-has-no-disabled"])
    expect(filterIssues(issues, { kind: "tokens" })).toHaveLength(4)
    expect(filterIssues(issues, { q: "details" }).map((x) => x.component)).toEqual(["Details", "Details"])
  })
  it("hides triaged issues unless asked", () => {
    const triaged = issuesOf({ ...input, triage: { "card.contrast": { state: "filed", url: "https://example.com/1", at: "2026-11-01" }, "button.inline-styles": { state: "intentional", note: "Animation", at: "2026-11-01" } } })
    expect(filterIssues(triaged, {}).some((x) => x.id === "card.contrast")).toBe(false)
    expect(filterIssues(triaged, { status: "filed" }).map((x) => x.id)).toEqual(["card.contrast"])
    expect(filterIssues(triaged, { status: "intentional" })[0].triage?.note).toBe("Animation")
    expect(filterIssues(triaged, { status: "all" })).toHaveLength(issues.length)
  })
})

describe("decisions per consistency family", () => {
  const check = "consistency-surface-bg-popover-rounded-xl-border"
  const note = { level: "warn" as const, text: "Consistency: Surface bg-popover, rounded-xl: this one has border border-border for its border; 7 of 10 have no border.", where: "src/ui/card.tsx:4", check }
  const card = entries.find((e) => e.id === "card")!
  const withNote: Entry = { ...card, findings: [...(card.findings ?? []), note] }
  const run = (families?: AuditInput["families"]) => issuesOf({ ...input, entries: [withNote], families }).find((x) => x.check === check)!
  it("without one, the issue follows the consistency policy (Autofix)", () => {
    const x = run()
    expect(x.status).toBe("open")
    expect(x.fix.route).toBe("autofix")
  })
  it("keep settles it as intentional, for the family", () => {
    const x = run({ "surface-bg-popover-rounded-xl-border": { choice: "keep", note: "the marketing popups are framed", at: "t" } })
    expect(x.status).toBe("intentional")
    expect(x.triage).toMatchObject({ by: "family", note: "the marketing popups are framed" })
  })
  it("variant sends it to AI fix, with the variant's name in what the fix is given", () => {
    const x = run({ "surface-bg-popover-rounded-xl-border": { choice: "variant", variant: "bordered", at: "t" } })
    expect(x.status).toBe("open")
    expect(x.fix.route).toBe("agent")
    expect(x.findings.at(-1)).toMatch(/named variant "bordered"/)
    expect(x.fix.hypothesis).toMatch(/^Decided for the whole family \(Surface bg-popover, rounded-xl\)/)
  })
})

describe("consistency issue titles", () => {
  it("name the family and what differs", () => {
    const card = entries.find((e) => e.id === "card")!
    const n = (prop: string) => ({ level: "warn" as const, text: `Consistency: Card uses: this one has no ${prop} for its ${prop}; 10 of 12 have its own ${prop}.`, check: `consistency-component-card-${prop}` })
    const list = issuesOf({ ...input, entries: [{ ...card, findings: [n("border"), n("shadow")] }] }).filter((x) => x.check.startsWith("consistency-"))
    expect(list.map((x) => x.title).sort()).toEqual(["Card uses: border differs from the family: Card", "Card uses: shadow differs from the family: Card"])
  })
})

describe("the fix route follows the spec (specs/fixes.json) for every rule a live check reports", () => {
  it("an axe-core or live finding gets the action its issue type offers, never No automatic fix by accident", async () => {
    const { RULES } = await import("../../model/rules")
    const { SPEC, routeOf } = await import("../../specs/fixes")
    const NAMES = new Set(["button-name", "link-name", "input-button-name", "aria-command-name", "aria-toggle-field-name", "aria-input-field-name"])
    // what axe.ts and the live checks write: the check's label, a value, the element, and the rule
    const live = RULES.filter((r) => (r.source === "axe" && !r.ownedBy) || ["fettle/keyboard", "fettle/dialog-focus", "fettle/aria-children", "fettle/target", "fettle/reflow"].includes(r.id))
    const wrong: string[] = []
    for (const r of live) {
      const check = r.source === "axe" && NAMES.has(r.id.slice(4)) ? "Accessible name" : r.label
      const value = r.source === "axe" && NAMES.has(r.id.slice(4)) ? "missing" : "<div>"
      const one = issuesOf({ project, entries, results: { card: { issues: 1, warnings: 0, findings: [{ what: "div", check, value, level: "fail", viewport: "Phone", rule: r.id }] } } })
      const got = one.find((x) => x.entry === "card" && x.evidenceType === "live-check")!.fix.route
      const type = SPEC.issueTypes.find((t) => t.rules.includes(r.id))!
      if (got !== routeOf(type).action) wrong.push(`${r.id}: ${got}, spec ${type.id} → ${routeOf(type).action}`)
    }
    expect(wrong).toEqual([])
  })
})
