import { describe, expect, it } from "vitest"
import { parsePath, projectPath } from "./routes"

describe("canvas routes", () => {
  it("build clean paths", () => {
    expect(projectPath("demo")).toBe("/p/demo")
    expect(projectPath("demo", "audit")).toBe("/p/demo/audit")
    expect(projectPath("demo", "components")).toBe("/p/demo")
    expect(projectPath("demo", "components", "foundations")).toBe("/p/demo/components/foundations")
    expect(projectPath("demo", "journeys", "foundations")).toBe("/p/demo/journeys")
  })
  it("read them back", () => {
    expect(parsePath("/p/demo")).toEqual({ project: "demo", canvas: "components", page: undefined })
    expect(parsePath("/p/demo/journeys")).toEqual({ project: "demo", canvas: "journeys", page: undefined })
    expect(parsePath("/p/demo/components/review")).toEqual({ project: "demo", canvas: "components", page: "review" })
    expect(parsePath("/p/demo/nope")).toEqual({ project: "demo", canvas: undefined, page: undefined })
    expect(parsePath("/elsewhere")).toEqual({})
  })
  it("open Journeys from User flows' and the Map's old addresses", () => {
    expect(parsePath("/p/demo/map")).toEqual({ project: "demo", canvas: "journeys", page: undefined, old: { row: false } })
    expect(parsePath("/p/demo/flows")).toEqual({ project: "demo", canvas: "journeys", page: undefined, old: { row: true } })
    expect(parsePath("/p/demo", "?c=flows&s=a/b")).toMatchObject({ canvas: "journeys", old: { row: true } })
    expect(parsePath("/p/demo", "?c=map")).toMatchObject({ canvas: "journeys", old: { row: false } })
  })
})
