import { describe, expect, it } from "vitest"
import { newOffTheme, offThemeStyle } from "./theme-guard.ts"

const tokens = ["ink", "ink-2", "sea", "chalk", "stone"]

describe("the agent writes the theme's values only", () => {
  const card = `<div className="rounded-2xl bg-chalk p-4 text-[14px] text-ink-2">`
  it("refuses a colour the theme does not have: neon pink, in any spelling", () => {
    expect(newOffTheme(card, card.replace("text-ink-2", "text-pink-500"), tokens)).toEqual(["text-pink-500"])
    expect(newOffTheme(card, card.replace("bg-chalk", "bg-[#ff00ff]"), tokens)).toEqual(["#ff00ff", "bg-[#ff00ff]"])
    expect(newOffTheme(card, card.replace("bg-chalk", 'bg-chalk" style={{ color: "rgb(255, 0, 255)" }}'), tokens)).toEqual(["rgb(255, 0, 255)"])
  })
  it("refuses a size off the scales, but keeps what the code already had", () => {
    expect(newOffTheme(card, card.replace("p-4", "p-[13px]"), tokens)).toEqual(["p-[13px]"])
    expect(newOffTheme(card, card + `<p className="text-[14px]">`, tokens)).toEqual(["text-[14px]"])
    expect(newOffTheme(card, card.replace("text-ink-2", "text-ink"), tokens)).toEqual([])
    expect(newOffTheme(card, card.replace("text-[14px]", "text-sm"), tokens)).toEqual([])
  })
  it("takes the theme's own names, even ones that look like the palette", () => {
    expect(newOffTheme(card, card.replace("bg-chalk", "bg-stone"), tokens)).toEqual([])
  })
  it("checks the colours an edit action sets", () => {
    const t = [{ name: "sea", value: "#1c57f5" }]
    expect(offThemeStyle("color", "var(--sea)", t)).toBeNull()
    expect(offThemeStyle("background-color", "#1C57F5", t)).toBeNull()
    expect(offThemeStyle("padding", "13px", t)).toBeNull()
    expect(offThemeStyle("color", "#ff00ff", t)).toMatch(/not one of the theme's colours/)
    expect(offThemeStyle("color", "var(--neon)", t)).toMatch(/not one of the theme's colours/)
  })
})

describe("white and black", () => {
  it("are every theme's", () => expect(offThemeStyle("color", "white", [])).toBeNull())
})
