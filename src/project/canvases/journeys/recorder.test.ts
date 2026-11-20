import { describe, expect, it } from "vitest"
import type { MapNode } from "../map/map"
import { recordedFlow } from "./recorder"

const start: MapNode = { id: "explore", title: "Explore", kind: "page", kindGuessed: true, base: "screen-app", drive: [], component: "Explore", at: [] }

describe("a recorded flow", () => {
  it("is the start screen, then one screen per press, with plain titles and presses that add up", () => {
    const f = recordedFlow(start, [{ name: "Harbour Loft", heading: "Harbour Loft" }, { name: "I agree", heading: "Harbour Loft" }, { name: "Reserve", heading: "Sam Rivera" }], "", ["recorded-from-explore"])
    expect(f.id).toBe("recorded-from-explore-2")
    expect(f.title).toBe("Recorded from Explore")
    expect(f.screens.map((s) => s.title)).toEqual(["Explore", "Harbour Loft", "After “I agree”", "Sam Rivera"])
    expect(f.screens[3].drive).toEqual(["Harbour Loft", "I agree", "Reserve"])
    expect(f.screens[2].action).toBe("Press I agree")
    expect(new Set(f.screens.map((s) => s.id)).size).toBe(4)
  })
  it("takes the name it is given", () => {
    expect(recordedFlow(start, [{ name: "Book" }], "Book a room", []).id).toBe("recorded-book-a-room")
  })
})
