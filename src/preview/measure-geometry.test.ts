import { describe, expect, it } from "vitest"
import { axisOf, distances, fromPoints, gapsBetween, nearMiss, offLine, overlapping, parseTranslate, resize, shiftBy, unevenGaps, type Box } from "./measure-geometry"

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h })

describe("distances", () => {
  it("measures from an inner box to each side of the box holding it", () => {
    const card = box(0, 0, 200, 100)
    const avatar = box(16, 16, 32, 32)
    const d = distances(avatar, card)
    expect(d.map((s) => [s.axis, s.value])).toEqual([
      ["y", 16],
      ["y", 52],
      ["x", 16],
      ["x", 152],
    ])
    // the same either way round
    expect(distances(card, avatar).map((s) => s.value)).toEqual(d.map((s) => s.value))
  })

  it("leaves out sides that touch", () => {
    expect(distances(box(0, 0, 50, 10), box(0, 0, 100, 10)).map((s) => s.value)).toEqual([50])
  })

  it("measures the gap across between two boxes side by side, where they overlap", () => {
    const [s] = distances(box(0, 0, 40, 40), box(52, 10, 40, 40))
    expect(s).toMatchObject({ axis: "x", value: 12, x1: 40, x2: 52, y1: 25 })
  })

  it("measures the gap down between two rows, in either order", () => {
    const a = box(0, 0, 100, 20)
    const b = box(0, 28, 100, 20)
    expect(distances(a, b)).toEqual([{ x1: 50, y1: 20, x2: 50, y2: 28, value: 8, axis: "y" }])
    expect(distances(b, a)[0].value).toBe(8)
  })

  it("gives both distances for a box off to the side and below", () => {
    expect(distances(box(0, 0, 10, 10), box(30, 50, 10, 10)).map((s) => [s.axis, s.value])).toEqual([
      ["x", 20],
      ["y", 40],
    ])
  })

  it("has nothing to say about overlapping boxes, or a box and itself", () => {
    expect(distances(box(0, 0, 50, 50), box(25, 25, 50, 50))).toEqual([])
    expect(distances(box(0, 0, 50, 50), box(0, 0, 50, 50))).toEqual([])
  })
})

describe("axisOf and gapsBetween", () => {
  const rows = [box(16, 16, 200, 40), box(16, 64, 200, 40), box(16, 112, 200, 40)]
  const row = [box(0, 0, 32, 32), box(44, 0, 100, 32), box(160, 4, 40, 24)]

  it("tells rows from columns", () => {
    expect(axisOf(rows)).toBe("y")
    expect(axisOf(row)).toBe("x")
    expect(axisOf([box(0, 0, 10, 10)])).toBe("y")
  })

  it("measures each gap in the order the children are on screen", () => {
    expect(gapsBetween([rows[2], rows[0], rows[1]], "y").map((g) => g.value)).toEqual([8, 8])
    expect(gapsBetween(row, "x")).toEqual([
      { from: 32, to: 44, value: 12 },
      { from: 144, to: 160, value: 16 },
    ])
  })

  it("has no gap between children that overlap", () => {
    expect(gapsBetween([box(0, 0, 50, 50), box(0, 40, 50, 50)], "y")).toEqual([])
  })
})

describe("edit helpers", () => {
  it("spans a drag in any direction", () => {
    expect(fromPoints(100, 80, 20, 10)).toEqual({ left: 20, top: 10, right: 100, bottom: 80 })
  })

  it("reads a translate", () => {
    expect(parseTranslate("none")).toEqual({ x: 0, y: 0 })
    expect(parseTranslate("4px")).toEqual({ x: 4, y: 0 })
    expect(parseTranslate("4px -8.5px")).toEqual({ x: 4, y: -8.5 })
  })

  it("resizes from each corner, and keeps the ratio when asked", () => {
    expect(resize({ w: 100, h: 50 }, "se", 20, 10)).toEqual({ w: 120, h: 60 })
    expect(resize({ w: 100, h: 50 }, "nw", 20, 10)).toEqual({ w: 80, h: 40 })
    expect(resize({ w: 100, h: 50 }, "ne", 50, 0, true)).toEqual({ w: 150, h: 75 })
    expect(resize({ w: 10, h: 10 }, "se", -50, -50)).toEqual({ w: 1, h: 1 })
  })
})

describe("what looks like a mistake", () => {
  it("calls 12 and 13 a near miss, not 12 and 12, 16 and 24, or sub-pixel noise", () => {
    expect(nearMiss(12, 13)).toBe(true)
    expect(nearMiss(12, 14)).toBe(true)
    expect(nearMiss(12, 12)).toBe(false)
    expect(nearMiss(16, 24)).toBe(false)
    expect(nearMiss(98.8, 99)).toBe(false)
  })

  it("finds the gap that breaks the run", () => {
    expect(unevenGaps([8, 8, 9])).toEqual([false, false, true])
    expect(unevenGaps([8, 16, 8])).toEqual([false, false, false])
    expect(unevenGaps([8, 9])).toEqual([false, false])
  })

  it("finds the child just off the edge the others share", () => {
    const col = [box(16, 0, 100, 20), box(16, 30, 60, 20), box(17, 60, 80, 20), box(16, 90, 40, 20)]
    expect(offLine(col, "y")).toEqual([false, false, true, false])
    // centred children of different widths share their centre
    const centred = [box(50, 0, 100, 20), box(75, 30, 50, 20), box(76, 60, 50, 20)]
    expect(offLine(centred, "y")).toEqual([false, false, true])
    // a row aligned on its middles, one 2px low
    const row = [box(0, 10, 20, 20), box(30, 5, 20, 30), box(60, 12, 20, 20)]
    expect(offLine(row, "x")).toEqual([false, false, true])
    // two that line up are fine; two 1px apart on every edge are both off
    expect(offLine(col.slice(0, 2), "y")).toEqual([false, false])
    expect(offLine([box(0, 10, 20, 20), box(30, 11, 20, 20)], "x")).toEqual([true, true])
    // a row that wraps: each line on its own (the moved one is on the shorter line)
    const wrapped = [box(0, 41, 99, 48), box(115, 41, 76, 48), box(206, 42, 78, 48), box(0, 105, 148, 48), box(164, 105, 97, 48), box(277, 105, 85, 48)]
    expect(offLine(wrapped, "x")).toEqual([false, false, true, false, false, false])
  })

  it("finds boxes on top of each other, not ones that only touch", () => {
    const a = box(0, 0, 100, 40)
    expect(overlapping([a, box(80, 10, 100, 40)])).toEqual([{ i: 0, j: 1, box: { left: 80, top: 10, right: 100, bottom: 40 } }])
    expect(overlapping([a, box(100, 0, 50, 40)])).toEqual([])
    expect(overlapping([a, box(99.5, 0, 50, 40)])).toEqual([])
  })
})

describe("shiftBy", () => {
  const base = { translate: "none", margin: 0, collapses: false, prevMargin: 0 }
  it("takes a gap off by a drag back through the drag's translate", () => {
    // space-y-3 list, item dragged 1px up: gap 11, made 12
    expect(shiftBy({ ...base, delta: 1, axis: "y", translate: "12px -1px", collapses: true, prevMargin: 12 })).toEqual([{ on: "self", styles: { translate: "12px 0px" } }])
  })
  it("sets the whole gap as the top margin where block margins collapse (space-y), the one before giving up its own", () => {
    // gap 12 from the one before's margin-bottom; a margin-top of 1 would be swallowed by it
    expect(shiftBy({ ...base, delta: 4, axis: "y", collapses: true, prevMargin: 12 })).toEqual([
      { on: "prev", styles: { "margin-bottom": "0px" } },
      { on: "self", styles: { "margin-top": "16px" } },
    ])
  })
  it("adds to its own margin in a flex or grid layout, where margins add up", () => {
    expect(shiftBy({ ...base, delta: -2, axis: "y", margin: 6 })).toEqual([{ on: "self", styles: { "margin-top": "4px" } }])
    expect(shiftBy({ ...base, delta: 3, axis: "x", translate: "0px 5px", margin: 0 })).toEqual([{ on: "self", styles: { "margin-left": "3px" } }])
  })
})
