import { describe, expect, it } from "vitest"
import { restoreButtonVariants } from "./button-variant.ts"

describe("the theme's button styles: a restyled library button gets its variant back", () => {
  it("takes off the classes that cancel a filled variant's fill", () => {
    const r = restoreButtonVariants(`<Button className="bg-transparent px-2">Save</Button>`, ["Button"])
    expect(r.code).toBe(`<Button className="px-2">Save</Button>`)
    expect(r.changes[0].detail).toContain("removed bg-transparent")
  })
  it("removes the className when nothing is left, and keeps state classes (a hover look is a choice)", () => {
    expect(restoreButtonVariants(`<Button variant="primary" className="bg-transparent">Go</Button>`, ["Button"]).code).toBe(`<Button variant="primary">Go</Button>`)
    expect(restoreButtonVariants(`<Button className="hover:bg-transparent">Go</Button>`, ["Button"]).changes).toEqual([])
  })
  it("leaves bare variants and other components alone", () => {
    const code = `<Button variant="ghost" className="bg-transparent">X</Button><Card className="bg-transparent" />`
    expect(restoreButtonVariants(code, ["Button"]).code).toBe(code)
  })
})
