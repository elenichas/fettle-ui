import { describe, expect, it } from "vitest"
import { overlaps } from "./move"

const r = (id: string, x: number, y: number, w = 100, h = 100) => ({ id, x, y, w, h })

describe("overlaps", () => {
  it("finds frames on top of each other, both ways", () => {
    const o = overlaps([r("a", 0, 0), r("b", 50, 50), r("c", 300, 0)])
    expect(o.get("a")).toEqual(["b"])
    expect(o.get("b")).toEqual(["a"])
    expect(o.has("c")).toBe(false)
  })
  it("does not count frames that touch, or barely graze", () => {
    expect(overlaps([r("a", 0, 0), r("b", 100, 0)]).size).toBe(0)
    expect(overlaps([r("a", 0, 0), r("b", 97, 0)]).size).toBe(0)
  })
  it("counts one frame inside another", () => {
    expect(overlaps([r("a", 0, 0, 400, 400), r("b", 100, 100)]).get("a")).toEqual(["b"])
  })
})
