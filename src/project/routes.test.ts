import { describe, expect, it } from "vitest"
import { parsePath, projectPath } from "./routes"

describe("canvas routes", () => {
  it("build clean paths", () => {
    expect(projectPath("aspra")).toBe("/p/aspra")
    expect(projectPath("aspra", "audit")).toBe("/p/aspra/audit")
    expect(projectPath("aspra", "components")).toBe("/p/aspra")
    expect(projectPath("aspra", "components", "foundations")).toBe("/p/aspra/components/foundations")
    expect(projectPath("aspra", "flows", "foundations")).toBe("/p/aspra/flows")
  })
  it("read them back", () => {
    expect(parsePath("/p/aspra")).toEqual({ project: "aspra", canvas: "components", page: undefined })
    expect(parsePath("/p/aspra/map")).toEqual({ project: "aspra", canvas: "map", page: undefined })
    expect(parsePath("/p/aspra/components/review")).toEqual({ project: "aspra", canvas: "components", page: "review" })
    expect(parsePath("/p/aspra/nope")).toEqual({ project: "aspra", canvas: undefined, page: undefined })
    expect(parsePath("/elsewhere")).toEqual({})
  })
})
