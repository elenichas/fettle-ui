/** Sending changes to the repo: what waits to be sent (the outbox), what each send did, and its pull request. */
import fs from "node:fs"
import path from "node:path"
import { draftPath, readManual } from "./drafts.ts"
import type { Op } from "./ops.ts"
import { run, stateDir } from "./paths.ts"
import { readScan } from "./project-files.ts"
import type { LoadedProject } from "./projects.ts"

/* ───────────────────────── applying to the repo ───────────────────────── */

/** Fixes applied to a repo branch: .canvas/applied/<project>.json (git-ignored), keyed by draft key. */
export type RepoChecks = { ok: boolean; ran: string[]; output?: string }
export type Pushed = { at: string; remote: string; sha: string; pr?: string; note?: string }
export type AppliedRecord = {
  entry: string
  /** Whether Claude wrote the change (false: the approved fix was written in as it is). */
  ai?: boolean
  /** The branch it was sent on was pushed (Send to repo): where, at which commit, and its pull request when one was opened. */
  pushed?: Pushed
  /** The canvas entry id (decisions are keyed by it). */
  id?: string
  title?: string
  kind?: ApplyKind
  branch: string
  sha: string
  worktree: string
  at: string
  files: string[]
  state: "running" | "done" | "error"
  summary?: string
  error?: string
  /** The repo's own checks (typecheck, lint) on the branch. */
  checks?: RepoChecks
  /** Merged into main and rescanned: the draft was retired. */
  retired?: string
  removes?: boolean
  /** What was sent for it. */
  request?: SendItem
}
/**
 * What Apply asks of the repo:
 * - fix: make the component match the approved draft
 * - new: add the drafted component to the library
 * - brief: follow written instructions (remove a component, merge duplicates, consolidate buttons, move a helper into the library)
 */
export type ApplyKind = "fix" | "new" | "brief"
export type ApplyRequest = { project: string; entry: string; id?: string; title?: string; where?: string; note?: string; kind: ApplyKind; brief?: string; /** It deletes the component: once merged there is nothing left to check. */ removes?: boolean; /** changes written in without AI (server/ops.ts): when given, they are the whole change */ ops?: Op[] }
/** One change in a send: what Apply asked before, or only the Edit tab's changes (edits), or a fix with them on top. */
export type SendItem = Omit<ApplyRequest, "kind"> & { kind: ApplyKind | "edits"; /** the Edit tab's changes go too (read from drafts/<entry>.manual.json) */ edits?: boolean }
/** A send, as the canvas shows it: the branch, each change and how it went, the checks, the push and its pull request. */
export type SendRecord = {
  id: string
  branch: string
  title: string
  at: string
  state: "running" | "done" | "error"
  /** what it is doing now, while it runs */
  step?: string
  worktree: string
  items: Array<{ entry: string; title: string; /** in a few words, for the overview and the pull request */ what: string; state: "waiting" | "writing" | "done" | "skipped"; ai?: boolean; files?: string[]; sha?: string; summary?: string; error?: string }>
  sha?: string
  files?: string[]
  checks?: RepoChecks
  /** Claude fixed what the checks reported, in a commit of its own */
  repaired?: boolean
  pushed?: Pushed
  note?: string
  error?: string
}

/** Changes waiting for Send to repo that are not a drafted fix (instructions, decisions, plans): .canvas/outbox/<project>.json. */
export const outboxFile = (id: string) => path.join(stateDir, "outbox", `${id}.json`)
export function readOutbox(id: string): Record<string, ApplyRequest & { at: string }> {
  try {
    return JSON.parse(fs.readFileSync(outboxFile(id), "utf8"))
  } catch {
    return {}
  }
}
export function writeOutbox(id: string, box: Record<string, ApplyRequest & { at: string }>) {
  fs.mkdirSync(path.dirname(outboxFile(id)), { recursive: true })
  fs.writeFileSync(outboxFile(id), JSON.stringify(box, null, 2))
}

/** Why a change cannot go to the repo as it is asked, or null: the server's own limits on what the canvas may change. */
export function itemProblem(p: LoadedProject, body: SendItem | ApplyRequest): string | null {
  const draft = fs.existsSync(draftPath(p.id, body.entry))
  if ((body.kind === "fix" || body.kind === "new") && !draft) return "there is no fix to send: draft one on the canvas first (Autofix or AI fix)."
  if ((body.kind === "edits" || ("edits" in body && body.edits)) && !readManual(p.id, body.entry).length) return "it has no visual edits any more."
  const ops = Array.isArray(body.ops) ? body.ops : []
  if (body.kind === "brief" && !body.brief?.trim() && !ops.length) return "the decision has no instructions."
  // a removal may only take what the scan found unused
  if (ops.some((o) => o.op === "remove" && o.path !== (readScan(p.id) as { unusedKit?: { dir?: string } }).unusedKit?.dir)) return "only the files the scan found unused can be removed this way."
  // a swap may only change what the scan found off the theme, into what it found the theme calls it (or a colour chosen)
  const drift = ((readScan(p.id) as { themeDrift?: Array<{ items?: Array<{ value: string; files: string[] }> }> }).themeDrift ?? []).flatMap((n) => n.items ?? [])
  if (ops.some((o) => o.op === "swap-classes" && o.swaps.some((w) => !drift.some((d) => d.value === w.from && d.files.includes(o.file)) || !/^[a-z]+(?:-[\w-]+)+(?:\/\d+)?$/.test(w.to)))) return "only what the scan found off the theme can be aligned this way. Rescan, then try again."
  if (ops.some((o) => o.op === "add-token" && o.file !== p.css)) return "a colour can only be added to the app's stylesheet."
  // a merge may only join two values the scan found on that component
  const lib = (readScan(p.id) as { libraryButtons?: Array<{ name: string; file: string; props?: Record<string, Record<string, unknown>> }> }).libraryButtons ?? []
  if (ops.some((o) => o.op === "merge-variant" && !lib.some((b) => b.name === o.component && b.file === o.file && !!b.props?.[o.prop]?.[o.from] && !!b.props?.[o.prop]?.[o.into] && o.from !== o.into && (o.classes === undefined || /^[\w:/.\-[\]#()%! ]*$/.test(o.classes)))))
    return "only two values the scan found on that component can be merged this way. Rescan, then try again."
  return null
}

/** A pull request's state on GitHub (OPEN, MERGED, CLOSED), asked at most once a minute. */
export const prStates = new Map<string, { at: number; state: Promise<string> }>()
export function prState(url: string): Promise<string> {
  const known = prStates.get(url)
  if (known && Date.now() - known.at < 60_000) return known.state
  const state = run("gh", ["pr", "view", url, "--json", "state", "-q", ".state"], { timeout: 20_000 }).then((o) => o.stdout.trim(), () => "")
  prStates.set(url, { at: Date.now(), state })
  return state
}
export const appliedFile = (id: string) => path.join(stateDir, "applied", `${id}.json`)
export function readApplied(id: string): Record<string, AppliedRecord> {
  try {
    return JSON.parse(fs.readFileSync(appliedFile(id), "utf8"))
  } catch {
    return {}
  }
}
export function writeApplied(id: string, records: Record<string, AppliedRecord>) {
  fs.mkdirSync(path.dirname(appliedFile(id)), { recursive: true })
  fs.writeFileSync(appliedFile(id), JSON.stringify(records, null, 2))
}
