/**
 * Consolidation without guessing: the measured comparison of a button and its replacement, the edits the canvas
 * writes into a repo by itself, and what the Overview says about the library.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { applyOps, placementOnly, replaceButton, withImport } from "../../../server/ops"
import { compareLooks, describeDiffs, measurable, proofOf } from "./look-proof"
import { libraryHealth } from "../canvases/overview/overview-canvas"
import { suggestLibraryFile } from "../panel/panel-actions"

const look = (o: Record<string, string> = {}) => ({ width: "78px", height: "48px", "padding-left": "16px", "padding-right": "16px", "background-color": "rgb(10, 12, 17)", color: "rgb(255, 255, 255)", "font-size": "14px", "border-top-width": "0px", "border-right-width": "0px", "border-bottom-width": "0px", "border-left-width": "0px", "border-top-color": "rgb(1, 2, 3)", ...o })

describe("proof that two things look the same", () => {
  it("is identical when nothing measurable differs, give or take a pixel of rounding", () => {
    expect(proofOf("<Button>", look(), look({ width: "78.6px" })).identical).toBe(true)
    // a border colour is not a difference where there is no border to see
    expect(compareLooks(look(), look({ "border-top-color": "rgb(9, 9, 9)" }))).toEqual([])
  })
  it("names what differs, in the words a person uses", () => {
    const p = proofOf("<Button size=\"md\">", look(), look({ "padding-left": "20px", "padding-right": "20px", "font-size": "15px", height: "44px" }))
    expect(p.identical).toBe(false)
    expect(describeDiffs(p.diffs)).toBe("size (48px → 44px tall), padding, type")
    expect(describeDiffs(compareLooks(look(), look({ "background-color": "rgb(0, 102, 204)" })))).toBe("fill")
  })
  it("only measures a button whose own classes carry its look", () => {
    expect(measurable("flex h-12 rounded-full bg-obsidian px-4 text-white")).toBe(true)
    expect(measurable("")).toBe(false)
    expect(measurable("text-link")).toBe(false)
  })
})

describe("edits the canvas writes by itself", () => {
  const source = `"use client"\nimport { useState } from "react"\nimport { Chip } from "@/components/ui"\n\nexport function Today() {\n  return (\n    <div>\n      <button\n        key={q.label}\n        onClick={() => go(q)}\n        className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-obsidian px-4 md:ml-auto text-white"\n      >\n        <Icon /> {q.label}\n      </button>\n      <button type="button" className="h-9 px-3" onClick={close} />\n    </div>\n  )\n}\n`
  const op = { op: "replace-button" as const, file: "components/tabs/today.tsx", line: 8, component: "Button", props: { size: "md", variant: "dark" }, from: "components/ui.tsx" }
  it("renames the tag, adds the props, drops the look and keeps where it sits", () => {
    const out = replaceButton(source, op, "")
    expect(out).toContain(`<Button size="md" variant="dark"\n        key={q.label}\n        onClick={() => go(q)}\n        className="shrink-0 md:ml-auto"\n      >\n        <Icon /> {q.label}\n      </Button>`)
    // the other button is untouched, and the import joins the one the file already has
    expect(out).toContain(`<button type="button" className="h-9 px-3" onClick={close} />`)
    expect(out).toContain(`import { Chip, Button } from "@/components/ui"`)
  })
  it("handles a self-closing button, and one with no classes", () => {
    expect(replaceButton(source, { ...op, line: 15, props: {} }, "")).toContain(`<Button type="button" onClick={close} />`)
    expect(replaceButton(`<button onClick={a}>x</button>`, { ...op, line: 1, props: {} }, "")).toContain(`<Button onClick={a}>x</Button>`)
  })
  it("refuses what is not an edit: classes computed in code, or a button that moved", () => {
    expect(() => replaceButton(`<button className={cn("a", on && "b")}>x</button>`, { ...op, line: 1 }, "")).toThrow(/computes its classes in code/)
    expect(() => replaceButton(source, { ...op, line: 3 }, "")).toThrow(/no <button> at/)
  })
  it("adds an import the way the file writes its own", () => {
    expect(withImport(`import a from "./a"\n\nexport const x = 1\n`, "src/pages/home.tsx", "Button", "src/components/ui/button.tsx")).toContain(`import { Button } from "../components/ui/button"\n`)
    expect(withImport(`import a from '@/lib/a';\n`, "src/pages/home.tsx", "Button", "src/components/ui/button.tsx", "src")).toContain(`import { Button } from '@/components/ui/button';`)
    expect(withImport(`import { Button } from "@/x"\n`, "a.tsx", "Button", "x.tsx", "")).toBe(`import { Button } from "@/x"\n`)
    expect(withImport(`import {\n  A,\n  B,\n} from "./ui"\n`, "src/a.tsx", "C", "src/ui.tsx")).toContain(`import {\n  A,\n  B,\n  C,\n} from "./ui"`)
  })
  it("keeps only placement classes", () => {
    expect(placementOnly("flex h-12 shrink-0 -mx-2 lg:col-span-2 absolute top-2 bg-ink text-white w-full")).toBe("shrink-0 -mx-2 lg:col-span-2 absolute top-2 w-full")
  })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-ops-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  it("carries operations out in a checkout, and stays inside it", () => {
    fs.mkdirSync(path.join(dir, "components/tabs"), { recursive: true })
    fs.mkdirSync(path.join(dir, "kit"), { recursive: true })
    fs.writeFileSync(path.join(dir, "components/tabs/today.tsx"), source)
    fs.writeFileSync(path.join(dir, "kit/a.tsx"), "export {}")
    const said = applyOps([op, { op: "remove", path: "kit" }], dir, "")
    expect(said).toMatch(/Replaced 1 hand-written button with Button in components\/tabs\/today\.tsx\. Removed kit\. No AI was used\./)
    expect(fs.existsSync(path.join(dir, "kit"))).toBe(false)
    expect(fs.readFileSync(path.join(dir, "components/tabs/today.tsx"), "utf8")).toContain("</Button>")
    expect(() => applyOps([{ op: "remove", path: "../outside" }], dir)).toThrow(/not in the repo/)
    expect(() => applyOps([{ ...op, component: "x; rm" }], dir)).toThrow()
  })
})

describe("the library, in numbers and in guidance", () => {
  it("says how much of the UI comes from the library", () => {
    const h = libraryHealth({ rawButtons: [1, 2, 3, 4], libraryButtons: [{ name: "Button" }], usage: [{ name: "Button" }, { name: "Button" }, { name: "Card" }, { name: "Button" }, { name: "Button" }, { name: "Button" }, { name: "Button" }], duplicates: [[]], unusedKit: { dir: "components/ui", files: 57, importedBy: ["hooks/use-toast.ts"] } }, 3)
    expect(h).toMatchObject({ fromLibrary: 6, byHand: 4, share: 60, groups: 3, duplicates: 1, unused: null })
    expect(libraryHealth({ unusedKit: { dir: "kit", files: 3, importedBy: [] } }, 0)).toMatchObject({ share: null, unused: { dir: "kit", files: 3 } })
  })
  it("suggests the library file nearest to where a component lives", () => {
    const lib = ["components/aspra/ui.tsx", "components/viewer/time-of-day.tsx", "components/aspra/shared.tsx"]
    const comps = [{ name: "A", file: "components/aspra/ui.tsx" }, { name: "B", file: "components/aspra/ui.tsx" }, { name: "C", file: "components/aspra/shared.tsx" }]
    expect(suggestLibraryFile(lib, "components/aspra/tabs/today.tsx", comps)).toBe("components/aspra/ui.tsx")
    expect(suggestLibraryFile(lib, "components/viewer/panel.tsx", comps)).toBe("components/viewer/time-of-day.tsx")
  })
})

import { CLOSE, closestOf, combos, distanceOf } from "./look-proof"

describe("the closest library variant, by measurement", () => {
  const before = look()
  it("counts each kind of difference once, by how much it matters and how big it is", () => {
    // drift: a few pixels of padding and a pixel of type
    expect(distanceOf(compareLooks(before, look({ "padding-left": "20px", "padding-right": "20px", "font-size": "15px" })))).toBe(2)
    // another shape: a quarter larger or more
    expect(distanceOf(compareLooks(before, look({ width: "140px" })))).toBe(5)
    // another colour is another button
    expect(distanceOf(compareLooks(before, look({ "background-color": "rgb(0, 102, 204)" })))).toBe(3)
    expect(distanceOf([])).toBe(0)
  })
  it("picks the nearest of the candidates, and knows when it is close", () => {
    const best = closestOf(before, [
      { component: "Button", props: { variant: "light" }, target: "<Button variant=\"light\">", look: look({ "background-color": "rgb(255, 255, 255)", color: "rgb(0, 0, 0)" }) },
      { component: "Button", props: { variant: "dark" }, target: "<Button variant=\"dark\">", look: look({ "padding-left": "20px", "padding-right": "20px" }) },
      { component: "IconButton", props: {}, target: "<IconButton>", look: look({ width: "44px", height: "44px" }) },
    ])!
    expect([best.target, best.distance, best.identical]).toEqual(['<Button variant="dark">', 1, false])
    expect(best.distance <= CLOSE).toBe(true)
    expect(closestOf(before, [])).toBeNull()
  })
  it("lists every way to set a component's variants", () => {
    expect(combos({ variant: ["a", "b"], size: ["x", "y", "z"] })).toHaveLength(6)
    expect(combos({})).toEqual([{}])
    expect(combos({ variant: ["a", "b", "c"] }, 2)).toHaveLength(2)
  })
})
