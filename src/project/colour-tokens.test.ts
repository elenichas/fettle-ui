import { describe, expect, it } from "vitest"
import { colourState, plainHex, resolveToken, themeColours } from "./colour-tokens"

// as arden-house-mobile has them: some colours are other variables
const tokens = new Map([
  ["obsidian", "#0a0c11"],
  ["ink", "#0a0c11"],
  ["ink-2", "#353b47"],
  ["ink-3", "#596070"],
  ["chalk", "#f4f5f7"],
  ["muted-foreground", "var(--ink-3)"],
  ["background", "var(--chalk)"],
  ["foreground", "var(--ink)"],
  ["ring", "var(--missing, #1c57f5)"],
  ["loop", "var(--loop)"],
])

describe("resolveToken", () => {
  it("follows variables to the colour they end at, fallbacks included", () => {
    expect(resolveToken("var(--muted-foreground)", tokens)).toBe("#596070")
    expect(resolveToken("var(--ring)", tokens)).toBe("#1c57f5")
    expect(resolveToken("#123456", tokens)).toBe("#123456")
  })
  it("gives up on a variable that never ends", () => {
    expect(resolveToken("var(--loop)", tokens)).toBeNull()
    expect(resolveToken("var(--nope)", tokens)).toBeNull()
  })
})

describe("themeColours", () => {
  const colours = themeColours(["ink", "obsidian", "ink-2", "muted-foreground", "background", "loop", "white"], tokens, plainHex)
  it("shows every colour once, with all its names, writing the variable", () => {
    expect(colours.map((c) => [c.names.join("/"), c.hex, c.css])).toEqual([
      ["ink/obsidian", "#0a0c11", "var(--ink)"],
      ["ink-2", "#353b47", "var(--ink-2)"],
      ["muted-foreground", "#596070", "var(--muted-foreground)"],
      ["background", "#f4f5f7", "var(--background)"],
      ["white", "#ffffff", "white"],
    ])
  })

  it("names what a colour is: the theme's, custom, or none", () => {
    // the component's own colour, found among the theme's by its value
    expect(colourState(undefined, "#353b47", colours, plainHex)).toEqual({ kind: "theme", name: "ink-2", hex: "#353b47", edited: false })
    expect(colourState(undefined, "#123456", colours, plainHex)).toMatchObject({ kind: "custom", edited: false })
    expect(colourState(undefined, null, colours, plainHex)).toMatchObject({ kind: "none" })
    // your edit: a theme colour by its name (an alias keeps the name you chose)
    expect(colourState("var(--obsidian)", "#0a0c11", colours, plainHex)).toMatchObject({ kind: "theme", name: "obsidian", edited: true })
    // a custom colour, and one that happens to be a theme colour's value
    expect(colourState("#e11d48", "#e11d48", colours, plainHex)).toMatchObject({ kind: "custom", hex: "#e11d48", same: undefined })
    expect(colourState("#596070", "#596070", colours, plainHex).same?.name).toBe("muted-foreground")
    expect(colourState("transparent", null, colours, plainHex)).toMatchObject({ kind: "none", edited: true })
  })
})

describe("plainHex", () => {
  it("reads hex and rgb, and treats see-through as none", () => {
    expect(plainHex("#ABC")).toBe("#aabbcc")
    expect(plainHex("rgb(53, 59, 71)")).toBe("#353b47")
    expect(plainHex("rgba(0, 0, 0, 0)")).toBeNull()
    expect(plainHex("oklch(0.5 0.1 200)")).toBeNull()
  })
})
