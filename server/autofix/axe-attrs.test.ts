import { describe, expect, it } from "vitest"
import { fixAxeAttrs } from "./axe-attrs.ts"

describe("Autofix for axe's mechanical rules", () => {
  it("turns a positive tabindex into 0", () => {
    const r = fixAxeAttrs(`<div tabIndex={3}>a</div><span tabindex="2">b</span><a tabIndex={-1}>c</a>`, [{ rule: "tabindex", attr: 'tabindex="3"' }])
    expect(r.code).toBe(`<div tabIndex={0}>a</div><span tabIndex="0">b</span><a tabIndex={-1}>c</a>`)
    expect(r.changes).toHaveLength(2)
  })
  it("suffixes a duplicate id, keeping the first", () => {
    expect(fixAxeAttrs(`<input id="email" /><label htmlFor="email" /><input id="email" />`, [{ rule: "duplicate-id", attr: 'id="email"' }]).code).toBe(`<input id="email" /><label htmlFor="email" /><input id="email-2" />`)
  })
  it("removes an invalid or unknown ARIA attribute, and only that one", () => {
    expect(fixAxeAttrs(`<button aria-pressed="maybe" aria-label="Save">x</button>`, [{ rule: "aria-valid-attr-value", attr: 'aria-pressed="maybe"' }]).code).toBe(`<button aria-label="Save">x</button>`)
    expect(fixAxeAttrs(`<div aria-foo={x} role="note" />`, [{ rule: "aria-valid-attr", attr: "aria-foo" }]).code).toBe(`<div role="note" />`)
  })
  it("changes nothing axe did not find", () => {
    const code = `<div tabIndex={3} aria-pressed="maybe" />`
    expect(fixAxeAttrs(code, []).code).toBe(code)
  })
})
