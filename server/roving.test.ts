import { describe, expect, it } from "vitest"
import { rovingGroups } from "./autofix/roving.ts"

const PICKER = `export function RoomPicker({ options }: { options: string[] }) {
  const [picked, setPicked] = useState(options[0])
  return (
    <div role="radiogroup" aria-label="Room type" className="flex gap-2">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={picked === o}
          onClick={() => setPicked(o)}
          className="h-11"
        >
          {o}
        </button>
      ))}
    </div>
  )
}`

describe("one Tab stop per group (roving tabindex)", () => {
  it("makes the picked option the only Tab stop, and the arrow keys move the choice and the focus", () => {
    const { code, changes } = rovingGroups(PICKER)
    expect(changes).toEqual([{ group: "Room type", kind: "radio group" }])
    expect(code).toContain(`<button\n          tabIndex={picked === o ? 0 : -1}\n          key={o}`)
    expect(code).toContain(`<div onKeyDown={(e) => { const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1`)
    expect(code).toContain(`setPicked(options[i])`)
    expect(code).toContain(`if (el instanceof HTMLElement) el.focus()`)
    // the rest of the code is untouched
    expect(code.replace(/ onKeyDown=\{.*?\}\}/s, "").replace("\n          tabIndex={picked === o ? 0 : -1}", "")).toBe(PICKER)
  })

  it("does tab lists with left and right only, and reads the state written either way round", () => {
    const tabs = `<div role="tablist">{tabs.map((t) => <button role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>`
    const { code, changes } = rovingGroups(tabs)
    expect(changes[0].kind).toBe("tab list")
    expect(code).toContain(`tabIndex={tab === t ? 0 : -1}`)
    expect(code).not.toContain("ArrowDown")
  })

  it("leaves any other shape to AI: done already, options written out, or state it cannot follow", () => {
    for (const other of [
      PICKER.replace(`role="radio"`, `role="radio" tabIndex={-1}`),
      PICKER.replace(`className="flex gap-2"`, `className="flex gap-2" onKeyDown={move}`),
      `<div role="radiogroup"><button role="radio" aria-checked={a}>A</button><button role="radio" aria-checked={b}>B</button></div>`,
      PICKER.replace(`onClick={() => setPicked(o)}`, `onClick={() => choose(o, true)}`),
    ])
      expect(rovingGroups(other)).toEqual({ code: other, changes: [] })
  })
})
