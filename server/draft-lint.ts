/**
 * shadcn lint on a draft fix: when a component is changed on the canvas (Autofix, AI fix, the Edit tab), just its
 * drafted file is linted again, so its design count follows the fix without a rescan. Optional, like the scan's lint:
 * nothing when tools/ui-lint is not installed, or when the linter did not run on this project (not Tailwind v4).
 */
import fs from "node:fs"
import path from "node:path"
import { isIdiom, lintNote, type LintFinding } from "../src/project/model/lint.ts"
import type { Note } from "../src/project/model/types.ts"
import { root } from "./paths.ts"

const tool = path.join(root, "tools/ui-lint")

/**
 * repo: the checkout in use; file: the draft; source: the repo file it stands for ("src/components/card.tsx"). The
 * draft's code is linted as that file, so the repo's theme and components judge it.
 */
export async function draftLint(project: string, repo: string, file: string, source?: string): Promise<Note[]> {
  if (!source || !fs.existsSync(path.join(tool, "node_modules", "@shadcn", "lint"))) return []
  try {
    const scan = JSON.parse(fs.readFileSync(path.join(root, "src/projects", project, "scan.json"), "utf8")) as { lint?: { ran?: boolean } }
    if (!scan.lint?.ran) return []
    const cj = path.join(repo, "components.json")
    const ui = fs.existsSync(cj) ? (JSON.parse(fs.readFileSync(cj, "utf8")) as { aliases?: { ui?: string } }).aliases?.ui : undefined
    const { lintCode } = (await import(path.join(tool, "lint.mjs"))) as { lintCode: (repo: string, file: string, code: string, o: { ui?: string }) => Promise<LintFinding[]> }
    return (await lintCode(repo, source, fs.readFileSync(file, "utf8"), { ui })).filter((f) => !isIdiom(f)).map(lintNote)
  } catch {
    return []
  }
}
