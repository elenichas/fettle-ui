/** Writing a fix into the repo as it is, without AI (directPlan, applyDirect). */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { applyDirect, directPlan } from "./direct-fix.ts"
import type { LoadedProject } from "./projects.ts"

describe("writing a fix into the repo as it is", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-direct-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  const source = `import * as React from "react"\nimport { cn } from "@/lib/utils"\n\nconst SIZE = 44\n\nfunction Dot() {\n  return <i className="size-2" />\n}\n\nexport function Chip({ on }: { on: boolean }) {\n  return (\n    <button className={cn("text-[14px]", on && "font-bold")}>\n      <Dot />\n    </button>\n  )\n}\n\nexport default function Page() {\n  return <Chip on />\n}\n`
  const repo = path.join(dir, "repo")
  fs.mkdirSync(path.join(repo, "ui"), { recursive: true })
  fs.writeFileSync(path.join(repo, "ui/chip.tsx"), source)
  const p = { id: "demo", abs: repo, repo: "../repo" } as unknown as LoadedProject
  const draft = (body: string, imports = `import * as React from "react"\nimport { cn } from "@repo/demo/lib/utils"`, extra = "") =>
    `/**\n * Draft fix for Chip.\n * Copied from ui/chip.tsx:10. Edit it here.\n */\n${imports}\n\nfunction Dot() {\n  return <i className="size-2" />\n}\n${extra}\n${body}\n\n/** Components this draft replaces in the canvas preview. */\nexport const parts = { Chip }\n`
  const file = (name: string, text: string) => (fs.writeFileSync(path.join(dir, name), text), path.join(dir, name))
  const fixed = `export function Chip({ on }: { on: boolean }) {\n  return (\n    <button className={cn("text-sm", on && "font-bold")}>\n      <Dot />\n    </button>\n  )\n}`

  it("plans a fix that only changes code inside what the file declares, and writes exactly that", () => {
    const plan = directPlan(p, file("ok.tsx", draft(fixed)), repo)
    expect(plan).toMatchObject({ file: "ui/chip.tsx", names: ["Chip"] })
    if (!("edits" in plan)) throw new Error("expected a plan")
    const work = path.join(dir, "work")
    fs.cpSync(repo, work, { recursive: true })
    applyDirect(plan, work)
    expect(fs.readFileSync(path.join(work, "ui/chip.tsx"), "utf8")).toBe(source.replace("text-[14px]", "text-sm"))
  })
  it("includes a helper the fix changed, and keeps export keywords as the file has them", () => {
    const plan = directPlan(p, file("helper.tsx", draft(fixed).replace(`className="size-2"`, `className="size-3"`)), repo)
    expect("edits" in plan && plan.names.sort()).toEqual(["Chip", "Dot"])
    if (!("edits" in plan)) throw new Error("expected a plan")
    const work = path.join(dir, "work2")
    fs.cpSync(repo, work, { recursive: true })
    applyDirect(plan, work)
    const out = fs.readFileSync(path.join(work, "ui/chip.tsx"), "utf8")
    expect(out).toContain(`function Dot() {\n  return <i className="size-3" />`)
    expect(out).not.toContain("export function Dot")
    expect(out).toContain("export default function Page()")
  })
  it("leaves anything more to Claude, and says why", () => {
    expect(directPlan(p, file("imports.tsx", draft(fixed, `import * as React from "react"\nimport { cn } from "@repo/demo/lib/utils"\nimport { X } from "lucide-react"`)), repo)).toEqual({ reason: "the fix adds or changes imports" })
    expect(directPlan(p, file("extra.tsx", draft(fixed, undefined, "\nconst EXTRA = 1\n")), repo)).toEqual({ reason: "the fix adds or removes a helper next to the component" })
    expect(directPlan(p, file("same.tsx", draft(source.slice(source.indexOf("export function Chip"), source.indexOf("export default")).trim())), repo)).toEqual({ reason: "the fix is the same as the code the repo has" })
    expect("reason" in directPlan(p, file("two.tsx", draft(fixed).replace("parts = { Chip }", "parts = { Chip, Dot }")), repo)).toBe(true)
  })
})
