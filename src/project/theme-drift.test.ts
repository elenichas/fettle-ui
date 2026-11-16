/**
 * The whole theme as the scan reads it, and where code departs from it (scripts/theme.mjs): the theme card shows only
 * what the theme defines; what is off it is a finding on the Theme entry.
 */
import { describe, expect, it } from "vitest"
// @ts-expect-error: a plain .mjs script, with no types
import { driftOf, shapesOf, themeOf, toPx } from "../../scripts/theme.mjs"
import { withThemeDrift } from "./pages"
import { issueOf } from "./issues"
import type { Page } from "./types"

const css = `
@import 'tailwindcss';
@custom-variant dark (&:is(.dark *));
/* the brand: one blue */
:root {
  --sea: #1c57f5;
  --ink: #0a0c11;
  --primary: var(--sea);
  --card: white;
  --radius: 0.875rem;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
}
@theme inline {
  --font-sans: Inter, sans-serif;
  --color-sea: var(--sea);
  --color-primary: var(--primary);
  --radius-sm: calc(var(--radius) - 4px);
  --radius-xl: 1.125rem;
  --z-sheet: 50;
}
/* Frosted glass. */
@utility glass {
  background: white;
}
`

describe("themeOf", () => {
  const t = themeOf(css)
  it("splits the palette from the roles, and resolves each role to its colour", () => {
    expect(t.colours.palette.map((c: { name: string }) => c.name)).toEqual(["sea", "ink"])
    expect(t.colours.palette.find((c: { name: string }) => c.name === "ink").class).toBe(false)
    expect(t.colours.roles).toEqual([
      { name: "primary", value: "var(--sea)", resolved: "#1c57f5", ref: "sea", class: true },
      { name: "card", value: "white", resolved: "white", ref: undefined, class: false },
    ])
  })
  it("keeps Tailwind's steps the app does not set, and works out the ones it does", () => {
    expect(t.typeScale.from).toBe("tailwind")
    expect(t.typeScale.steps.find((s: { name: string }) => s.name === "text-sm").px).toBe(14)
    const r = Object.fromEntries(t.radii.steps.map((s: { name: string; px: number; from: string }) => [s.name, [s.px, s.from]]))
    expect(r["rounded-sm"]).toEqual([10, "app"])
    expect(r["rounded-xl"]).toEqual([18, "app"])
    expect(r["rounded-md"]).toEqual([6, "tailwind"])
    expect(t.radii.base).toEqual({ value: "0.875rem", px: 14 })
  })
  it("reads fonts, easing, layers, utilities and a dark variant with nothing in it", () => {
    expect(t.fonts).toEqual([{ name: "font-sans", value: "Inter, sans-serif" }])
    expect(t.easing).toEqual([{ name: "ease-out", value: "cubic-bezier(0.22, 1, 0.36, 1)" }])
    expect(t.layers).toEqual([{ name: "z-sheet", value: "50" }])
    expect(t.utilities).toEqual([{ name: "glass", note: "Frosted glass." }])
    expect(t.appearances).toEqual([])
    expect(t.darkVariant).toBe(true)
  })
  it("works out lengths", () => {
    expect(toPx("calc(var(--r) - 2px)", { r: "1rem" })).toBe(14)
    expect(toPx("auto")).toBeNull()
  })
})

describe("driftOf", () => {
  const theme = { ...themeOf(css), shapes: shapesOf([{ name: "Button", file: "ui.tsx", line: 4, base: "inline-flex rounded-full", props: { size: { md: { cls: "h-12 text-[15px]", height: 48 } } } }]) }
  const drift = driftOf({
    theme,
    shapes: theme.shapes,
    typeSizes: [
      { value: "text-[15px]", px: 15, count: 51, at: ["ui.tsx:4"] },
      { value: "text-[14px]", px: 14, count: 3, at: ["a.tsx:1"] },
    ],
    radii: [{ value: "rounded-t-[18px]", count: 2, at: ["a.tsx:2"] }, { value: "rounded-full", count: 70 }],
    classStrings: [{ file: "a.tsx", line: 3, cls: "text-[#0b0d12] bg-blue-500 bg-sea" }],
    rawButtons: [
      { kind: "Pill button", label: "Book", file: "a.tsx", line: 5, cls: "h-10 rounded-xl bg-ink", looks: [{ fill: "bg-ink", outline: "none", height: 40 }] },
      { kind: "Pill button", label: "Ok", file: "a.tsx", line: 6, cls: "h-10 rounded-full bg-ink", looks: [{ fill: "bg-ink", outline: "none", height: 40 }] },
      { kind: "List row", label: "Row", file: "a.tsx", line: 7, cls: "rounded-2xl bg-white", looks: [{ fill: "bg-white", outline: "none", height: 0 }] },
    ],
    library: ["ui.tsx"],
  })
  const by = Object.fromEntries(drift.map((d: { check: string }) => [d.check, d]))
  it("names text sizes off the scale with the nearest step, and says when the library itself uses one", () => {
    expect(by["theme-type-sizes"].text).toContain("15px ×51, nearest text-sm")
    expect(by["theme-type-sizes"].text).toContain("text-[14px] is text-sm")
    expect(by["theme-type-sizes"].text).toContain("The library uses 15px too")
  })
  it("names radii typed in px as the step they equal, keeping the side", () => {
    expect(by["theme-radii"].text).toContain("rounded-t-[18px] ×2, same as rounded-t-xl")
  })
  it("names colours outside the theme, and the theme colour a hex is close to", () => {
    expect(by["theme-colours"].text).toContain("text-[#0b0d12] ×1, close to ink")
    expect(by["theme-colours"].text).toContain("bg-blue-500 ×1")
    expect(by["theme-colours"].text).not.toContain("bg-sea")
  })
  it("names hand-written buttons with other corners than the library's, not list rows", () => {
    expect(by["theme-button-corners"].text).toContain("rounded-xl ×1")
    expect(by["theme-button-corners"].items).toHaveLength(1)
  })
  it("becomes findings on the Theme entry only, typed as Off the theme", () => {
    const pages: Page[] = [{ id: "f", title: "F", blurb: "", sections: [{ title: "T", entries: [{ id: "themes", title: "Theme", confidence: "rendered" }, { id: "x", title: "X", confidence: "rendered" }] }] }]
    const [entryTheme, other] = withThemeDrift(pages, drift)[0].sections[0].entries
    expect(entryTheme.findings).toHaveLength(4)
    expect(entryTheme.findings?.[0]).not.toHaveProperty("items")
    expect(other.findings).toBeUndefined()
    expect(issueOf(entryTheme.findings![0])?.id).toBe("theme-drift")
  })
})
