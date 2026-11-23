import { describe, expect, it } from "vitest"
import { editLibrary, findLayer, type EditLayers, type EditOp, type LayerNode } from "../src/project/model/edit-ops.ts"
import type { ManualEdit } from "../src/project/model/manual.ts"
import { classesFor, radiusSteps } from "./autofix/edit-classes.ts"
import { ensureImport } from "./autofix/edit-structure.ts"
import { runEditOps } from "./edit-ops.ts"

const code = `import { cn } from "@repo/x/lib/utils"

export function Offer({ title, extras }: { title: string; extras: string[] }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl glass p-4">
      <h2 className="text-[22px] font-semibold">{title}</h2>
      <p className="text-[15px] text-ink-2">Two nights by the sea.</p>
      <div className="flex gap-2">
        <span className="text-sm">A</span>
        <span className="text-sm">B</span>
      </div>
      <ul className="list-none">
        {extras.map((x) => <li key={x}>{x}</li>)}
      </ul>
    </section>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Offer }
`
const R = "#root > section:nth-child(1)"
const node = (selector: string, tag: string, cls: string, children: LayerNode[] = [], extra: Partial<LayerNode> = {}): LayerNode => ({ selector, tag, cls, name: tag, author: "Offer", children, ...extra })
const layers: EditLayers = {
  roots: [
    node(R, "section", "flex flex-col gap-3 rounded-2xl glass p-4", [
      node(`${R} > h2:nth-child(1)`, "h2", "text-[22px] font-semibold", [], { text: "Sea view" }),
      node(`${R} > p:nth-child(2)`, "p", "text-[15px] text-ink-2", [], { text: "Two nights by the sea." }),
      node(`${R} > div:nth-child(3)`, "div", "flex gap-2", [node(`${R} > div:nth-child(3) > span:nth-child(1)`, "span", "text-sm", [], { text: "A" }), node(`${R} > div:nth-child(3) > span:nth-child(2)`, "span", "text-sm", [], { text: "B" })]),
      node(`${R} > ul:nth-child(4)`, "ul", "list-none", [node(`${R} > ul:nth-child(4) > li:nth-child(1)`, "li", "")]),
    ], { name: "Offer" }),
  ],
}
const lib = editLibrary("x", {
  libraryButtons: [{ name: "Button", file: "components/ui.tsx", base: "inline-flex rounded-full", props: { variant: { primary: { cls: "bg-ink text-white hover:bg-ink-2" }, sea: { cls: "bg-sea text-white hover:bg-sea-deep" }, ghost: { cls: "bg-transparent" } }, size: { md: { cls: "h-12 px-5" } } } }],
  surfaces: [{ fill: "glass", radius: "rounded-2xl", pad: "p-4", count: 5 }],
  typeSizes: [{ value: "text-[15px]", px: 15, count: 50 }, { value: "text-[26px]", px: 26, count: 9 }],
})
const theme = { tokens: ["sea", "ink", "primary"], typeSteps: { sm: 14 }, radiusSteps: { lg: 14, "2xl": 16 } }
const run = (ops: EditOp[], o: { code?: string | null; layers?: EditLayers | null; edits?: ManualEdit[] } = {}) =>
  runEditOps({ code: o.code === undefined ? code : o.code, component: "Offer", layers: o.layers === undefined ? layers : o.layers, edits: o.edits ?? [], ops, lib, theme })

describe("adding from the library and theme, written into the code", () => {
  it("adds the app's Button in its primary variant, with its import, where it was asked", () => {
    const r = run([{ op: "insert", parent: R, index: 3, kind: "button", text: "Book now" }])
    expect(r.result).toMatchObject({ applied: 1, inCode: 1, visual: 0, refused: [] })
    expect(r.code).toContain(`      </div>\n      <Button variant="primary">Book now</Button>\n      <ul className="list-none">`)
    expect(r.code).toContain(`import { Button } from "@repo/x/components/ui"`)
    const added = findLayer(r.layers, `${R} > button:nth-child(4)`)!.node
    expect(added).toMatchObject({ tag: "button", cls: "inline-flex rounded-full bg-ink text-white hover:bg-ink-2 h-12 px-5", instance: { name: "Button", variant: "primary" } })
    expect(findLayer(r.layers, `${R} > ul:nth-child(5)`)).not.toBeNull()
  })
  it("then the fill and radius the person chose are written on that Button, its words change, and it moves", () => {
    const btn = `${R} > button:nth-child(5)`
    const r = run([
      { op: "insert", parent: R, kind: "button", text: "Book now" },
      { op: "style", selector: btn, styles: { "background-color": "var(--sea)", "border-radius": "16px" } },
      { op: "text", selector: btn, text: "Reserve" },
      { op: "move", selector: btn, parent: R, index: 0 },
    ])
    expect(r.result).toMatchObject({ applied: 4, inCode: 4, visual: 0, refused: [] })
    expect(r.code).toContain(`    <section className="flex flex-col gap-3 rounded-2xl glass p-4">\n      <Button variant="primary" className="bg-sea rounded-2xl">Reserve</Button>\n      <h2`)
    expect(r.code!.match(/<Button/g)).toHaveLength(1)
    expect(r.edits).toEqual([])
    expect(findLayer(r.layers, `${R} > button:nth-child(1)`)!.node.text).toBe("Reserve")
  })
  it("switches an existing Button's variant with props, keeping its other props", () => {
    const withClick = code.replace("<span className=\"text-sm\">A</span>", "<Button variant=\"primary\" onClick={go}>A</Button>")
    const tree: EditLayers = JSON.parse(JSON.stringify(layers))
    tree.roots[0].children[2].children[0] = { ...tree.roots[0].children[2].children[0], tag: "button", cls: "inline-flex", author: "Button", instance: { name: "Button", variant: "primary" } }
    const r = run([{ op: "props", selector: `${R} > div:nth-child(3) > button:nth-child(1)`, props: { variant: "ghost" } }], { code: withClick, layers: tree })
    expect(r.result.inCode).toBe(1)
    expect(r.code).toContain(`<Button variant="ghost" onClick={go}>A</Button>`)
    const bad = run([{ op: "props", selector: `${R} > div:nth-child(3) > button:nth-child(1)`, props: { variant: "loud" } }], { code: withClick, layers: tree })
    expect(bad.result.refused[0].why).toMatch(/no "loud" variant/)
  })
  it("a card is the theme's surface holding a heading and text", () => {
    const r = run([{ op: "insert", parent: R, index: 0, kind: "card", text: "Breakfast" }])
    expect(r.code).toContain(`      <div className="flex flex-col gap-2 rounded-2xl glass p-4">\n        <h3 className="text-2xl font-semibold">Breakfast</h3>\n        <p className="text-sm">Text</p>\n      </div>\n      <h2`)
  })
  it("deletes, duplicates and reorders the JSX that draws an element", () => {
    const removed = run([{ op: "remove", selector: `${R} > p:nth-child(2)` }])
    expect(removed.code).not.toContain("Two nights")
    expect(removed.code).toContain(`{title}</h2>\n      <div className="flex gap-2">`)
    const dup = run([{ op: "duplicate", selector: `${R} > div:nth-child(3) > span:nth-child(1)` }])
    expect(dup.code).toContain(`<span className="text-sm">A</span>\n        <span className="text-sm">A</span>\n        <span className="text-sm">B</span>`)
    const moved = run([{ op: "move", selector: `${R} > div:nth-child(3) > span:nth-child(2)`, parent: `${R} > div:nth-child(3)`, index: 0 }])
    expect(moved.code).toContain(`<span className="text-sm">B</span>\n        <span className="text-sm">A</span>`)
    const out = run([{ op: "move", selector: `${R} > p:nth-child(2)`, parent: `${R} > div:nth-child(3)`, index: 2 }])
    expect(out.code).toContain(`<span className="text-sm">B</span>\n        <p className="text-[15px] text-ink-2">Two nights by the sea.</p>\n      </div>`)
    expect(findLayer(out.layers, `${R} > div:nth-child(2) > p:nth-child(3)`)).not.toBeNull()
  })
  it("keeps the edits on other elements pointing at them when the structure changes", () => {
    const edits: ManualEdit[] = [{ selector: `${R} > div:nth-child(3) > span:nth-child(2)`, label: "B", styles: { translate: "4px 0px" } }]
    const r = run([{ op: "remove", selector: `${R} > p:nth-child(2)` }], { edits })
    expect(r.edits).toEqual([{ ...edits[0], selector: `${R} > div:nth-child(2) > span:nth-child(2)` }])
  })
})

describe("a component drawn several times on its frame (its samples)", () => {
  // the same code draws two samples: a change to the code is a change to both
  const second = JSON.parse(JSON.stringify(layers.roots[0]).replaceAll("#root > section:nth-child(1)", "#root > section:nth-child(2)")) as LayerNode
  const two: EditLayers = { roots: [layers.roots[0], second] }
  const S2 = "#root > section:nth-child(2)"
  it("keeps the edits in the other sample on their elements, and its layers in step", () => {
    const edits: ManualEdit[] = [{ selector: `${S2} > div:nth-child(3)`, label: "row", styles: { translate: "4px 0px" } }]
    const r = run([{ op: "insert", parent: R, index: 0, kind: "heading", text: "New" }, { op: "remove", selector: `${R} > p:nth-child(3)` }], { layers: two, edits })
    expect(r.result.inCode).toBe(2)
    // +1 for the heading, -1 for the paragraph: in both samples
    expect(r.edits).toEqual([{ ...edits[0], selector: `${S2} > div:nth-child(3)` }])
    expect(findLayer(r.layers, `${S2} > h2:nth-child(1)`)!.node.text).toBe("New")
    expect(findLayer(r.layers, `${S2} > p:nth-child(3)`)).toBeNull()
  })
  it("moves an element in both samples, with what was changed on it", () => {
    const edits: ManualEdit[] = [{ selector: `${S2} > p:nth-child(2)`, label: "p", styles: { translate: "0px 2px" } }]
    const r = run([{ op: "move", selector: `${R} > p:nth-child(2)`, parent: R, index: 0 }], { layers: two, edits })
    expect(r.edits.map((e) => e.selector)).toEqual([`${S2} > p:nth-child(1)`])
    expect(findLayer(r.layers, `${S2} > h2:nth-child(2)`)).not.toBeNull()
  })
})

describe("elements whose classes are computed", () => {
  const title = `export function SectionTitle({ children, action, className }) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-4", className)}>
      <h2 className="font-display text-[26px] text-ink">{children}</h2>
      {action}
    </div>
  )
}

export const parts = { SectionTitle }
`
  const T = "#root > div:nth-child(1)"
  const tree: EditLayers = { roots: [{ selector: T, tag: "div", cls: "mb-3 flex items-end justify-between gap-4 mt-6", name: "SectionTitle", author: "SectionTitle", children: [{ selector: `${T} > h2:nth-child(1)`, tag: "h2", cls: "font-display text-[26px] text-ink", name: "h2", author: "SectionTitle", children: [] }] }] }
  const go = (ops: EditOp[]) => runEditOps({ code: title, component: "SectionTitle", layers: tree, edits: [], ops, lib, theme })
  it("are found by what a class-merging call always gives them, and take a class there", () => {
    const r = go([{ op: "style", selector: T, styles: { "background-color": "var(--sea)" } }])
    expect(r.result.inCode).toBe(1)
    expect(r.code).toContain(`className={cn("mb-3 flex items-end justify-between gap-4 bg-sea", className)}`)
  })
  it("take a new child after the ones the code draws", () => {
    const r = go([{ op: "insert", parent: T, kind: "button", text: "See all" }])
    expect(r.result.inCode).toBe(1)
    expect(r.code).toContain(`{children}</h2>\n      <Button variant="primary">See all</Button>\n      {action}`)
  })
})

describe("what the rules cannot reach stays in the edit layer", () => {
  it("adding among a list the code draws with map: an element added in the edit layer, drawn at once", () => {
    const r = run([{ op: "insert", parent: `${R} > ul:nth-child(4)`, kind: "text", text: "Late checkout" }])
    expect(r.result).toMatchObject({ applied: 1, inCode: 0, visual: 1 })
    expect(r.code).toBe(code)
    expect(r.edits).toEqual([{ selector: `${R} > ul:nth-child(4) > p:nth-child(2)`, label: "Text “Late checkout”", styles: {}, add: { kind: "text", html: '<p class="text-sm">Late checkout</p>', jsx: '<p className="text-sm">Late checkout</p>', text: "Late checkout" } }])
  })
  it("with no code at all, every op is visual: a move hides it and draws a copy where it goes", () => {
    const r = run([{ op: "move", selector: `${R} > p:nth-child(2)`, parent: R, index: 0 }], { code: null })
    expect(r.result).toMatchObject({ visual: 1, inCode: 0 })
    expect(r.edits).toEqual([
      { selector: `${R} > p:nth-child(3)`, label: "p", styles: { display: "none" }, hidden: "moved" },
      { selector: `${R} > p:nth-child(1)`, label: "p", styles: {}, add: { kind: "move", from: `${R} > p:nth-child(2)` } },
    ])
  })
  it("a copy names what it copies where the code draws it, past the elements added before it", () => {
    const r = run(
      [
        { op: "insert", parent: R, index: 0, kind: "heading" },
        { op: "duplicate", selector: `${R} > p:nth-child(3)` },
      ],
      { code: null },
    )
    expect(r.edits.map((e) => [e.selector, e.add?.from ?? e.add?.kind])).toEqual([
      [`${R} > h2:nth-child(1)`, "heading"],
      [`${R} > p:nth-child(4)`, `${R} > p:nth-child(2)`],
    ])
  })
  it("deleting an element the code draws hides it; deleting an added one takes it out", () => {
    const r = run([{ op: "insert", parent: R, index: 0, kind: "rectangle" }, { op: "remove", selector: `${R} > div:nth-child(1)` }, { op: "remove", selector: `${R} > p:nth-child(2)` }], { code: null })
    expect(r.edits).toEqual([{ selector: `${R} > p:nth-child(2)`, label: "p", styles: { display: "none" }, hidden: "removed" }])
  })
  it("refuses what cannot be done, and says why", () => {
    const r = run([
      { op: "insert", parent: R, kind: "button", variant: "loud" },
      { op: "remove", selector: R },
      { op: "nudge", selector: R } as unknown as EditOp,
      { op: "insert", parent: R, kind: "component", component: "Nowhere" },
    ])
    expect(r.result.applied).toBe(0)
    expect(r.result.refused.map((x) => x.why)).toEqual([
      expect.stringContaining('no "loud" variant'),
      expect.stringContaining("component itself cannot be deleted"),
      expect.stringContaining("Unknown edit"),
      expect.stringContaining("no component called Nowhere"),
    ])
  })
})

describe("classes for the Editor's fields", () => {
  it("reads the theme's radius steps from its CSS", () => {
    expect(radiusSteps(":root{--radius: 0.875rem;} @theme inline { --radius-sm: calc(var(--radius) - 4px); --radius-lg: var(--radius); --radius-xl: 1.125rem; }")).toMatchObject({ sm: 10, lg: 14, xl: 18, "2xl": 16 })
  })
  it("writes radius, padding and gap on the scale, and leaves what is off it", () => {
    const r = classesFor({ "border-radius": "14px", "padding-left": "16px", "padding-right": "16px", "padding-top": "6px", gap: "10px", "padding-bottom": "7px" }, theme)
    expect(r.set.map((s) => s.cls)).toEqual(["rounded-lg", "gap-2.5", "px-4", "pt-1.5"])
    expect(r.rest).toEqual({ "padding-bottom": "7px" })
  })
  it("imports a component once, next to the other imports", () => {
    const once = ensureImport(code, "Button", "@repo/x/components/ui")
    expect(ensureImport(once, "Button", "@repo/x/components/ui")).toBe(once)
    expect(ensureImport(`import { Chip } from "@repo/x/components/ui"\n`, "Button", "@repo/x/components/ui")).toBe(`import { Chip, Button } from "@repo/x/components/ui"\n`)
  })
})

describe("the agent's selectors and every op from its route", () => {
  it("finds an element by a CSS selector or by its words, as querySelector would", () => {
    const r = run([
      { op: "remove", selector: "section > p" },
      { op: "text", selector: "h2:has-text('Sea view')", text: "Sea and sky" },
      { op: "move", selector: 'span:contains("B")', parent: "div.flex.gap-2", index: 0 },
    ])
    // (the heading's words are {title} in the code: a visual edit)
    expect(r.result).toMatchObject({ applied: 3, inCode: 2, visual: 1, refused: [] })
    expect(r.code).not.toContain("Two nights")
    expect(r.code).toContain(`<span className="text-sm">B</span>\n        <span className="text-sm">A</span>`)
  })
  it("refuses a selector that names nothing, with the elements it can name", () => {
    const r = run([{ op: "duplicate", selector: ".card-that-is-not-there" }])
    expect(r.result.applied).toBe(0)
    expect(r.result.refused[0].why).toMatch(/Nothing in the component matches ".card-that-is-not-there"/)
    expect(r.result.refused[0].why).toContain(`${R} > p:nth-child(2)  (p “Two nights by the sea.”)`)
  })
  it("with no layers, takes only selectors by position (a CSS rule could hide every button on the frame)", () => {
    const r = run([{ op: "remove", selector: "button" }, { op: "remove", selector: `${R} > p:nth-child(2)` }], { layers: null, code: null })
    expect(r.result.refused[0].why).toMatch(/layers are not known yet/)
    expect(r.result.visual).toBe(1)
    expect(r.edits).toEqual([{ selector: `${R} > p:nth-child(2)`, label: "p:nth-child(2)", styles: { display: "none" }, hidden: "removed" }])
  })
  it("switches the variant of a button added in the edit layer only, making it again", () => {
    const r = run([{ op: "insert", parent: `${R} > ul:nth-child(4)`, kind: "button", text: "Later" }, { op: "props", selector: `${R} > ul:nth-child(4) > button:nth-child(2)`, props: { variant: "ghost" } }])
    expect(r.result).toMatchObject({ applied: 2, visual: 2 })
    expect(r.edits[0].add).toMatchObject({ variant: "ghost", text: "Later", jsx: '<Button variant="ghost">Later</Button>' })
    expect(r.edits[0].add!.html).toContain("bg-transparent")
  })
  it("adds a heading and a card on the type scale and the theme's surface, never a picked size", () => {
    const r = run([{ op: "insert", parent: R, index: 0, kind: "heading" }, { op: "insert", parent: R, index: 0, kind: "card" }])
    expect(r.code).not.toMatch(/text-\[/.source.replace("\\[", "\\[\\d"))
    expect(r.code).toContain('<h2 className="text-2xl font-semibold">Heading</h2>')
  })
})
