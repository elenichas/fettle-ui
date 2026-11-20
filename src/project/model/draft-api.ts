import type { Applied, Pushed, RepoChecks } from "./review-model"

/** Client for the dev server's draft endpoints (server/api/routes). Drafts only exist while running `npm run dev`. */
export type DraftFile = { file: string; abs: string; code: string }

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? res.statusText)
  return data as T
}

export type AutofixJob = { state: "running" | "done" | "error"; startedAt: string; endedAt?: string; summary?: string; error?: string }

/** Auto-fix: the dev server asks Claude Code (headless) to write the draft from the findings. */
export const autofix = {
  status: (project: string, entry: string) =>
    call<{ cli: boolean; job: AutofixJob | null }>("GET", `/__canvas/autofix?project=${encodeURIComponent(project)}&entry=${encodeURIComponent(entry)}`),
  start: (body: { project: string; entry: string; title: string; where?: string; findings: string[]; instruction?: string; options?: boolean; attempt: number; proposal?: string }) =>
    call<AutofixJob>("POST", "/__canvas/autofix", body),
}

/** Autofix: rule-based code fixes on the draft (created from the source if needed). No AI. */
export const autofixCodeApi = (body: { project: string; entry: string; where?: string; title: string; /** one finding alone: the classes it is about */ only?: string[][]; /** one finding alone: only the rules of these policies run */ policies?: string[]; /** a name for the one control that has none: only that is written */ name?: string }) =>
  call<{ created: boolean; changes: Array<{ rule: string; detail: string; policy?: string }>; left?: string[] }>("POST", "/__canvas/autofix-code", body)

/**
 * The Edit tab's changes, written into the component's code by rule where a class says the same (a theme colour, a
 * weight, a size on the scale). Answers what is left as visual edits, and which are on an element another component
 * drew (`foreign`: for that component, or to keep here).
 */
export const bakeEditsApi = (body: { project: string; entry: string; where?: string; title: string; edits: import("./manual").ManualEdit[]; elements: Record<string, { tag: string; cls: string; author?: string }> }) =>
  call<{ baked: number; edits: import("./manual").ManualEdit[]; foreign: Array<{ selector: string; author: string }> }>("POST", "/__canvas/bake-edits", body)

/** Takes back what a fix did for some findings (their classes): those lines go back to the source's. */
export const revertFixApi = (body: { project: string; entry: string; where?: string; title: string; only: string[][] }) =>
  call<{ reverted: boolean; left: boolean }>("POST", "/__canvas/revert-fix", body)

/** One change for the repo, as the canvas asks for it (server/api/send/state.ts › SendItem). */
export type RepoChange = {
  entry: string
  id?: string
  title: string
  where?: string
  note?: string
  /** fix: the approved draft; new: a new library component; brief: written instructions; edits: only the Edit tab's changes */
  kind: "fix" | "new" | "brief" | "edits"
  brief?: string
  removes?: boolean
  /** the Edit tab's changes go too */
  edits?: boolean
  /** changes the server writes in without AI (server/ops.ts) */
  ops?: Array<{ op: "replace-button"; file: string; line: number; component: string; props: Record<string, string>; from: string } | { op: "remove"; path: string } | import("../fixes/theme-align").SwapOp | import("../fixes/theme-align").AddTokenOp | { op: "merge-variant"; file: string; component: string; prop: string; from: string; into: string; classes?: string }>
}

/** A send (server/api/send/state.ts › SendRecord): one branch with every change ticked, pushed, and its pull request. */
export type SendRecord = {
  id: string
  branch: string
  title: string
  at: string
  state: "running" | "done" | "error"
  step?: string
  worktree: string
  items: Array<{ entry: string; title: string; what: string; state: "waiting" | "writing" | "done" | "skipped"; ai?: boolean; files?: string[]; sha?: string; summary?: string; error?: string }>
  sha?: string
  files?: string[]
  checks?: RepoChecks
  repaired?: boolean
  pushed?: Pushed
  note?: string
  error?: string
  merged?: boolean
  closed?: boolean
}
export type SendInfo = { remote: string; gh: boolean; claude: boolean; watch: string; sends: SendRecord[] }

/**
 * The repo, from the canvas. Nothing here writes to the repo except send: the outbox only remembers what is waiting,
 * and send is the one step that makes a branch, pushes it and opens its pull request, when the reviewer says so.
 */
export const repoApi = {
  list: (project: string) => call<Applied[]>("GET", `/__canvas/applied?project=${encodeURIComponent(project)}`).catch(() => [] as Applied[]),
  /** Whether writing this entry's fix into the repo needs AI: not when it only changes code inside declarations the file already has. */
  plan: (project: string, entry: string) =>
    call<{ direct: boolean; reason?: string; names?: string[]; file?: string; claude: boolean }>("GET", `/__canvas/apply-plan?project=${encodeURIComponent(project)}&entry=${encodeURIComponent(entry)}`).catch(() => null),
  /** Changes waiting to be sent that are not a drafted fix (instructions, decisions, plans), by entry. */
  outbox: (project: string) => call<Record<string, RepoChange & { at: string }>>("GET", `/__canvas/outbox?project=${encodeURIComponent(project)}`).catch(() => ({}) as Record<string, RepoChange & { at: string }>),
  /** Remember a change for the next send. Touches nothing in the repo. */
  queue: (project: string, item: RepoChange) => call<Record<string, RepoChange>>("PUT", "/__canvas/outbox", { project, item }),
  unqueue: (project: string, entry: string) => call<Record<string, RepoChange>>("DELETE", `/__canvas/outbox?project=${encodeURIComponent(project)}&entry=${encodeURIComponent(entry)}`),
  /** Where a send would go, what can write it, and the sends so far (newest first). */
  sends: (project: string) => call<SendInfo>("GET", `/__canvas/send?project=${encodeURIComponent(project)}`),
  /** One branch, every change in it, pushed, and its pull request opened. Runs on the server; follow it with sends. */
  send: (project: string, body: { branch: string; title?: string; items: Array<RepoChange & { what: string }> }) => call<SendRecord>("POST", `/__canvas/send?project=${encodeURIComponent(project)}`, body),
}

/** Draft key → a hash of its code. */
export const draftVersions = (project: string) => call<Record<string, string>>("GET", `/__canvas/draft-versions?project=${encodeURIComponent(project)}`).catch(() => ({}) as Record<string, string>)
export const listDrafts = (project: string) => call<string[]>("GET", `/__canvas/drafts?project=${encodeURIComponent(project)}`).catch(() => [] as string[])

export function draftApi(project: string, entry: string) {
  const q = `/__canvas/draft?project=${encodeURIComponent(project)}&entry=${encodeURIComponent(entry)}`
  return {
    get: () => call<DraftFile>("GET", q),
    create: (where: string | undefined, title: string) => call<DraftFile>("POST", "/__canvas/draft", { project, entry, where, title }),
    put: (code: string) => call<{ ok: true }>("PUT", "/__canvas/draft", { project, entry, code }),
    remove: () => call<{ ok: true }>("DELETE", q),
  }
}
