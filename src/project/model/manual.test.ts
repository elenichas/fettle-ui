import { describe, expect, it } from "vitest"
import { applyEdit, describeEdit, manualCss, parentSelector, setStyle, type ManualEdit } from "./manual"

const pick = { selector: "#root > div:nth-child(1) > button:nth-child(2)", label: "<button> “Book”" }

describe("applyEdit", () => {
  it("adds, changes and clears styles on one element", () => {
    let edits: ManualEdit[] = []
    edits = applyEdit(edits, { ...pick, styles: { background: "red", color: "red" } })
    expect(edits).toEqual([{ ...pick, styles: { background: "red", color: "red" } }])
    edits = applyEdit(edits, { ...pick, styles: { color: "white" } })
    expect(edits[0].styles).toEqual({ background: "red", color: "white" })
    edits = applyEdit(edits, { ...pick, styles: { background: null, color: "" } })
    expect(edits).toEqual([])
  })

  it("keeps an element whose only change is its text, and puts the text back with null", () => {
    let edits = applyEdit([], { ...pick, text: "Reserve" })
    expect(edits).toEqual([{ ...pick, styles: {}, text: "Reserve" }])
    edits = applyEdit(edits, { ...pick, styles: { color: "red" } })
    expect(edits[0]).toMatchObject({ text: "Reserve", styles: { color: "red" } })
    edits = applyEdit(edits, { ...pick, text: null })
    expect(edits[0].text).toBeUndefined()
    expect(applyEdit(edits, { ...pick, styles: { color: null } })).toEqual([])
  })

  it("leaves the other elements alone, and keeps their order", () => {
    const other = { selector: "#root > p:nth-child(1)", label: "<p>", styles: { opacity: "0.5" } }
    const edits = applyEdit([other], { ...pick, styles: { color: "red" } })
    expect(edits.map((e) => e.selector)).toEqual([other.selector, pick.selector])
    expect(applyEdit(edits, { selector: other.selector, label: "", styles: { opacity: "0.8" } })[0]).toMatchObject({ label: "<p>", styles: { opacity: "0.8" } })
  })

  it("setStyle is one property of applyEdit", () => {
    expect(setStyle([], pick, "border-radius", "8px")).toEqual([{ ...pick, styles: { "border-radius": "8px" } }])
  })
})

describe("manualCss", () => {
  it("writes one important rule per element with styles, and none for a text-only edit", () => {
    const css = manualCss([
      { ...pick, styles: { background: "red", color: "red" } },
      { selector: "#root > h1:nth-child(1)", label: "<h1>", styles: {}, text: "Hi" },
    ])
    expect(css).toBe(`${pick.selector}{background:red !important;color:red !important}`)
  })
})

describe("parentSelector and describeEdit", () => {
  it("climbs one level, and stops at the root", () => {
    expect(parentSelector(pick.selector)).toBe("#root > div:nth-child(1)")
    expect(parentSelector("#root > div:nth-child(1)")).toBeNull()
  })

  it("says what an edit changes", () => {
    expect(describeEdit({ ...pick, styles: { color: "red" }, text: "Go" })).toBe("color red; text “Go”")
  })
})
