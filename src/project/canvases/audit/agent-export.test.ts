import { describe, expect, it } from "vitest"
import { pages, project } from "../../__fixtures__/project"
import { issuesOf, nodePriorities, patternsOf, prioritiesOn } from "./audit"
import { buildAgentExport, ticketPath } from "./agent-export"
import { checkExport, safeExportPath } from "./export-paths"
import { screenGraph } from "../map/map"

const entries = pages.flatMap((p) => p.sections.flatMap((s) => s.entries))
const issues = issuesOf({ project, entries, results: {}, triage: { "button.inline-styles": { state: "intentional", note: "Animation needs it", at: "2026-11-01T00:00:00.000Z" } } })
const patterns = patternsOf(issues)
const graph = screenGraph(project)
const files = buildAgentExport({ project, issues, patterns, graph, decisions: {}, triage: {}, live: { checked: 0, total: entries.length }, exportedAt: "2026-11-02T00:00:00.000Z" })

describe("buildAgentExport (AU-10 to AU-12)", () => {
  it("writes the agent folder's files", () => {
    for (const f of ["llms.txt", "README.md", "issues-index.json", "issues.json", "issues.jsonl", "patterns.json", "screens.json", "journeys.json", "decisions.json"]) expect(files[f], f).toBeTypeOf("string")
  })
  it("has a ticket for every index row, with its dedupe key", () => {
    const index = JSON.parse(files["issues-index.json"]) as { issues: Array<{ id: string; ticket: string; dedupeKey: string }> }
    expect(index.issues).toHaveLength(issues.length)
    for (const row of index.issues) {
      expect(files[row.ticket], row.ticket).toBeDefined()
      expect(files[row.ticket]).toContain(row.dedupeKey)
      expect(row.ticket).toBe(ticketPath(row.id))
    }
    expect(Object.keys(files).filter((f) => f.startsWith("tickets/"))).toHaveLength(issues.length)
  })
  it("writes one JSONL line per issue", () => {
    const lines = files["issues.jsonl"].trim().split("\n")
    expect(lines).toHaveLength(issues.length)
    expect(JSON.parse(lines[0]).id).toBe(issues[0].id)
  })
  it("says what it covers (AU-12)", () => {
    const { meta } = JSON.parse(files["issues.json"])
    expect(meta).toMatchObject({ schema: 1, project: "fixture", commit: "abc1234", exportedAt: "2026-11-02T00:00:00.000Z", live: { included: false, entries: 0, of: entries.length } })
    expect(files["README.md"]).toContain("No live accessibility checks were included")
  })
  it("writes tickets with every section (AU-11)", () => {
    const t = files[ticketPath("home.states-submit-button-has-no-disabled")]
    for (const h of ["## Summary", "## Evidence", "## Where", "## Affected screens", "## Steps to see it", "## Fix (Ask the agent)", "## Acceptance criteria", "## Verify before filing"]) expect(t).toContain(h)
    expect(t).toContain("motioncn:fixture:home.states-submit-button-has-no-disabled")
    // the screen the component is, with its kind
    expect(t).toContain("- Home (page), in “Browse and share”")
  })
  it("carries triage into the issue and its ticket", () => {
    const t = files[ticketPath("button.inline-styles")]
    expect(t).toContain("**Status:** intentional (“Animation needs it”)")
  })
  it("only writes paths the dev server accepts", () => {
    expect(checkExport(files).ok).toBe(true)
  })
})

describe("tickets for any issue id (F01)", () => {
  const odd = [
    "field~place-components-aspra-shared-tsx-field.keyboard",
    "status-pill.renders",
    "café~ünïcode.target-size",
    `${"long-name-".repeat(30)}.keyboard`,
    "a/b\\c?d*e:f.contrast",
    ".hidden~x.check",
  ]
  it("every id gets a file name the dev server accepts", () => {
    for (const id of odd) expect(safeExportPath(ticketPath(id)), `${id} → ${ticketPath(id)}`).toBe(true)
  })
  it("ids that differ never share a ticket", () => {
    const clash = ["field~a.keyboard", "field-a.keyboard", "field a.keyboard", "field~~a.keyboard"]
    expect(new Set(clash.map(ticketPath)).size).toBe(clash.length)
  })
  it("a plain id keeps its plain name", () => {
    expect(ticketPath("button.inline-styles")).toBe("tickets/button.inline-styles.md")
  })
  it("a whole export with in-place ids is accepted, and every index row resolves to its ticket", () => {
    const placed = issues.map((x, i) => ({ ...x, id: i % 2 ? `${x.id.split(".")[0]}~place-components-aspra-shared-tsx.${x.check}` : x.id }))
    const out = buildAgentExport({ project, issues: placed, patterns: [], decisions: {}, triage: {}, live: { checked: 0, total: entries.length }, exportedAt: "2026-11-02T00:00:00.000Z" })
    expect(checkExport(out).ok).toBe(true)
    const index = JSON.parse(out["issues-index.json"]) as { issues: Array<{ id: string; ticket: string }> }
    for (const row of index.issues) {
      expect(out[row.ticket], row.ticket).toBeDefined()
      expect(out[row.ticket]).toContain(row.id)
    }
  })
})

describe("an export of unsaved state says so (F03)", () => {
  it("a normal export is the saved state", () => {
    expect(JSON.parse(files["issues.json"]).meta.state).toBe("saved")
    expect(files["README.md"]).not.toContain("Not the project's saved state")
  })
  it("one made anyway, with a failed save, is marked as a local snapshot everywhere an agent starts", () => {
    const out = buildAgentExport({ project, issues, patterns, decisions: {}, triage: {}, live: { checked: 0, total: entries.length }, exportedAt: "2026-11-02T00:00:00.000Z", unsaved: ["Your change to the filed issues is not saved: the server answered 503"] })
    const { meta } = JSON.parse(out["issues.json"])
    expect(meta.state).toBe("local-unsaved")
    expect(meta.unsaved).toHaveLength(1)
    for (const f of ["README.md", "llms.txt"]) expect(out[f]).toContain("Not the project's saved state")
  })
})

describe("export paths", () => {
  it("accepts the export's own layout", () => {
    expect(safeExportPath("llms.txt")).toBe(true)
    expect(safeExportPath("tickets/card.contrast.md")).toBe(true)
  })
  it("refuses anything that could leave the folder", () => {
    for (const p of ["../x", "tickets/../../x", "/etc/passwd", "./x", "a/./b", ".git/config", "a\\..\\b", "C:/x", "", "a//b", "x/", "a/b/c/d/e"]) expect(safeExportPath(p), p).toBe(false)
    expect(safeExportPath(42)).toBe(false)
  })
  it("refuses a request with a bad path, non-text or nothing", () => {
    expect(checkExport({ "../x": "hi" })).toMatchObject({ ok: false })
    expect(checkExport({ "a.md": 3 })).toMatchObject({ ok: false })
    expect(checkExport({})).toMatchObject({ ok: false })
    expect(checkExport(["a"])).toMatchObject({ ok: false })
  })
})

describe("priorities on screens (AU-9)", () => {
  it("gives each screen its highest open priority and count", () => {
    const on = prioritiesOn(issues)
    // Card is on Home, so Home has Card's and Home's own issues
    expect(on["browse/home"].level).toBe("P1")
    const nodes = nodePriorities(issues, graph)
    const home = graph.nodes.find((n) => n.title === "Home")!.id
    expect(nodes[home].level).toBe("P1")
    // intentional issues do not count
    expect(Object.values(prioritiesOn(issues.map((x) => ({ ...x, status: "intentional" as const }))))).toEqual([])
  })
})

describe("an export says which earlier decisions are not attached (N02)", () => {
  it("lists them in meta, README and llms.txt, so their issues are not filed again", () => {
    const candidates = issues.slice(0, 2)
    const out = buildAgentExport({ project, issues, patterns, decisions: {}, triage: {}, live: { checked: 0, total: entries.length }, exportedAt: "2026-11-02T00:00:00.000Z", unmatched: [{ key: "card.contrast", triage: { state: "filed", url: "https://t/9", at: "t" }, candidates }] })
    const { meta } = JSON.parse(out["issues.json"])
    expect(meta.unmatchedDecisions).toEqual([{ savedAs: "card.contrast", state: "filed", url: "https://t/9", at: "t", mayBelongTo: candidates.map((c) => c.id) }])
    for (const f of ["README.md", "llms.txt"]) expect(out[f]).toContain("https://t/9")
    expect(JSON.parse(files["issues.json"]).meta.unmatchedDecisions).toBeUndefined()
  })
})
