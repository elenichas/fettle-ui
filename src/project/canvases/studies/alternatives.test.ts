import { describe, expect, it } from "vitest"
import type { Flow } from "../flows/flows"
import { altProblems, altPrompt, isAltId } from "./alternatives"

const flow: Flow = { id: "prepare", title: "Prepare a booking", goal: "Set up the suite", screens: [{ id: "find", title: "Find your booking", base: "screen-app", drive: ["I have a booking"], component: "BookedEntry" }] }

describe("alternative files", () => {
  it("ids are short kebab-case names", () => {
    expect(isAltId("one-page")).toBe(true)
    expect(isAltId("../x")).toBe(false)
    expect(isAltId("One Page")).toBe(false)
  })
  it("a meta file needs a title and the presses to measure it by; the prototype must exist and compile", () => {
    expect(altProblems({ title: "One page", idea: "", drive: ["Save"] }, true)).toEqual([])
    expect(altProblems({ title: "One page", drive: [] }, true)).toEqual(["It does not say which controls to press (drive), so it cannot be measured."])
    expect(altProblems({ drive: ["Save"] }, false)).toEqual(["It has no title.", "Its prototype (.tsx) is missing."])
    expect(altProblems({ title: "x", drive: ["Save"] }, true, "Unexpected token")).toEqual(["Its prototype does not compile: Unexpected token"])
    expect(altProblems(null, true)).toEqual(["Its .json file could not be read."])
  })
})

describe("the prompt", () => {
  const p = altPrompt("arden", { flow, files: [{ component: "BookedEntry", file: "components/entry.tsx" }], contract: { asks: ["Booking reference", "Pillows"], ends: "Today" }, count: 2, ask: "one page" })
  it("names the only folder it may write in, and the files to read", () => {
    expect(p).toContain("src/projects/arden/alternatives/prepare/")
    expect(p).toContain("components/entry.tsx (BookedEntry)")
    expect(p).toContain("Do not change any file outside that folder.")
  })
  it("says what must be kept, in the words Fettle checks", () => {
    expect(p).toContain("it asks for “Booking reference”")
    expect(p).toContain("it asks for “Pillows”")
    expect(p).toContain("its last screen's main heading is “Today”")
  })
  it("asks for the app's own components and theme, and for the person's wish", () => {
    expect(p).toContain('"@repo/arden/')
    expect(p).toContain("The person asked for: one page")
    expect(p).toContain("Propose 2 different ways")
  })
})
