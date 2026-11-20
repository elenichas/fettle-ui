import { describe, expect, it } from "vitest"
import { lineHas } from "./draft-codes"

describe("lineHas", () => {
  it("finds a class with brackets and commas in it, and only whole classes", () => {
    const code = `  "shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.12)]",\n  <p className="text-xs text-ink-3">`
    expect(lineHas(code, ["shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.12)]"])).toBe(true)
    expect(lineHas(code, ["text-xs", "text-ink-3"])).toBe(true)
    expect(lineHas(code, ["text-ink"])).toBe(false)
    expect(lineHas(code, ["text-[12px]"])).toBe(false)
  })
})
