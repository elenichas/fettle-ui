import { describe, expect, it } from "vitest"
import { coverageOf, nextStep } from "./overview-canvas"
import { parsePath, projectPath } from "../../shell/routes"

describe("the project's Overview", () => {
  it("says where each component was measured, or why it was not", () => {
    const rows = coverageOf(
      [{ id: "a", title: "A" }, { id: "b", title: "B" }, { id: "c", title: "C" }, { id: "d", title: "D" }],
      { a: { viewports: ["Phone", "Desktop"], themes: ["App"], issues: 2 }, b: { unseen: true }, c: { findings: [{ check: "Renders", level: "fail" }], issues: 1 } },
      () => "Components",
    )
    expect(rows.map((r) => r.state)).toEqual(["checked", "unreached", "broken", "waiting"])
    expect(rows[0]).toMatchObject({ widths: ["Phone", "Desktop"], issues: 2 })
  })
  it("names one next step, in the order the work travels", () => {
    const none = { setup: 0, open: 0, fixable: 0, drafts: 0, branches: 0, unmerged: 0, waiting: 0 }
    expect(nextStep({ ...none, setup: 1, drafts: 3, open: 9 }).to).toBe("setup")
    expect(nextStep({ ...none, unmerged: 2, drafts: 3 }).title).toBe("Merge what you sent")
    expect(nextStep({ ...none, drafts: 1, fixable: 5, open: 9 }).title).toBe("Send 1 change to the repo")
    expect(nextStep({ ...none, fixable: 5, open: 9 }).to).toBe("audit")
    expect(nextStep({ ...none, open: 2 }).title).toBe("Decide 2 open issues")
    expect(nextStep({ ...none, waiting: 4 }).to).toBe("none")
    expect(nextStep(none).title).toBe("Nothing is waiting on you")
  })
  it("has its own address, and leaves old links as they were", () => {
    expect(projectPath("demo", "overview")).toBe("/p/demo/overview")
    expect(parsePath("/p/demo/overview")).toEqual({ project: "demo", canvas: "overview", page: undefined })
    expect(parsePath("/p/demo")).toEqual({ project: "demo", canvas: "components", page: undefined })
  })
})
