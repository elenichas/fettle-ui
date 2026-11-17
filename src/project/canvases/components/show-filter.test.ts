import { describe, expect, it } from "vitest"
import { badgesFor } from "./badges"
import { duplicateNotes } from "./pages"
import { showCounts, showsStatus } from "./show-filter"

describe("badges, duplicates and the Show filter", () => {
  it("shows a decision to keep a variant next to where the fix stands", () => {
    expect(badgesFor("changed", { status: "variant", note: "Keep as a variant of OptionRow" }, [], true).map((b) => b.text)).toEqual(["Changed", "Variant", "No issues"])
    expect(badgesFor("changed", { status: "merge" }, [], true).map((b) => b.text)).toEqual(["Changed", "Merge", "No issues"])
  })
  it("puts a note on each of two components written twice, naming the other", () => {
    const groups = [[{ name: "Row", file: "a.tsx", line: 10, props: "{ label: string }" }, { name: "Line", file: "b.tsx", line: 20, props: "{ label: string }" }]]
    const [n] = duplicateNotes(groups, { where: "a.tsx:10", title: "Row" })
    expect(n.text).toMatch(/^Duplicate of Line \(b\.tsx:20\)/)
    expect(n.check).toBe("duplicate")
    expect(duplicateNotes(groups, { where: "c.tsx:1", title: "Other" })).toEqual([])
    expect(duplicateNotes(groups, { where: "b.tsx:1", title: "Line", inPlace: { component: "Line", screens: [] } })).toHaveLength(1)
  })
  it("filters by where a component stands, and counts each choice", () => {
    expect(showsStatus("changed", "changed")).toBe(true)
    expect(showsStatus("changed", "needs-fix")).toBe(false)
    expect(showsStatus("all", "needs-fix")).toBe(true)
    expect(showCounts(["needs-fix", "changed", "changed", "ok", "checking"])).toMatchObject({ all: 5, open: 1, changed: 2, clean: 1, unchecked: 1, sent: 0 })
  })
})
