import { describe, expect, it } from "vitest"
import { nameControl } from "./autofix/name-control.ts"

const code = `export function PasswordField() {
  return (
    <div>
      <button type="submit">Save</button>
      <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)} className="size-4">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2" /></svg>
      </button>
    </div>
  )
}`

describe("Autofix: a name for a control that has none", () => {
  it("names the one control without a name, and leaves named ones alone", () => {
    const r = nameControl(code, "Show password")
    expect(r.code).toContain('<button aria-label="Show password" type="button" aria-pressed={shown}')
    expect(r.code).toContain('<button type="submit">Save</button>')
    expect(r.changes).toHaveLength(1)
  })
  it("changes nothing when it cannot tell which control, when there is none, or when the name is not one", () => {
    const two = code.replace('<button type="submit">Save</button>', '<button type="submit"><Icon /></button>')
    expect(nameControl(two, "Show password")).toMatchObject({ code: two, changes: [] })
    const none = code.replace('aria-pressed={shown}', 'aria-label="Show" aria-pressed={shown}')
    expect(nameControl(none, "Show password").why).toMatch(/no control without a name/)
    expect(nameControl(code, 'Show "it"').changes).toEqual([])
    // a button whose words come from an expression has a name
    expect(nameControl(`<button>{label}</button>`, "Go").changes).toEqual([])
  })
})
