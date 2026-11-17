import { describe, expect, it } from "vitest"
import { project } from "../../__fixtures__/project"
import { reachOf, untraced, viaState } from "./flows"

describe("flows on the fixture", () => {
  it("lists scanned transitions no flow cites, leaving providers out", () => {
    expect(untraced(project).map((n) => `${n.call}@${n.line}`)).toEqual(['setView("settings")@40', 'setView("settings")@44'])
  })
  it("tells a traced step from one whose call is gone from the repo", () => {
    expect(viaState(project, { file: "src/screens/home.tsx", call: 'setView("details")' })).toBe("traced")
    expect(viaState(project, { file: "src/screens/home.tsx", call: "setSent(true)" })).toBe("changed")
    expect(viaState(project, { file: "src/screens/home.tsx", call: "setView(next)" })).toBe("unchecked")
  })
  it("finds the screens a library component reaches", () => {
    expect(reachOf(project, "Card").screens.map((s) => s.key)).toEqual(["browse/home", "browse/details", "share/start"])
  })
})
