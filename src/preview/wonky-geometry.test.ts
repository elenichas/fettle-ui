import { describe, expect, it } from "vitest"
import { movedWords, pickTarget, placeChips, sides, unmoved, type Box } from "./measure-geometry"

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h })

/** A small tree: a page holding a header row (back, title, close) and a list; close holds an icon. */
type N = { id: string; parent: N | null; box: Box }
const n = (id: string, parent: N | null, b: Box): N => ({ id, parent, box: b })
const page = n("page", null, box(0, 0, 400, 800))
const wrap = n("wrap", page, box(0, 0, 400, 800)) // same size as the page: passed through
const header = n("header", wrap, box(0, 0, 400, 60))
const back = n("back", header, box(8, 8, 44, 44))
const title = n("title", header, box(60, 20, 200, 20))
const close = n("close", header, box(348, 8, 44, 44))
const icon = n("icon", close, box(360, 20, 20, 20))
const list = n("list", wrap, box(0, 80, 400, 400))
const item = n("item", list, box(16, 96, 368, 40))
const pick = (hit: N, selected: N | null, deep = false) => pickTarget({ hit, selected, top: page, parent: (x) => x.parent, box: (x) => x.box, deep }).id

describe("what a click selects", () => {
  it("with nothing selected, the top's child that leads there, past wrappers the same size", () => {
    expect(pick(icon, null)).toBe("header")
  })
  it("inside the selection: one level deeper each click", () => {
    expect(pick(icon, header)).toBe("close")
    expect(pick(icon, close)).toBe("icon")
    expect(pick(icon, icon)).toBe("icon")
  })
  it("elsewhere: the element at the selection's level", () => {
    // a sibling's icon: the sibling, not the icon inside it
    expect(pick(icon, back)).toBe("close")
    expect(pick(title, close)).toBe("title")
    // something in another branch: its ancestor next to the selection's
    expect(pick(item, close)).toBe("list")
  })
  it("pointing at what holds the selection selects it", () => {
    expect(pick(header, close)).toBe("header")
  })
  it("⌘-click takes what is under the pointer", () => {
    expect(pick(icon, null, true)).toBe("icon")
  })
})

describe("chips", () => {
  it("never cover one another", () => {
    const placed = placeChips([box(100, 10, 60, 16), box(110, 10, 60, 16), box(300, 10, 60, 16)])
    expect(placed[1].top).toBe(28)
    expect(placed[2].top).toBe(10)
  })
})

describe("fix words", () => {
  it("names each way to even out two sides by the side whose number it takes", () => {
    expect(sides(12, 14, ["Left", "Right"])).toEqual({ options: [{ label: "Use left", value: 12 }, { label: "Use right", value: 14 }], best: 0 })
    // Straighten all takes the one on the 4 px grid
    expect(sides(13, 12, ["Top", "Bottom"]).best).toBe(1)
  })
  it("says a move in words, and where the layout put it", () => {
    expect(movedWords({ x: 0, y: 3 })).toBe("3 px down")
    expect(movedWords({ x: -4, y: -2 })).toBe("4 px left and 2 px up")
    expect(unmoved(box(10, 10, 5, 5), { x: 2, y: 3 })).toEqual(box(8, 7, 5, 5))
  })
})

import { drawnRadius, isFull, nestedRadius, unevenGaps } from "./measure-geometry"
describe("corners", () => {
  it("reads a pill's huge radius as half its height, and as full", () => {
    expect(drawnRadius(9999, 120, 40)).toBe(20)
    expect(isFull(9999, 120, 40)).toBe(true)
    expect(isFull(8, 120, 40)).toBe(false)
  })
  it("finds the corner a pixel or two off the others", () => {
    expect(unevenGaps([8, 8, 10, 8])).toEqual([false, false, true, false])
  })
  it("says an inner corner rounder than the one around it should be the outer less the space between", () => {
    expect(nestedRadius({ outer: 16, inner: 20, inset: 4 })).toBe(12)
    expect(nestedRadius({ outer: 16, inner: 12, inset: 4 })).toBe(null)
    // far in: the outer corner does not touch it
    expect(nestedRadius({ outer: 16, inner: 20, inset: 24 })).toBe(null)
  })
})
