import { describe, expect, it } from "vitest"
import { alignButtonCorners } from "./autofix/button-corners.ts"

const code = `export function Done() {
  return (
    <div>
      <Button variant="secondary">Resend</Button>
      <button type="button" className="h-11 rounded-none bg-primary px-6">Confirm</button>
    </div>
  )
}`

describe("Autofix: a hand-written button's corners", () => {
  it("gives the button the library button's corners, and leaves library buttons alone", () => {
    const r = alignButtonCorners(code, [{ value: "rounded-none", to: "rounded-md", how: "library", label: "Confirm" }], {})
    expect(r.code).toContain('className="h-11 rounded-md bg-primary px-6"')
    expect(r.code).toContain('<Button variant="secondary">')
    expect(r.changes).toEqual([{ rule: "Off the theme", detail: "button “Confirm”: rounded-none → rounded-md (the library button's corners)", policy: "shape" }])
  })
  it("changes nothing when the policy keeps shapes, or the code no longer has the buttons the scan counted", () => {
    const item = { value: "rounded-none", to: "rounded-md", how: "library" }
    expect(alignButtonCorners(code, [item], { shape: "keep" }).code).toBe(code)
    expect(alignButtonCorners(code, [item, item], {}).code).toBe(code)
  })
})
