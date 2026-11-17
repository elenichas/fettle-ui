/**
 * The whole theme as the scan reads it, and where code departs from it (scripts/theme.mjs): the theme card shows only
 * what the theme defines; what is off it is a finding on the Theme entry.
 */
import { describe, expect, it } from "vitest"
// @ts-expect-error: a plain .mjs script, with no types
import { driftOf, shapesOf, themeOf, toPx } from "../../../scripts/theme.mjs"
import { driftNotes, withThemeDrift } from "../canvases/components/pages"
import { issueOf } from "./issues"
import { planThemeAlign, usedIn } from "./theme-align"
import { tokenOf } from "./theme-focus"
import { swapClasses } from "../../../server/ops"
import type { Page } from "../model/types"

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
  const classStrings = [
    { file: "ui.tsx", line: 4, cls: "h-12 text-[15px]" },
    { file: "a.tsx", line: 1, cls: "text-[14px] md:text-[15px] text-[13.5px]" },
    { file: "a.tsx", line: 2, cls: "rounded-t-[18px]" },
    { file: "a.tsx", line: 3, cls: "text-[#1d58f4] text-[#e8453c] bg-blue-500 bg-sea" },
  ]
  const drift = driftOf({
    theme,
    shapes: theme.shapes,
    typeSizes: [
      { value: "text-[15px]", px: 15, count: 51, at: ["ui.tsx:4"] },
      { value: "text-[14px]", px: 14, count: 3, at: ["a.tsx:1"] },
      { value: "text-[13.5px]", px: 13.5, count: 2, at: ["a.tsx:1"] },
    ],
    radii: [{ value: "rounded-t-[18px]", count: 2, at: ["a.tsx:2"] }, { value: "rounded-full", count: 70 }],
    classStrings,
    rawButtons: [
      { kind: "Pill button", label: "Book", file: "a.tsx", line: 5, cls: "h-10 rounded-xl bg-ink", looks: [{ fill: "bg-ink", outline: "none", height: 40 }] },
      { kind: "Pill button", label: "Ok", file: "a.tsx", line: 6, cls: "h-10 rounded-full bg-ink", looks: [{ fill: "bg-ink", outline: "none", height: 40 }] },
      { kind: "Pill button", label: "Go", file: "a.tsx", line: 8, cls: "h-10 bg-ink", looks: [{ fill: "bg-ink", outline: "none", height: 40 }] },
      { kind: "List row", label: "Row", file: "a.tsx", line: 7, cls: "rounded-2xl bg-white", looks: [{ fill: "bg-white", outline: "none", height: 0 }] },
    ],
    library: ["ui.tsx"],
  })
  const by = Object.fromEntries(drift.map((d: { check: string }) => [d.check, d]))
  const item = (check: string, value: string) => by[check].items.find((i: { value: string }) => i.value === value)
  it("gives each text size what it becomes: its name, the nearest step, or why the rules cannot say", () => {
    expect(item("theme-type-sizes", "text-[14px]")).toMatchObject({ to: "text-sm", how: "same", files: ["a.tsx"] })
    expect(item("theme-type-sizes", "text-[13.5px]")).toMatchObject({ to: "text-sm", how: "nearest" })
    // exactly halfway: the larger step
    const mid = item("theme-type-sizes", "text-[15px]")
    expect(mid).toMatchObject({ to: "text-base", how: "nearest", halfway: ["text-sm", "text-base"] })
    // every file it is in, including where a variant is in front of it
    expect(mid.files).toEqual(["ui.tsx", "a.tsx"])
    expect(mid.library).toBe(true)
  })
  it("names radii typed in px as the step they equal, keeping the side", () => {
    expect(item("theme-radii", "rounded-t-[18px]")).toMatchObject({ to: "rounded-t-xl", how: "same" })
  })
  it("swaps a colour only when it is the theme's, to the eye", () => {
    expect(item("theme-colours", "text-[#1d58f4]")).toMatchObject({ to: "text-sea", how: "close" })
    expect(item("theme-colours", "text-[#e8453c]").to).toBeUndefined()
    expect(item("theme-colours", "bg-blue-500").why).toBeTruthy()
    expect(by["theme-colours"].items.some((i: { value: string }) => i.value === "bg-sea")).toBe(false)
  })
  it("names hand-written buttons with other corners than the library's, not list rows", () => {
    expect(by["theme-button-corners"].items.map((i: { label: string; to: string; add?: boolean }) => [i.label, i.to, !!i.add])).toEqual([
      ["Book", "rounded-full", false],
      ["Go", "rounded-full", true],
    ])
  })
  it("becomes findings on the Theme entry only, typed as Off the theme, with the values behind them", () => {
    const pages: Page[] = [{ id: "f", title: "F", blurb: "", sections: [{ title: "T", entries: [{ id: "themes", title: "Theme", confidence: "rendered" }, { id: "x", title: "X", confidence: "rendered" }] }] }]
    const [entryTheme, other] = withThemeDrift(pages, drift)[0].sections[0].entries
    expect(entryTheme.findings).toHaveLength(4)
    expect(entryTheme.findings?.[0].items?.length).toBe(3)
    expect(other.findings).toBeUndefined()
    expect(issueOf(entryTheme.findings![0])?.id).toBe("theme-drift")
  })

  describe("planThemeAlign", () => {
    // each policy at its default (policies.ts)
    const defaults = (p: string) => (p === "colour-tokens" ? "nearest" : "snap")
    it("swaps the same value always, the nearest step under snap, and leaves the rest with a reason", () => {
      const snap = planThemeAlign(drift, defaults)
      expect(snap.swaps.map((s) => `${s.from}>${s.to}`)).toContain("text-[13.5px]>text-sm")
      expect(snap.swaps.map((s) => `${s.from}>${s.to}`)).toContain("text-[15px]>text-base")
      const keep = planThemeAlign(drift, (p) => (p === "colour-tokens" ? "nearest" : "keep"))
      expect(keep.swaps.map((s) => s.from)).toEqual(["text-[14px]", "rounded-t-[18px]", "text-[#1d58f4]"])
      expect(keep.left.find((l) => l.value === "text-[13.5px]")?.why).toContain("keeps these")
    })
    it("makes one op per file, and one per hand-written button", () => {
      const plan = planThemeAlign(drift, defaults)
      expect(plan.ops.filter((o) => o.line != null)).toEqual([
        { op: "swap-classes", file: "a.tsx", swaps: [{ from: "rounded-xl", to: "rounded-full" }], line: 5 },
        { op: "swap-classes", file: "a.tsx", swaps: [{ from: "rounded-none", to: "rounded-full" }], line: 8, add: true },
      ])
      const a = plan.ops.find((o) => o.file === "a.tsx" && o.line == null)!
      expect(a.swaps.map((w) => w.from)).toEqual(["text-[15px]", "text-[14px]", "text-[13.5px]", "rounded-t-[18px]", "text-[#1d58f4]"])
      expect(planThemeAlign(drift, defaults, ["theme-radii"]).swaps).toHaveLength(1)
    })
  })
})

describe("swapClasses", () => {
  it("swaps whole class tokens only, variants kept", () => {
    const { text, swapped } = swapClasses(`<p className="md:text-[15px] text-[15px]/6 text-[15px] x-text-[15px]">a</p>`, { op: "swap-classes", file: "a.tsx", swaps: [{ from: "text-[15px]", to: "text-base" }] })
    expect(text).toBe(`<p className="md:text-base text-[15px]/6 text-base x-text-[15px]">a</p>`)
    expect(swapped).toBe(2)
  })
  it("changes one element's tag only, and adds the class when it has none", () => {
    const src = `<div>\n  <button className="h-10 rounded-xl">A</button>\n  <button className="h-10 bg-ink">B</button>\n  <i className="rounded-xl" />\n</div>`
    const one = swapClasses(src, { op: "swap-classes", file: "a.tsx", swaps: [{ from: "rounded-xl", to: "rounded-full" }], line: 2 })
    expect(one.text).toContain(`<button className="h-10 rounded-full">A</button>`)
    expect(one.text).toContain(`<i className="rounded-xl" />`)
    const added = swapClasses(src, { op: "swap-classes", file: "a.tsx", swaps: [{ from: "rounded-none", to: "rounded-full" }], line: 3, add: true })
    expect(added.text).toContain(`<button className="h-10 bg-ink rounded-full">B</button>`)
    expect(() => swapClasses(src, { op: "swap-classes", file: "a.tsx", swaps: [{ from: "rounded-lg", to: "rounded-full" }], line: 2 })).toThrow(/main changed/)
  })
})

describe("who breaks the theme, and which token", () => {
  it("names the component each place is in: the nearest one above it in the same file", () => {
    const entries = [
      { id: "a", title: "Header", where: "x.tsx:1" },
      { id: "b", title: "Footer", where: "x.tsx:40" },
      { id: "c", title: "Other", where: "y.tsx:1" },
    ]
    expect(usedIn(["x.tsx:12", "x.tsx:45", "x.tsx:50", "z.tsx:3"], entries)).toEqual({
      components: [
        { id: "b", title: "Footer", count: 2 },
        { id: "a", title: "Header", count: 1 },
      ],
      screens: [],
      unplaced: [],
      files: [{ file: "z.tsx", count: 1 }],
    })
    // a value typed in a screen's own file is that screen's, not a component's; a component in that file keeps its own
    const withScreen = [...entries, { id: "screen-done", title: "/done", pageFile: "s.tsx" }, { id: "row", title: "Row", where: "s.tsx:30" }]
    const r = usedIn(["s.tsx:18", "s.tsx:35", "x.tsx:12"], withScreen, [{ name: "Done", file: "s.tsx", line: 8 }])
    expect(r.screens).toEqual([{ id: "screen-done", title: "/done", count: 1 }])
    expect(r.components.map((c) => c.id).sort()).toEqual(["a", "row"])
    expect(r.unplaced).toEqual([])
    // a component of the repo the canvas does not show yet is named, so it can be put on the canvas
    expect(usedIn(["z.tsx:9"], entries, [{ name: "Panel", file: "z.tsx", line: 4 }]).unplaced).toEqual([{ name: "Panel", file: "z.tsx", line: 4, count: 1 }])
  })
  it("shows a deviation on the component or screen that has it, with only its places there", () => {
    const drift = [{ level: "warn" as const, check: "theme-type-sizes", text: "Text sizes off the scale", items: [{ value: "text-[10px]", count: 3, files: ["s.tsx", "c.tsx"], at: ["s.tsx:18", "c.tsx:5", "c.tsx:40"], to: "text-xs" }] }]
    const components = [{ file: "c.tsx", line: 3 }, { file: "c.tsx", line: 30 }]
    // a screen: what is in its own file
    const onScreen = driftNotes(drift, components, undefined, ["s.tsx"])
    expect(onScreen).toHaveLength(1)
    expect(onScreen[0]).toMatchObject({ check: "theme-type-sizes", where: "s.tsx:18", items: [{ value: "text-[10px]", count: 1, at: ["s.tsx:18"], files: ["s.tsx"] }] })
    expect(onScreen[0].text).toContain("text-xs")
    // a component: from its line to the next component's in the file
    expect(driftNotes(drift, components, "c.tsx:3", undefined)[0].items![0].at).toEqual(["c.tsx:5"])
    // fixed on the canvas from the theme: gone from the component too
    expect(driftNotes(drift, components, "c.tsx:3", undefined, new Map([["theme-type-sizes", new Set(["text-[10px]"])]]))).toEqual([])
  })
  it("names the theme token a fix writes", () => {
    expect(tokenOf("theme-radii", "rounded-t-3xl")).toBe("rounded-3xl")
    expect(tokenOf("theme-colours", "text-ink-3/50")).toBe("ink-3")
    expect(tokenOf("theme-type-sizes", "text-sm")).toBe("text-sm")
  })
})
