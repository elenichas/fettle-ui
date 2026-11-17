import { describe, expect, it } from "vitest"
import { applyManualOps, manualOps, type ManualEdit } from "./manual"

const btn = (styles: Record<string, string>, text?: string): ManualEdit => ({ selector: "#root > button", label: "Button", styles, ...(text !== undefined ? { text } : {}) })

describe("manual edits from several people", () => {
  it("diffs per property", () => {
    const ops = manualOps([btn({ color: "red" })], [btn({ color: "blue", padding: "4px" }, "Go")])
    expect(ops.map((o) => [o.key, o.was, o.value])).toEqual([
      ["color", "red", "blue"],
      ["padding", null, "4px"],
      ["#text", null, "Go"],
    ])
  })

  it("removes an element whose properties are all cleared", () => {
    const ops = manualOps([btn({ color: "red" })], [])
    expect(applyManualOps([btn({ color: "red" })], ops).edits).toEqual([])
  })

  it("keeps both people's changes to different properties of one element", () => {
    const base = [btn({ color: "red" })]
    const ada = manualOps(base, [btn({ color: "red", padding: "8px" })])
    const bo = manualOps(base, [btn({ color: "green" })])
    const afterAda = applyManualOps(base, ada)
    const afterBo = applyManualOps(afterAda.edits, bo)
    expect(afterBo.conflicts).toEqual([])
    expect(afterBo.edits).toEqual([btn({ color: "green", padding: "8px" })])
  })

  it("reports a change to a property someone else changed in between, and applies it", () => {
    const base = [btn({ color: "red" })]
    const afterAda = applyManualOps(base, manualOps(base, [btn({ color: "blue" })])).edits
    const r = applyManualOps(afterAda, manualOps(base, [btn({ color: "green" })]))
    expect(r.conflicts.map((c) => c.key)).toEqual(["color"])
    expect(r.edits).toEqual([btn({ color: "green" })])
  })

  it("is not a conflict when both set the same value", () => {
    const base: ManualEdit[] = []
    const afterAda = applyManualOps(base, manualOps(base, [btn({ color: "blue" })])).edits
    expect(applyManualOps(afterAda, manualOps(base, [btn({ color: "blue" })])).conflicts).toEqual([])
  })
})
