import { describe, expect, it } from "vitest"
import { arrowShare, bezierAt, ease, pointAt, tripRoute } from "./travel"

const A = { x: 0, y: 0, w: 100, h: 200 }
const B = { x: 400, y: 0, w: 100, h: 200 }
const arrow = {
  from: { x: 100, y: 100 },
  c1: { x: 200, y: 100 },
  c2: { x: 300, y: 100 },
  to: { x: 400, y: 100 },
}

describe("a Play trip", () => {
  it("goes from the view, over the screen the user is on, along the arrow, into the next screen", () => {
    const r = tripRoute({ x: 50, y: 100 }, A, arrow, B)
    expect(r.pts[0]).toEqual({ x: 50, y: 100 })
    expect(r.pts[r.pts.length - 1]).toEqual({ x: 450, y: 100 })
    expect(r.total).toBeCloseTo(400, 0)
    expect(r.arrow!.start).toBeCloseTo(50, 0)
    expect(r.arrow!.end).toBeCloseTo(350, 0)
  })
  it("fills the arrow in behind the dot", () => {
    const r = tripRoute({ x: 50, y: 100 }, A, arrow, B)
    expect(arrowShare(r, 0)).toBe(0)
    expect(arrowShare(r, 200)).toBeCloseTo(0.5, 1)
    expect(arrowShare(r, r.total)).toBe(1)
    expect(pointAt(r, 200).x).toBeCloseTo(250, 0)
  })
  it("stops halfway along the arrow when the step is blocked", () => {
    const r = tripRoute({ x: 50, y: 100 }, A, arrow, B, true)
    const end = r.pts[r.pts.length - 1]
    expect(end).toEqual(bezierAt(arrow, 0.5))
    expect(arrowShare(r, r.total, true)).toBeCloseTo(0.5, 2)
  })
  it("goes straight without an arrow, and stays put when already there", () => {
    expect(tripRoute({ x: 0, y: 0 }, null, null, B).pts).toEqual([
      { x: 0, y: 0 },
      { x: 450, y: 100 },
    ])
    expect(tripRoute({ x: 450, y: 100 }, null, null, B).total).toBe(0)
  })
  it("eases in and out", () => {
    expect(ease(0)).toBe(0)
    expect(ease(0.5)).toBe(0.5)
    expect(ease(1)).toBe(1)
    expect(ease(0.1)).toBeLessThan(0.1)
  })
})
