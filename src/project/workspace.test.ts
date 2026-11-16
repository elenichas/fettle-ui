/**
 * The canvas workspace (vite.workspace.ts): fixes made on the canvas are changed copies of the repo's files, made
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
const { rebuild, readWorkspace } = await import("../../vite.workspace")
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
