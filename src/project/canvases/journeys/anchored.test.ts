import { describe, expect, it } from "vitest"
import { placeCard } from "./anchored"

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
