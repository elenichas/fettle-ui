import { describe, expect, it } from "vitest"
import { placeAt, placeCard } from "./anchored"

// a 1600 × 1000 window, the sidebar and gap up to 284, the toolbar down to 110
const area = { w: 1600, h: 1000, minLeft: 284, minTop: 110 }

describe("a card beside its screen", () => {
  it("goes under the screen when asked and there is room, tied to it", () => {
    const p = placeCard({ x: 400, y: 200, w: 100, h: 200 }, 400, area, "below")
    expect(p.top).toBe(428)
    expect(p.left).toBe(400)
    expect(p.tether).toMatchObject({ y1: 400, y2: 428 })
    // clear of the zoom bar and the folded key at the bottom
    expect(p.top + p.maxHeight).toBe(888)
  })
  it("goes beside it when there is no room below", () => {
    const p = placeCard({ x: 400, y: 600, w: 100, h: 200 }, 400, area, "below")
    expect(p.left).toBe(528)
  })
  it("prefers the left while Play walks a flow, over the steps already played", () => {
    expect(placeCard({ x: 1000, y: 200, w: 100, h: 200 }, 400, area, "left").left).toBe(572)
    // no room on the left: the right
    expect(placeCard({ x: 400, y: 200, w: 100, h: 200 }, 400, area, "left").left).toBe(528)
  })
  it("stays in the window and drops the tie when the screen is behind the sidebar", () => {
    const p = placeCard({ x: 100, y: 200, w: 100, h: 200 }, 400, area, "auto")
    expect(p.left).toBe(284)
    expect(p.tether).toBeNull()
  })
})

describe("a card the user moved", () => {
  it("stays where it was put, tied to its screen from the side it is on", () => {
    const left = placeAt({ x: 1000, y: 200, w: 100, h: 200 }, { x: 500, y: 300 }, 400, area)
    expect(left).toMatchObject({ left: 500, top: 300, tether: { x1: 1000, x2: 900 } })
    const right = placeAt({ x: 400, y: 200, w: 100, h: 200 }, { x: 600, y: 150 }, 400, area)
    expect(right.tether).toMatchObject({ x1: 500, x2: 600 })
  })
  it("is kept in the window, and over its screen has no tie", () => {
    const p = placeAt({ x: 400, y: 200, w: 100, h: 200 }, { x: 5000, y: -50 }, 400, area)
    expect(p).toMatchObject({ left: 1188, top: 110 })
    expect(placeAt({ x: 400, y: 200, w: 100, h: 200 }, { x: 300, y: 250 }, 400, area).tether).toBeNull()
  })
})
