import { describe, expect, it } from "vitest"
import { colourVerdict, deltaE, lintOwns, nearestColour, nearestStep, sizeVerdict } from "./theme-check"

const palette = [
  { name: "foreground", rgba: [33, 33, 33, 1] as [number, number, number, number] },
  { name: "primary", rgba: [37, 99, 235, 1] as [number, number, number, number] },
]

describe("the render check against the theme", () => {
  it("measures colour differences as people see them", () => {
    expect(deltaE([255, 255, 255, 1], [255, 255, 255, 1])).toBe(0)
    expect(deltaE([0, 0, 0, 1], [255, 255, 255, 1])).toBeGreaterThan(99)
  })
  it("matches a colour to the theme's nearest token: exact, typed by hand, near, or none close", () => {
    expect(colourVerdict(nearestColour([33, 33, 33, 1], palette)!.d)).toBe("exact")
    expect(nearestColour([38, 36, 36, 1], palette)).toMatchObject({ name: "foreground" })
    expect(colourVerdict(nearestColour([38, 36, 36, 1], palette)!.d)).toBe("token")
    expect(colourVerdict(nearestColour([42, 40, 40, 1], palette)!.d)).toBe("near")
    expect(colourVerdict(nearestColour([220, 40, 40, 1], palette)!.d)).toBe("off")
  })
  it("matches sizes to the scale: 1px off is the step typed by hand, 2px would change it, more is none close", () => {
    const type = [{ name: "text-sm", px: 14 }, { name: "text-base", px: 16 }, { name: "text-2xl", px: 24 }]
    expect(nearestStep(15, type)).toMatchObject({ d: 1 })
    expect(sizeVerdict(nearestStep(16, type)!.d)).toBe("exact")
    expect(sizeVerdict(nearestStep(15, type)!.d)).toBe("token")
    expect(sizeVerdict(nearestStep(21, type)!.d)).toBe("off")
    expect(sizeVerdict(2)).toBe("near")
  })
  it("leaves to shadcn lint on Tailwind what it points at: arbitrary values, raw palette classes, inline styles", () => {
    expect(lintOwns("p-4 text-[#ff0000]", "", "colour")).toBe(true)
    expect(lintOwns("bg-red-500", "", "colour")).toBe(true)
    expect(lintOwns("hover:text-white", "", "colour")).toBe(true)
    expect(lintOwns("bg-primary text-primary-foreground", "", "colour")).toBe(false)
    expect(lintOwns("", "color: #7a5200", "colour")).toBe(true)
    expect(lintOwns("rounded-[7px] p-[13px]", "", "size")).toBe(true)
    expect(lintOwns("rounded-md p-4 text-sm", "", "size")).toBe(false)
  })
})
