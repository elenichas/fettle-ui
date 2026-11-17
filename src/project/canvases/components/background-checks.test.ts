import { describe, expect, it } from "vitest"
import { srcOf } from "./background-checks"
import { project } from "../../__fixtures__/project"
import type { Entry } from "../../model/types"

const params = (src: string) => new URLSearchParams(src.split("?")[1])

describe("background checks: the frame each component is checked in", () => {
  it("renders a component in its own frame, at device size when it is responsive", () => {
    const e: Entry = { id: "card", title: "Card", confidence: "rendered", responsive: true }
    const q = params(srcOf(project, e))
    expect(q.get("p")).toBe(project.manifest.id)
    expect(q.get("id")).toBe("card")
    expect(q.get("fixed")).toBe("1")
    expect(q.has("drive")).toBe(false)
  })
  it("drives to a screen and outlines the component for one shown in place, screen by screen", () => {
    const e: Entry = { id: "place~a.tsx~Nav", title: "Nav", confidence: "assumed", inPlace: { component: "Nav", screens: [{ title: "Home", base: "screen-app", drive: [] }, { title: "Plan", base: "screen-app", drive: ["Plan"] }] } }
    const first = params(srcOf(project, e))
    expect(first.get("id")).toBe("screen-app")
    expect(first.get("focus")).toBe("Nav")
    expect(JSON.parse(first.get("drive")!)).toEqual([])
    expect(JSON.parse(params(srcOf(project, e, 1)).get("drive")!)).toEqual(["Plan"])
  })
})
