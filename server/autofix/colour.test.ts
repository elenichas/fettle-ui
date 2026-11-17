import { describe, expect, it } from "vitest"
import { parseColour, resolveToken } from "./colour.ts"

describe("parseColour", () => {
  it("reads every way a theme writes a solid colour", () => {
    expect(parseColour("#fff")).toEqual([255, 255, 255])
    expect(parseColour("#1c57f5")).toEqual([28, 87, 245])
    expect(parseColour("#1c57f5ff")).toEqual([28, 87, 245])
    expect(parseColour("rgb(28 87 245)")).toEqual([28, 87, 245])
    expect(parseColour("rgba(28, 87, 245, 1)")).toEqual([28, 87, 245])
    expect(parseColour("hsl(0 0% 100%)")).toEqual([255, 255, 255])
    expect(parseColour("hsl(0, 100%, 50%)")).toEqual([255, 0, 0])
    // shadcn's bare HSL: "222.2 47.4% 11.2%" is shadcn's default primary, #0f172a
    expect(parseColour("222.2 47.4% 11.2%")).toEqual([15, 23, 42])
    // shadcn's Tailwind v4 tokens: oklch(0.205 0 0) is its default primary, #171717
    expect(parseColour("oklch(0.205 0 0)")).toEqual([23, 23, 23])
    expect(parseColour("oklch(100% 0 0)")).toEqual([255, 255, 255])
    expect(parseColour("oklch(0.628 0.2577 29.23)")).toEqual([255, 0, 0])
    expect(parseColour("oklab(0 0 0)")).toEqual([0, 0, 0])
    expect(parseColour("white")).toEqual([255, 255, 255])
  })
  it("is not a colour when it is see-through, a reference or not a colour at all", () => {
    for (const v of ["#0008", "#1c57f580", "rgb(0 0 0 / 50%)", "oklch(1 0 0 / 10%)", "hsla(0, 0%, 0%, 0.5)", "transparent", "var(--sea)", "linear-gradient(red, blue)", "12px", "oklch(none 0 0)"]) expect(parseColour(v), v).toBeNull()
  })
})

describe("resolveToken", () => {
  const tokens = new Map([
    ["sea", "#1c57f5"],
    ["primary", "var(--sea)"],
    ["ring", "var(--primary)"],
    ["lost", "var(--nowhere, #000)"],
    ["loop", "var(--loop)"],
  ])
  it("follows var(--…) to the value it names, through aliases and fallbacks", () => {
    expect(resolveToken("ring", tokens)).toBe("#1c57f5")
    expect(resolveToken("lost", tokens)).toBe("#000")
    expect(resolveToken("loop", tokens)).toBeNull()
    expect(resolveToken("missing", tokens)).toBeNull()
  })
})
