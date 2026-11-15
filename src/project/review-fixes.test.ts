/**
 * The fixes that followed the product review (docs/reports/product-review-2026-11-15): what the canvas says when a
 * detector did not run, what Autofix may and may not change, and writing a fix into the repo without AI.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { autofixCode, lintSwaps, type AutofixConfig } from "../../vite.autofix"
import { applyDirect, directPlan, type LoadedProject } from "../../vite.canvas"
import { badgesFor } from "./badges"
import { hasLint, idiomCount, isIdiom, lintNotes, type ScanLint } from "./lint"
import { duplicateNotes } from "./pages"
import { healthOf, lintStatus } from "./project-health"
import { showCounts, showsStatus } from "./show-filter"
import type { Project } from "@/projects"

const cfg: AutofixConfig = { text: ["foreground", "muted-foreground"], surface: ["background", "muted"], border: ["border"], typeScale: [12, 14, 16, 18, 20, 24], minText: 12, radius: [4, 8], grid: 4 } as AutofixConfig
const raw = (cls: string, tokens: string) => ({ file: "a.tsx", line: 1, column: 1, rule: "no-raw-colors", message: `"${cls}" uses the raw Tailwind palette. Nearest theme tokens: ${tokens}. Use one of those, or declare --color-<name> in app/globals.css for a new color.` })
const arbitrary = (message: string) => ({ file: "a.tsx", line: 1, column: 1, rule: "no-arbitrary-values", message })

describe("Autofix rules", () => {
  it("adds classes inside a cn() call, on its own line when the call is written over several", () => {
    const one = autofixCode(`<button disabled={off} className={cn("h-11 px-4", className)}>Go</button>`, [], cfg).code
    expect(one).toContain(`className={cn("h-11 px-4", className, "disabled:`)
    expect(one).not.toContain("${cn(")
    const many = autofixCode(`<button\n  disabled={off}\n  className={cn(\n    "h-11 px-4",\n    className,\n  )}\n>Go</button>`, [], cfg).code
    expect(many).toMatch(/className,\n\s+"disabled:[^"]+",\n\s+\)\}/)
  })
  it("gives a disabled look only to a button that can be disabled, in the theme's own muted text", () => {
    const never = autofixCode(`<button onClick={go} className="h-11 px-4">Go</button>`, [], cfg)
    expect(never.code).not.toContain("disabled:")
    expect(never.changes.filter((c) => c.policy === "disabled-state")).toHaveLength(0)
    const can = autofixCode(`<button disabled={busy} className="h-11 px-4">Go</button>`, [], cfg, { "disabled-state": "muted" })
    expect(can.code).toContain("disabled:text-muted-foreground")
    expect(can.code).not.toContain("ink-3")
    expect(autofixCode(`<button {...props} className="h-11 px-4">Go</button>`, [], cfg).code).toContain("disabled:")
  })
  it("labels a field from its placeholder, never with an invented label, and never a hidden field", () => {
    expect(autofixCode(`<input type="hidden" name="redirect" value={r} />`, [], cfg).code).not.toContain("aria-label")
    expect(autofixCode(`<input name="q" />`, [], cfg).code).not.toContain("aria-label")
    expect(autofixCode(`<input name="q" placeholder="search suites..." />`, [], cfg).code).toContain(`aria-label="Search suites"`)
  })
})

describe("raw palette colours", () => {
  it("moves a grey to the theme's token for its job, and leaves a hue, saying which", () => {
    const code = `<p className="text-gray-900 bg-gray-50 hover:bg-gray-100 text-orange-500 border-gray-300">x</p>`
    const r = lintSwaps(code, [raw("text-gray-900", "text-secondary-foreground, text-foreground"), raw("bg-gray-50", "bg-sidebar, bg-background"), raw("text-orange-500", "text-destructive, text-primary"), raw("border-gray-300", "border-sidebar-border")], {}, ["foreground", "background", "border", "muted"])
    expect(r.code).toContain("text-foreground")
    expect(r.code).toContain("bg-background")
    // the nearest token belonged to the sidebar: the theme's general border token is used instead
    expect(r.code).toContain("border-border")
    expect(r.code).toContain("text-orange-500")
    expect(r.left).toEqual(["text-orange-500"])
    expect(r.changes.every((c) => c.policy === "colour-tokens")).toBe(true)
  })
  it("leaves a grey too when the theme has no general token for it", () => {
    const r = lintSwaps(`"bg-gray-800"`, [raw("bg-gray-800", "bg-sidebar")], {}, ["foreground"])
    expect(r.changes).toHaveLength(0)
    expect(r.left).toEqual(["bg-gray-800"])
  })
})

describe("lint idioms", () => {
  const none = (cls: string) => arbitrary(`"${cls}" hardcodes an off-token value. Use a theme token or scale value instead.`)
  it("does not report a value that has no scale to move to", () => {
    for (const cls of ["z-[var(--z-sheet)]", "max-h-[90svh]", "pb-[max(env(safe-area-inset-bottom),16px)]", "transition-[background-color,color]", "active:scale-[0.98]", "min-h-[100svh]", "w-[calc(100%-2rem)]"]) expect(isIdiom(none(cls)), cls).toBe(true)
  })
  it("still reports one-off sizes, with or without a suggestion", () => {
    expect(isIdiom(none("backdrop-blur-[2px]"))).toBe(false)
    expect(isIdiom(arbitrary('"text-[15px]" hardcodes an off-token value. Nearest on the scale: text-sm (14px), text-base (16px).'))).toBe(false)
    expect(isIdiom(arbitrary('"max-w-[440px]" hardcodes an off-token value. Use "max-w-110" instead (same value, on the scale).'))).toBe(false)
  })
  it("keeps the count honest, and shows findings kept from an older scan", () => {
    const lint: ScanLint = { ran: false, tool: "@shadcn/lint", reason: "not installed (npm run setup:ui-lint)", stale: { commit: "abc1234" }, findings: [none("z-[var(--z-sheet)]"), none("backdrop-blur-[2px]")] }
    expect(idiomCount(lint)).toBe(1)
    expect(hasLint(lint)).toBe(true)
    expect(lintNotes(lint, [{ file: "a.tsx", line: 1 }], "a.tsx:1")).toHaveLength(1)
    expect(hasLint({ ...lint, stale: undefined, findings: [] })).toBe(false)
  })
})

describe("what the canvas says when a detector did not run", () => {
  const project = (lint: ScanLint | undefined) => ({ manifest: { id: "p", name: "P" }, config: { repo: "../p" }, scan: { lint } }) as unknown as Project
  it("names a missing linter and a failed one, not a repo it does not apply to", () => {
    expect(lintStatus(project({ ran: false, tool: "@shadcn/lint", reason: "not installed (npm run setup:ui-lint)", findings: [] })).state).toBe("missing")
    expect(healthOf(project({ ran: false, tool: "@shadcn/lint", reason: "not installed (npm run setup:ui-lint)", findings: [] })).map((p) => [p.id, p.command])).toEqual([["lint", "npm run setup:ui-lint"]])
    expect(healthOf(project({ ran: false, tool: "@shadcn/lint", reason: "it failed: boom", findings: [] }))[0].title).toMatch(/failed/)
    expect(healthOf(project({ ran: false, tool: "@shadcn/lint", reason: "the repo does not use Tailwind v4, which the linter needs", findings: [] }))).toEqual([])
    expect(healthOf(project({ ran: true, tool: "@shadcn/lint", version: "1", findings: [] }))).toEqual([])
  })
  it("says the findings are old when they were kept from an earlier scan", () => {
    const p = project({ ran: false, tool: "@shadcn/lint", reason: "not installed (npm run setup:ui-lint)", stale: { commit: "abc1234" }, findings: [arbitrary('"text-[15px]" hardcodes an off-token value.')] })
    expect(healthOf(p)[0].effect).toMatch(/older scan, at abc1234/)
    expect(lintStatus(p).text).toMatch(/showing 1 from abc1234/)
  })
  it("names the repo's packages when none are installed", () => {
    const [p] = healthOf(project(undefined), { branch: "main", watch: "main", local: "a", remote: "a", dirty: false, behind: false, lastCheck: "", packages: { missing: true, install: "pnpm install" } })
    expect([p.id, p.command, p.where]).toEqual(["packages", "pnpm install", "../p"])
  })
})

describe("badges, duplicates and the Show filter", () => {
  it("shows a decision to keep a variant next to where the fix stands", () => {
    expect(badgesFor("approved", { status: "variant", note: "Keep as a variant of OptionRow" }, [], true).map((b) => b.text)).toEqual(["Approved", "Variant", "No issues"])
    expect(badgesFor("fix-drafted", { status: "merge" }, [], true).map((b) => b.text)).toEqual(["Draft", "Merge", "No issues"])
  })
  it("puts a note on each of two components written twice, naming the other", () => {
    const groups = [[{ name: "Row", file: "a.tsx", line: 10, props: "{ label: string }" }, { name: "Line", file: "b.tsx", line: 20, props: "{ label: string }" }]]
    const [n] = duplicateNotes(groups, { where: "a.tsx:10", title: "Row" })
    expect(n.text).toMatch(/^Duplicate of Line \(b\.tsx:20\)/)
    expect(n.check).toBe("duplicate")
    expect(duplicateNotes(groups, { where: "c.tsx:1", title: "Other" })).toEqual([])
    expect(duplicateNotes(groups, { where: "b.tsx:1", title: "Line", inPlace: { component: "Line", screens: [] } })).toHaveLength(1)
  })
  it("filters by where a component stands, and counts each choice", () => {
    expect(showsStatus("draft", "fix-drafted")).toBe(true)
    expect(showsStatus("draft", "needs-fix")).toBe(false)
    expect(showsStatus("all", "needs-fix")).toBe(true)
    expect(showCounts(["needs-fix", "fix-drafted", "fix-drafted", "ok", "checking"])).toMatchObject({ all: 5, open: 1, draft: 2, clean: 1, unchecked: 1, approved: 0 })
  })
})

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
