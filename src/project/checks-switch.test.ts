import { describe, expect, it } from "vitest"
import { panelShows, parseShown, serializeShown } from "./checks-switch"

describe("checks shown", () => {
  it("round-trips each of the four choices", () => {
    for (const components of [false, true]) for (const logic of [false, true]) expect(parseShown(serializeShown({ components, logic }))).toEqual({ components, logic })
  })
  it("reads the old on/off switch", () => {
    expect(parseShown("1")).toEqual({ components: true, logic: true })
    expect(parseShown("0")).toEqual({ components: false, logic: false })
    expect(parseShown(null)).toEqual({ components: false, logic: false })
  })
  it("shows both in the panel when the toolbar shows neither", () => {
    expect(panelShows({ components: false, logic: false })).toEqual({ components: true, logic: true })
    expect(panelShows({ components: false, logic: true })).toEqual({ components: false, logic: true })
  })
})
