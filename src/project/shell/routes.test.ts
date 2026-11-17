import { describe, expect, it } from "vitest"
import { parsePath, projectPath } from "./routes"

describe("canvas routes", () => {
  it("build clean paths", () => {
    expect(projectPath("demo")).toBe("/p/demo")
    expect(projectPath("demo", "audit")).toBe("/p/demo/audit")
    expect(projectPath("demo", "components")).toBe("/p/demo")
    expect(projectPath("demo", "components", "foundations")).toBe("/p/demo/components/foundations")
    expect(projectPath("demo", "flows", "foundations")).toBe("/p/demo/flows")
  })
  it("read them back", () => {
    expect(parsePath("/p/demo")).toEqual({ project: "demo", canvas: "components", page: undefined })
    expect(parsePath("/p/demo/map")).toEqual({ project: "demo", canvas: "map", page: undefined })
    expect(parsePath("/p/demo/components/review")).toEqual({ project: "demo", canvas: "components", page: "review" })
    expect(parsePath("/p/demo/nope")).toEqual({ project: "demo", canvas: undefined, page: undefined })
    expect(parsePath("/elsewhere")).toEqual({})
  })
})
