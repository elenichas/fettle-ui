import { describe, expect, it } from "vitest"
import { BARE, looksOf, nearestVariant, variantsOf } from "./button-style"

const lib = [{ name: "Button", base: "inline-flex h-9 rounded-md", props: { variant: { default: { cls: "bg-primary text-primary-foreground" }, secondary: { cls: "bg-secondary text-secondary-foreground" }, ghost: { cls: "hover:bg-accent" } } } }]

describe("one of the theme's button styles", () => {
  it("reads a look's fill and text, without states", () => {
    expect(looksOf("h-11 rounded-full bg-success px-6 text-sm font-semibold text-white hover:bg-success/90")).toEqual({ fill: "bg-success", text: "text-white" })
  })
  it("knows which variants are meant to be bare", () => {
    expect(["outline", "ghost", "link"].every((v) => BARE.test(v))).toBe(true)
    expect(BARE.test("default")).toBe(false)
  })
  it("leaves a hand-written button that matches a variant to the scan's 'use the library's button'", () => {
    expect(nearestVariant("px-4 bg-primary text-primary-foreground", variantsOf(lib))).toEqual({ match: true })
  })
  it("names the nearest variant for one that matches none", () => {
    expect(nearestVariant("bg-success text-white", variantsOf(lib))).toEqual({ match: false, nearest: "Button default" })
    expect(nearestVariant("bg-emerald-500 text-secondary-foreground", variantsOf(lib))).toEqual({ match: false, nearest: "Button secondary" })
  })
  it("says nothing when the scan knows no variants", () => {
    expect(nearestVariant("bg-success text-white", variantsOf([{ name: "Button", base: "h-9" }]))).toBeNull()
  })
})
