/** Writing one change onto a send's branch: by the canvas when it can, by Claude when it needs judgment. */
import fs from "node:fs"
import path from "node:path"
import { policyBrief } from "../../../src/project/fixes/policies.ts"
import { loggedAi } from "../../ai.ts"
import { applyDirect, directPlan } from "../../direct-fix.ts"
import { type ManualEdit, draftPath, readManual, screenWhere } from "../../drafts.ts"
import { applyMergeVariant, type MergeVariantOp } from "../../merge.ts"
import { applyOps as applyRepoOps } from "../../ops.ts"
import { applyPageDraft, isPage } from "../../page-draft.ts"
import { run } from "../../paths.ts"
import { readPolicies } from "../../project-files.ts"
import type { LoadedProject } from "../../projects.ts"
import { editLine } from "../../prompts.ts"
import { projectConfig } from "./checks.ts"
import type { SendItem } from "./state.ts"

/**
 * A screen's entry names no source (it is the app's own page): its page component is where its fix goes. Without
 * this, a screen's fix read as "a new library component", and Claude moved the whole screen into the library.
 */
function withScreenSource(p: LoadedProject, body: SendItem): SendItem {
  if (body.where || body.kind === "brief") return body
  try {
    const where = screenWhere(p, body.entry)
    return where ? { ...body, kind: "fix", where } : body
  } catch {
    return body
  }
}

function applyPrompt(p: LoadedProject, body: SendItem, branch: string, draft: string | null) {
  const library = projectConfig(p).library?.[0] ?? "the component library"
  const title = body.title ?? body.entry
  const lines = [`Apply an approved design change to this repository (a working copy on branch ${branch}).`]
  if (body.kind === "brief") lines.push(`The change for "${title}"${body.where ? ` (${body.where})` : ""}:`, body.brief ?? "")
  else {
    lines.push(`The approved version of "${title}" is in ${draft}. It was drafted in a separate canvas app: it imports this repo as "@repo/${p.id}/<path>", which here is just the repo path ("@/<path>" or a relative import).`)
    lines.push(
      body.kind === "fix" && body.where
        ? `The component lives at ${body.where.split(":")[0]} (line ${body.where.split(":")[1]}). Make it match the approved version exactly: every class, colour, size and behaviour in the draft is part of what was approved.`
        : `It is a new library component: add it to ${library}, exported under its name.`,
    )
    lines.push("Ignore the draft's default export and its `parts` export: they only exist for the canvas preview.")
  }
  lines.push(
    "Then update every place it is used so callers keep working with the new props and behaviour.",
    ...(body.note ? [`Note from the reviewer: ${body.note}`] : []),
    ...policyBrief(readPolicies(p.id)),
    "Change only what this requires. Follow the repo's code style. Do not add dependencies. Do not touch files unrelated to this change.",
    "To delete a file or folder, run `git rm -r <path>` (the only shell command available).",
    "Keep every existing export importable from where it is today: if a component moves (into the library, say), re-export it from its old file under the same name.",
    "When done, reply with one sentence listing what you changed.",
  )
  return lines.join("\n")
}

/**
 * The Edit tab's changes as an instruction: the element (its label and where it sits in the rendered component) and
 * what changed. They are CSS values and text measured on the canvas; turning them into the component's code takes
 * judgment (which class, which prop), so Claude writes them.
 */
function editsPrompt(edits: ManualEdit[]) {
  return [
    "Visual changes the reviewer made on the canvas, element by element (the selector is the element's path in the rendered component, from its root; the values are CSS):",
    ...edits.map((e) => `${editLine(e)}  [${e.selector}]`),
    "Make the component's code produce exactly these values: use the repo's own classes and the theme's tokens where one has the value, and keep everything else as it is.",
  ].join("\n")
}

/**
 * Writes one change into a worktree, and says whether AI did it. What the canvas can write by itself is written in
 * as it is (changes it proved, a fix that only changes code its file already declares, a page's own files); the rest
 * (instructions, visual edits, a fix that adds an import) is Claude's, and needs the Claude Code CLI.
 */
export async function writeChange(p: LoadedProject, sent: SendItem, bin: string | null, worktree: string, branch: string): Promise<{ summary: string; ai: boolean }> {
  const body = withScreenSource(p, sent)
  const draft = body.kind === "fix" || body.kind === "new" ? (fs.existsSync(draftPath(p.id, body.entry)) ? draftPath(p.id, body.entry) : null) : null
  const edits = body.edits ? readManual(p.id, body.entry) : []
  const claude = async (prompt: string) => {
    if (!bin) throw new Error("needs AI, and the Claude Code CLI is not installed")
    const { stdout } = await loggedAi(p.id, "apply", `Write the change into the code: ${body.title ?? body.entry}`, () =>
      run(bin, ["-p", prompt, ...(draft ? ["--add-dir", path.dirname(draft)] : []), "--allowedTools", "Read", "Glob", "Grep", "Edit(**)", "Write(**)", "Bash(git rm:*)"], { cwd: worktree, timeout: 900_000, maxBuffer: 10 * 1024 * 1024 }),
    )
    return { summary: stdout.trim().split("\n").pop() ?? "", ai: true }
  }
  // two values of a prop become one: written in by the canvas; what it cannot read from the code goes to Claude
  const merge = body.ops?.find((o): o is MergeVariantOp => o.op === "merge-variant")
  if (merge) {
    let done: { summary: string; left: string[] }
    try {
      done = applyMergeVariant(merge, worktree, p.aliasRoot)
    } catch (e) {
      // not written the plain way (cva, a map of classes): Claude makes the same merge
      return claude(`Apply an approved design change to this repository (a working copy on branch ${branch}).\n${body.brief ?? ""}\n${(e as Error).message}. Make the merge by hand: remove the value "${merge.from}" of ${merge.component}'s ${merge.prop} prop from its definition and type${merge.classes !== undefined ? `, give "${merge.into}" exactly these classes: ${merge.classes}` : ""}, and change every use of "${merge.from}" to "${merge.into}". Change nothing else. When done, reply with one sentence listing what you changed.`)
    }
    if (!done.left.length) return { summary: `${done.summary} No AI was used.`, ai: false }
    if (!bin) return { summary: `${done.summary} ${done.left.length} use${done.left.length === 1 ? "" : "s"} with a computed value ${done.left.length === 1 ? "was" : "were"} left as ${done.left.length === 1 ? "it is" : "they are"} (the code does not say which value): ${done.left.join(", ")}. Check ${done.left.length === 1 ? "it" : "them"}. No AI was used.`, ai: false }
    const more = await claude(`${merge.component}'s ${merge.prop} value "${merge.from}" was merged into "${merge.into}" on this branch, and "${merge.from}" no longer exists. These uses compute the ${merge.prop} instead of naming it, so they could not be changed by rule: ${done.left.join(", ")}. Make each of them never produce "${merge.from}" (use "${merge.into}" where it did), and change nothing else. When done, reply with one sentence listing what you changed.`)
    return { summary: `${done.summary} ${more.summary}`, ai: true }
  }
  if (Array.isArray(body.ops) && body.ops.length) return { summary: applyRepoOps(body.ops, worktree, p.aliasRoot), ai: false }
  // only the Edit tab's changes: Claude makes the component's code match them
  if (body.kind === "edits") {
    if (!edits.length) throw new Error("its visual edits were discarded")
    return claude([`Apply an approved design change to this repository (a working copy on branch ${branch}).`, `The component "${body.title ?? body.entry}"${body.where ? ` lives at ${body.where.split(":")[0]} (line ${body.where.split(":")[1]})` : ""}.`, editsPrompt(edits), ...policyBrief(readPolicies(p.id)), "Change only what this requires. Follow the repo's code style. Do not add dependencies.", "When done, reply with one sentence listing what you changed."].join("\n"))
  }
  if (body.kind === "fix" && !draft) throw new Error("its drafted fix is gone")
  // a fix and visual edits on top: Claude writes both, so the edits are not lost
  if (edits.length) return claude(`${applyPrompt(p, body, branch, draft)}\n\nOn top of the approved version:\n${editsPrompt(edits)}`)
  if (isPage(p) && body.kind === "fix" && draft) {
    const merged = await applyPageDraft(p, body.entry, worktree)
    if (merged.conflicts.length) throw new Error(`it no longer merges cleanly into ${merged.conflicts.join(", ")}: main changed the same lines since it was drafted`)
    return { summary: `Merged the approved fix into ${merged.files.join(", ")}.`, ai: false }
  }
  const plan = body.kind === "fix" && draft ? directPlan(p, draft, worktree) : null
  if (plan && "edits" in plan) {
    applyDirect(plan, worktree)
    return { summary: `Wrote the approved fix into ${plan.file} as it is (${plan.names.join(", ")}).`, ai: false }
  }
  return claude(applyPrompt(p, body, branch, draft))
}
