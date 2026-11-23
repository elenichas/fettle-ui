import { describe, expect, it } from "vitest"
import { fixText } from "./panel-checks"

const roving = "Make the group one Tab stop: Tab lands on the chosen option and the arrow keys change it. Autofix does this when the group is written the usual way. Try it: click the preview and press Tab, then the arrow keys."

describe("To fix follows the fix offered", () => {
  it("keeps what Autofix does when Autofix is offered", () => {
    expect(fixText(roving, "autofix")).toBe(roving)
  })
  it("says why the rules can't act, and what to use instead, when Autofix is not offered", () => {
    const ai = fixText(roving, "agent")
    expect(ai).not.toContain("Autofix does this")
    expect(ai).toContain("Try it:")
    expect(ai).toMatch(/AI fix does it/)
    expect(fixText("Use the theme's sizes. Autofix moves each to the nearest one.", "edit")).toBe("Use the theme's sizes. Autofix's rules can't change this one as it is written, so make the change in Edit: the checks run again as you go.")
  })
  it("leaves a text that promises nothing as it is", () => {
    expect(fixText("Give it a name.", "agent")).toBe("Give it a name.")
  })
})
