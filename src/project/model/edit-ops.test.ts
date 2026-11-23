import { describe, expect, it } from "vitest"
import { blueprintFor, editLibrary, invalidOp, moveTarget, shiftSelector, toBase, toHtml, toJsx } from "./edit-ops"
import { applyManualOps, manualOps, type ManualEdit } from "./manual"

const R = "#root > section:nth-child(1)"

describe("selectors by position", () => {
  it("move along when an element is added or taken out before them, and only those", () => {
    expect(shiftSelector(`${R} > p:nth-child(2) > b:nth-child(1)`, R, 1, 1)).toBe(`${R} > p:nth-child(3) > b:nth-child(1)`)
    expect(shiftSelector(`${R} > h2:nth-child(1)`, R, 1, 1)).toBe(`${R} > h2:nth-child(1)`)
    expect(shiftSelector(`#root > div:nth-child(2)`, R, 0, 1)).toBe(`#root > div:nth-child(2)`)
    expect(shiftSelector(`${R} > p:nth-child(3)`, R, 2, -1)).toBe(`${R} > p:nth-child(2)`)
  })
  it("name an element where the code draws it, without the elements added in the edit layer", () => {
    const edits: ManualEdit[] = [{ selector: `${R} > button:nth-child(1)`, label: "Button", styles: {}, add: { kind: "button", html: "<button></button>" } }]
    expect(toBase(`${R} > p:nth-child(3)`, edits)).toBe(`${R} > p:nth-child(2)`)
    expect(toBase(`${R} > button:nth-child(1)`, edits)).toBeNull()
  })
  it("a move's place counts the parent's children without the element itself", () => {
    expect(moveTarget(`${R} > p:nth-child(2)`, R, 3)).toBe(4)
    expect(moveTarget(`${R} > p:nth-child(2)`, R, 0)).toBe(0)
    expect(moveTarget(`${R} > p:nth-child(2)`, `${R} > div:nth-child(3)`, 1)).toBe(1)
  })
})

describe("what an insert is made of", () => {
  const lib = editLibrary("shop", { libraryButtons: [{ name: "Button", file: "src/components/button.tsx", base: "inline-flex h-11 rounded-md", props: {} }] })
  it("a project whose Button has no variants gets its Button as it is", () => {
    const b = blueprintFor({ op: "insert", parent: R, kind: "button", text: "Add to bag" }, lib)
    expect(b).toMatchObject({ tag: "button", cls: "inline-flex h-11 rounded-md", jsx: { name: "Button", from: "@repo/shop/src/components/button", props: {} } })
    expect(toJsx(b as never)).toBe("<Button>Add to bag</Button>")
    expect(toHtml(b as never)).toBe('<button class="inline-flex h-11 rounded-md">Add to bag</button>')
  })
  it("words with braces or angle brackets are written so the code still parses", () => {
    expect(toJsx({ tag: "p", cls: "", text: "a {b} <c>", label: "" })).toBe(`<p>a {"{"}b{"}"} {"<"}c{">"}</p>`)
  })
  it("an image has a placeholder until its address is set, and no theme means plain theme-less defaults", () => {
    const img = blueprintFor({ op: "insert", parent: R, kind: "image" }, editLibrary("x", {}))
    expect(toHtml(img as never)).toMatch(/^<img class="h-40 w-full rounded-xl object-cover" src="data:image\/svg\+xml/)
  })
  it("the shape of each op is checked before anything is done", () => {
    expect(invalidOp({ op: "style", selector: "a", styles: { color: 1 } })).toMatch(/styles/)
    expect(invalidOp({ op: "insert", parent: "a", kind: "button", index: -1 })).toMatch(/index/)
    expect(invalidOp({ op: "move", selector: "a", parent: "b", index: 0 })).toBeNull()
  })
})

describe("structure travels with the edits when several people edit", () => {
  it("an added element and a deleted one are property changes like any other, applied on the server's copy", () => {
    const prev: ManualEdit[] = [{ selector: `${R} > p:nth-child(1)`, label: "p", styles: { color: "red" } }]
    const next: ManualEdit[] = [
      { selector: `${R} > p:nth-child(1)`, label: "p", styles: { color: "red", display: "none" }, hidden: "removed" },
      { selector: `${R} > button:nth-child(2)`, label: "Button", styles: {}, add: { kind: "button", html: "<button>Go</button>" } },
    ]
    const ops = manualOps(prev, next)
    expect(applyManualOps(prev, ops).edits).toEqual(next)
    // and back
    expect(applyManualOps(next, manualOps(next, prev)).edits).toEqual(prev)
  })
})
