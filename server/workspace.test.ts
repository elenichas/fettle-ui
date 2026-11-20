/**
 * The canvas workspace (server/workspace.ts): fixes made on the canvas are changed copies of the repo's files, made
 * again from the repo's own whenever a change is added or undone; the repo is never written.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-ws-"))
process.env.CANVAS_STATE = path.join(tmp, "state")
const repo = path.join(tmp, "repo")
fs.mkdirSync(path.join(repo, "c"), { recursive: true })
const original = `<p className="text-[15px] rounded-[28px]">a</p>\n<button className="h-10 rounded-xl">b</button>\n`
fs.writeFileSync(path.join(repo, "c/a.tsx"), original)
const { rebuild, readWorkspace } = await import("./workspace")
const p = { id: "demo", abs: repo }
const change = (id: string, check: string, ops: unknown[]) => ({ id, title: id, at: "", check, ops, files: [], swapped: 0 }) as never

describe("workspace", () => {
  const type = change("t", "theme-type-sizes", [{ op: "swap-classes", file: "c/a.tsx", swaps: [{ from: "text-[15px]", to: "text-base" }] }])
  const radii = change("r", "theme-radii", [{ op: "swap-classes", file: "c/a.tsx", swaps: [{ from: "rounded-[28px]", to: "rounded-3xl" }] }])
  const button = change("b", "theme-button-corners", [{ op: "swap-classes", file: "c/a.tsx", swaps: [{ from: "rounded-xl", to: "rounded-full" }], line: 2 }])
  const copy = () => fs.readFileSync(path.join(process.env.CANVAS_STATE!, "workspace/demo/c/a.tsx"), "utf8")
  it("adds up changes in a copy of the file, and leaves the repo alone", () => {
    const out = rebuild(p, [type, radii, button])
    expect(out.map((c) => [c.id, c.swapped, c.files])).toEqual([
      ["t", 1, ["c/a.tsx"]],
      ["r", 1, ["c/a.tsx"]],
      ["b", 1, ["c/a.tsx"]],
    ])
    expect(copy()).toBe(`<p className="text-base rounded-3xl">a</p>\n<button className="h-10 rounded-full">b</button>\n`)
    expect(fs.readFileSync(path.join(repo, "c/a.tsx"), "utf8")).toBe(original)
    expect(readWorkspace("demo").files).toEqual(["c/a.tsx"])
  })
  it("undoes one change by making the others again from the repo", () => {
    rebuild(p, [type, button])
    expect(copy()).toBe(`<p className="text-base rounded-[28px]">a</p>\n<button className="h-10 rounded-full">b</button>\n`)
  })
  it("drops a change that finds nothing to change (main has it already), and the copy with it", () => {
    expect(rebuild(p, [change("x", "theme-radii", [{ op: "swap-classes", file: "c/a.tsx", swaps: [{ from: "rounded-[99px]", to: "rounded-full" }] }])])).toEqual([])
    expect(fs.existsSync(path.join(process.env.CANVAS_STATE!, "workspace/demo/c/a.tsx"))).toBe(false)
  })
})

describe("a colour added to the theme", () => {
  it("goes on :root and in @theme, so its class exists", async () => {
    const { addToken } = await import("./ops")
    const css = `:root {\n  --sea: #1c57f5;\n}\n@theme inline {\n  --color-sea: var(--sea);\n}\n`
    expect(addToken(css, "surface-red", "#ff0000")).toBe(`:root {\n  --sea: #1c57f5;\n\n  --surface-red: #ff0000;\n}\n@theme inline {\n  --color-sea: var(--sea);\n\n  --color-surface-red: var(--surface-red);\n}\n`)
    expect(addToken(":root { --a: #000; }", "b", "oklch(0.75 0.15 150)")).toContain("@theme inline {\n  --color-b: var(--b);\n}")
    expect(() => addToken(css, "sea", "#000")).toThrow(/already has/)
    expect(() => addToken(css, "x", "red; } body { color: red")).toThrow()
  })
})

describe("buttons replaced by library components, on the canvas before they are sent", () => {
  const screen = `import { useState } from "react"\n\nexport function Booking() {\n  return (\n    <div>\n      <button className="h-11 rounded-full bg-success px-6 mt-2">Pay later</button>\n      <button type="button" className="h-9 rounded-full px-3" onClick={close}>Back</button>\n    </div>\n  )\n}\n`
  fs.writeFileSync(path.join(repo, "c/booking.tsx"), screen)
  const replace = (line: number) => ({ op: "replace-button", file: "c/booking.tsx", line, component: "Button", props: { variant: "default" }, from: "c/ui/button.tsx" })
  const copy = () => fs.readFileSync(path.join(process.env.CANVAS_STATE!, "workspace/demo/c/booking.tsx"), "utf8")
  it("shows two buttons in one file as the library's, with one import, and leaves the repo alone", () => {
    const out = rebuild(p, [change("k", "buttons-replaced", [replace(6), replace(7)])])
    expect(out.map((c) => [c.id, c.swapped, c.files])).toEqual([["k", 2, ["c/booking.tsx"]]])
    const text = copy()
    expect(text).toContain(`<Button variant="default" className="mt-2">Pay later</Button>`)
    expect(text).toContain(`<Button variant="default" type="button" onClick={close}>Back</Button>`)
    expect(text.match(/import \{ Button \}/g)).toHaveLength(1)
    expect(fs.readFileSync(path.join(repo, "c/booking.tsx"), "utf8")).toBe(screen)
  })
  it("and sends the same edits to a checkout: two buttons in one file, the import after them", async () => {
    const { applyOps } = await import("./ops")
    const checkout = fs.mkdtempSync(path.join(tmp, "send-"))
    fs.mkdirSync(path.join(checkout, "c"), { recursive: true })
    fs.writeFileSync(path.join(checkout, "c/booking.tsx"), screen)
    applyOps([replace(6), replace(7)] as never, checkout, "")
    expect(fs.readFileSync(path.join(checkout, "c/booking.tsx"), "utf8")).toBe(copy())
  })
})

