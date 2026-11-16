/**
 * The review model: what state a component is in, what kind of fixes it needs, and what to do next.
 * Pure functions over what the canvas already knows (findings, a11y scans, drafts, decisions, repo branches).
 */
import type { Decision, Entry, Note } from "./types"
import type { FrameA11y } from "./project-frame"
import type { DecisionRecord } from "./decisions"

/* ───────────────────────── fix types ───────────────────────── */

/**
 * The three ways to fix a component:
 * - manual: you change it yourself in the Editor (size, position, text, fill, border, corners, opacity)
 * - autofix: standard code rules, no AI (tokens, type scale, contrast-safe colours, buttons, labels, alt text)
 * - ai: Claude, for anything that needs judgment (missing states, merging duplicates, redesigns)
 */
export type FixType = "manual" | "autofix" | "ai"
export type FindingKind = "layout" | "a11y" | "tokens" | "states" | "duplicate" | "structure" | "other"

export const KIND_LABEL: Record<FindingKind, string> = {
  layout: "Responsive",
  a11y: "Accessibility",
  tokens: "Tokens and brand",
  states: "States and variants",
  duplicate: "Duplicates",
  structure: "Library use",
  other: "Other notes",
}
/** Which fix handles each kind of finding best. Manual can touch any of them. */
export const KIND_FIX: Record<FindingKind, FixType | null> = {
  layout: "autofix",
  a11y: "autofix",
  tokens: "autofix",
  states: "ai",
  duplicate: "ai",
  structure: "ai",
  other: null,
}

/** Sort a finding into a kind by what it talks about. */
export function kindOf(n: Note): FindingKind {
  const t = n.text.toLowerCase()
  // off the app's theme (scripts/theme.mjs), whatever its words mention (a hand-written button's corners)
  if (n.check?.startsWith("theme-")) return "tokens"
  if (/fits the screen|too wide|scrolls sideways|fixed width|responsive/.test(t)) return "layout"
  if (/contrast|touch target|target size|44px|focus|keyboard|arrow-key|arrow key|tab stop|\blabel|alt text|\baria\b|role=|radiogroup|radio group|tab list|clickable div|screen reader|announced|12px minimum|accessib|^accessibility: font/.test(t)) return "a11y"
  if (/duplicate|same props|merge|written by hand|hand-written|repeat|copy in|copies|two versions|surface styles/.test(t)) return "duplicate"
  if (/loading|disabled state|no disabled|pending|declined|cancelled|missing state|no .* state|only knows|states the code/.test(t)) return "states"
  if (/colou?r|token|font|type scale|px|radius|rounded|hard-coded|inline style|theme/.test(t)) return "tokens"
  if (/library|imports nothing|lives in a screen file|caller|variants/.test(t)) return "structure"
  return "other"
}

export type Grouped = Array<{ kind: FindingKind; notes: Note[] }>
export function groupFindings(notes: Note[]): Grouped {
  const map = new Map<FindingKind, Note[]>()
  for (const n of notes) map.set(kindOf(n), [...(map.get(kindOf(n)) ?? []), n])
  const order: FindingKind[] = ["layout", "a11y", "tokens", "states", "duplicate", "structure", "other"]
  return order.filter((k) => map.has(k)).map((k) => ({ kind: k, notes: map.get(k)! }))
}

/** Findings worth fixing: issues and warnings from the review, plus failed checks from the live scan. */
export function actionable(entry: Entry, a11y?: FrameA11y): Note[] {
  const review = (entry.findings ?? []).filter((f) => f.level !== "info")
  // The same failure at phone, tablet and desktop is one finding, not three.
  const byIssue = new Map<string, string[]>()
  for (const f of a11y?.current?.findings ?? []) {
    if (f.level !== "fail") continue
    const k = `${f.check} ${f.value} on ${f.what}`
    byIssue.set(k, [...(byIssue.get(k) ?? []), ...(f.viewport && f.viewport !== "Frame" ? [f.viewport] : [])])
  }
  const scan = [...byIssue].map(([k, vps]): Note => ({ level: "issue", text: `Accessibility: ${k}${vps.length === 1 ? ` (${vps[0]})` : ""}` }))
  const seen = new Set<string>()
  return [...review, ...scan].filter((n) => (seen.has(n.text) ? false : (seen.add(n.text), true)))
}

/**
 * The one component file and line an entry points to, or null (several places, a CSS file, a description).
 * A part of a page app (shown in place, found by its selector) points at its stylesheet: that is its source.
 */
export function sourceOf(entry: Entry): { file: string; line: number } | null {
  const m = entry.where?.match(entry.inPlace ? /^([\w./-]+\.(?:tsx|jsx|css|js|html)):(\d+)$/ : /^([\w./-]+\.(?:tsx|jsx)):(\d+)$/)
  return m ? { file: m[1], line: Number(m[2]) } : null
}

/** Why Autofix cannot run on an entry, or null when it can. */
export function autofixBlocked(entry: Entry): string | null {
  if (!entry.where) return "this has no source file. Use AI fix."
  if (/·/.test(entry.where)) return "this points to more than one component (duplicates), and merging them takes judgment. Use AI fix."
  if (!sourceOf(entry)) return "this is not a single component file (it is a stylesheet or a summary). Use AI fix or Manual edit."
  return null
}

/** True when the component ignores the system almost everywhere: an AI redesign beats patching it. */
export function needsRedesign(entry: Entry, a11y?: FrameA11y) {
  const notes = actionable(entry, a11y)
  const issues = notes.filter((n) => n.level === "issue")
  const offSystem = notes.some((n) => /none of the theme'?s tokens|imports nothing from the component library/i.test(n.text))
  return offSystem && issues.filter((n) => kindOf(n) === "tokens").length >= 2 && issues.length >= 4
}

/**
 * Findings Autofix's rules can act on: hard-coded values, inline styles, sizes off the scale, clickable divs,
 * missing labels and alt text. Contrast on token classes, keyboard behaviour and missing states are not among them.
 */
export const autofixable = (n: Note) => /hard-coded colou?r|inline style|sets its own font|12px minimum|type scale|clickable div|without alt text|none of the theme'?s tokens/i.test(n.text)

/** Where to start: Autofix when its rules can act on something open, else AI fix. */
export function recommendedFix(entry: Entry, a11y?: FrameA11y): FixType | null {
  const notes = actionable(entry, a11y)
  if (!notes.length) return null
  if (!autofixBlocked(entry) && notes.some(autofixable)) return "autofix"
  return "ai"
}

export const FIX_INFO: Record<FixType, { label: string; short: string; how: string }> = {
  manual: {
    label: "Edit",
    short: "Edit",
    how: "Change it yourself in the Edit tab: select an element, then its size, position, text, fill, border, corners and opacity. The edits are checked as you go.",
  },
  autofix: {
    label: "Autofix",
    short: "Autofix",
    how: "Standard code rules, no AI: hard-coded colours snap to tokens, sizes to the type scale, clickable divs become buttons, fields get labels, images get alt text. It does not change layout or classes computed in code, and it cannot fix contrast on token classes. Every change is listed; a result with more failures is undone.",
  },
  ai: {
    label: "AI fix",
    short: "AI fix",
    how: "Claude rewrites the draft for anything that needs judgment: missing states, merging duplicates, a redesign. Tell it what you want. Your Edit-tab changes stay a visual layer here; they are written into the code when you send them. The canvas re-checks and sends failures back, up to 3 attempts.",
  },
}

/* ───────────────────────── open findings ───────────────────────── */

/** A reviewer's conclusion about one finding (see useDispositions); null when it is still open. */
export type DispositionOf = (finding: string) => { state: string } | undefined

/**
 * Everything still open on the version on screen: failed live checks (issues), checks only a person can settle
 * (warnings: text over a photo, small text), and the review's own notes. A finding a reviewer settled is not open.
 * The review's notes describe the code as it was reviewed: once a fix for the component is merged they are closed
 * by it, and the live checks of main decide the rest.
 */
export function openFindings(o: { entry: Entry; result?: FrameA11y["current"]; reviewClosed?: boolean; disposition?: DispositionOf }): Note[] {
  const review = o.reviewClosed ? [] : (o.entry.findings ?? []).filter((f) => f.level !== "info")
  const byIssue = new Map<string, { level: "issue" | "warn"; vps: string[] }>()
  for (const f of o.result?.findings ?? []) {
    if (f.level !== "fail" && f.level !== "warn") continue
    const k = `${f.check} ${f.value} on ${f.what}`
    const prev = byIssue.get(k)
    const vp = f.viewport && f.viewport !== "Frame" ? [f.viewport] : []
    byIssue.set(k, { level: prev?.level === "issue" || f.level === "fail" ? "issue" : "warn", vps: [...(prev?.vps ?? []), ...vp] })
  }
  const live = [...byIssue].map(([k, v]): Note => ({ level: v.level, text: `Accessibility: ${k}${v.vps.length === 1 ? ` (${v.vps[0]})` : ""}` }))
  const seen = new Set<string>()
  return [...review, ...live].filter((n) => !o.disposition?.(n.text) && (seen.has(n.text) ? false : (seen.add(n.text), true)))
}

/* ───────────────────────── status ───────────────────────── */

export type Status =
  | "incoming"
  | "proposal"
  | "not-on-canvas"
  | "needs-fix"
  | "ok"
  | "local-ok"
  | "fix-drafted"
  | "sketch"
  | "approved"
  | "needs-code"
  | "applying"
  | "apply-failed"
  | "in-branch"
  | "merged"
  | "merged-failing"
  | "verified"
  | "removal"
  | "dropped"
  | "checking"
  | "kept"
  | "removed"
  | "regressed"
  | "unseen"
  | "flagged"

type StatusInfo = { label: string; hint: string; next: string; className: string }
export const STATUS: Record<Status, StatusInfo> = {
  incoming: { label: "New from main", hint: "Arrived with a commit on main. Not reviewed yet.", next: "Look at it. Approve it into the library if it is good, or fix it first.", className: "bg-sky-500/15 text-sky-700" },
  proposal: { label: "Proposal · no code yet", hint: "Drawn on the canvas from existing parts. It does not exist in the repo.", next: "Draft its code with AI fix, then approve it and apply it.", className: "bg-fuchsia-500/15 text-fuchsia-700" },
  "not-on-canvas": { label: "Not rendered", hint: "Code the canvas cannot show, so nothing here is checked.", next: "Decide whether it stays: approve it as it is, or mark it for removal.", className: "bg-zinc-500/15 text-zinc-700" },
  "needs-fix": { label: "Needs fix", hint: "Has open findings.", next: "Fix it in Actions. If a finding is not real, settle it in Checks.", className: "bg-red-500/15 text-red-700" },
  ok: { label: "No issues", hint: "A library component: every check the canvas runs on it passes, or what it found was settled. Nothing to fix.", next: "Nothing to do.", className: "bg-emerald-500/15 text-emerald-700" },
  "local-ok": { label: "No issues", hint: "A helper inside a screen file (not in the library): every check passes, or what it found was settled. Nothing to fix.", next: "Nothing to do. Move it into the library only if other screens need it.", className: "bg-emerald-500/15 text-emerald-700" },
  "fix-drafted": { label: "Fix drafted · not approved", hint: "A fix exists on the canvas (new, or changed since you approved it). The repo is unchanged.", next: "Compare it with the original and approve it (Actions, step 2).", className: "bg-fuchsia-500/15 text-fuchsia-700" },
  sketch: { label: "Visual edits", hint: "Changes made in the Edit tab: a visual layer, checked like any version. They wait in Send to repo, where Claude writes them into the code when you send.", next: "Send them with Send to repo (toolbar), or discard them in the Edit tab.", className: "bg-fuchsia-500/15 text-fuchsia-700" },
  approved: { label: "Approved · not sent", hint: "You approved it. It waits in Send to repo; the repo does not have it yet.", next: "Send it with Send to repo (toolbar): one branch and pull request with your other changes.", className: "bg-violet-500/15 text-violet-700" },
  "needs-code": { label: "Approved · needs code", hint: "Approved, but there is no code for the repo yet.", next: "Actions › AI fix drafts the code. Then send it with Send to repo.", className: "bg-violet-500/15 text-violet-700" },
  applying: { label: "Sending…", hint: "Being written onto the branch you are sending, in its own worktree.", next: "Wait: this takes a few minutes. You can keep working.", className: "bg-amber-500/15 text-amber-700" },
  "apply-failed": { label: "Not sent", hint: "The last send left it out.", next: "Read the error in Actions, then send it again.", className: "bg-red-500/15 text-red-700" },
  "in-branch": { label: "Sent · not merged", hint: "On a branch you sent. Main does not have it yet.", next: "Merge its pull request (Send to repo has the link). The canvas notices the merge by itself.", className: "bg-amber-500/15 text-amber-700" },
  merged: { label: "Merged · re-checking", hint: "Main has the fix. The canvas is pulling main and rescanning.", next: "Wait for the rescan; the status updates by itself.", className: "bg-amber-500/15 text-amber-700" },
  "merged-failing": { label: "Merged · still open", hint: "Main has the fix, but checks on main still find problems.", next: "Fix again: the original on the canvas is now main's code.", className: "bg-red-500/15 text-red-700" },
  verified: { label: "Verified in main", hint: "The fix is merged, main was rescanned, and nothing is open in the checks the canvas runs.", next: "Done.", className: "bg-emerald-600 text-white" },
  unseen: { label: "Not on a mapped screen", hint: "It lives inside a screen, but none of the mapped flow screens shows it at this width, so nothing about it was checked.", next: "Try All widths in the toolbar, or map the flow that shows it (User flows).", className: "bg-zinc-500/15 text-zinc-700" },
  regressed: { label: "Broke after a merge", hint: "Its checks passed before; a change merged into main since then broke them.", next: "Checks shows what is new and which merge brought it. Fix it here, or fix the change that caused it.", className: "bg-red-600 text-white" },
  removed: { label: "Removed in main", hint: "You decided to remove it, and main no longer has it.", next: "Done.", className: "bg-emerald-600 text-white" },
  kept: { label: "Kept · not checked here", hint: "You approved it as it is. The canvas cannot render it, so none of its checks ran.", next: "Nothing to do on the canvas; test it in the app itself.", className: "bg-zinc-500/15 text-zinc-700" },
  checking: { label: "Checking…", hint: "Its live checks have not reported yet (the preview is loading or off screen). Nothing is known yet.", next: "Wait for the scan, or bring it on screen.", className: "bg-zinc-500/10 text-zinc-500" },
  dropped: { label: "Proposal dropped", hint: "A proposal you decided not to build. Nothing in the repo changes.", next: "Nothing to do.", className: "bg-zinc-500/15 text-zinc-700" },
  removal: { label: "Marked for removal", hint: "You decided it should go. The repo still has it.", next: "Your next Send to repo removes it and its uses.", className: "bg-red-600 text-white" },
  flagged: { label: "Flagged", hint: "Sent back to the author; not fixed on the canvas.", next: "Waiting on the author.", className: "bg-zinc-800 text-white" },
}

export type Applied = { entry: string; branch: string; sha: string; worktree: string; at: string; files: string[]; merged: boolean; scanned?: boolean; retired?: string; kind?: "fix" | "new" | "brief"; removes?: boolean; state?: "running" | "done" | "error"; error?: string; summary?: string; checks?: RepoChecks; /** false: written in as it is, no AI */ ai?: boolean; pushed?: Pushed }
/** A canvas branch pushed from the canvas: where, at which commit, and its pull request when one was opened. */
export type Pushed = { at: string; remote: string; sha: string; pr?: string; note?: string }
/** The repo's own checks, run in the branch's worktree after Apply. */
export type RepoChecks = { ok: boolean; ran: string[]; output?: string }

const APPROVING: Decision[] = ["apply-fix", "approved", "variant", "merge", "deprecate"]

export function statusOf(o: {
  entry: Entry
  incoming: boolean
  /** A draft file with code exists. */
  hasDraft: boolean
  /** Manual edits that are not in the draft's code yet. */
  manual: number
  /** The draft's current version (hash): an approval of another version does not count. */
  draftVersion?: string
  /** Failing checks that appeared when main moved (they passed on the commit before). */
  regressed?: number
  /** The entry's source is in one of the library files. */
  library: boolean
  decision?: DecisionRecord
  a11y?: FrameA11y
  applied?: Applied
  disposition?: DispositionOf
  /** Waiting in Send to repo as instructions or a plan (the outbox): approved, not sent. */
  queued?: boolean
}): Status {
  const d = o.decision?.status
  const a = o.applied
  if (d === "flag") return "flagged"
  if (a?.state === "running") return "applying"
  // After a merged fix was retired, a new draft or decision starts a new round.
  // only new work (a new draft, new manual edits) starts a new round; approving again does not reopen a merged fix
  const newRound = !!a?.retired && (o.hasDraft || !!o.manual)
  if (a?.state === "done" && a.merged && !newRound) {
    if (a.removes && a.scanned) return "removed"
    if (!a.scanned || !o.a11y?.current) return "merged"
    if (!openFindings({ entry: o.entry, result: o.a11y.current, reviewClosed: true, disposition: o.disposition }).length) return "verified"
    return o.regressed ? "regressed" : "merged-failing"
  }
  if (a?.state === "done" && !newRound) return "in-branch"
  if (a?.state === "error" && d && APPROVING.includes(d)) return "apply-failed"
  if (o.manual) return "sketch"
  if (o.queued) return "approved"
  // a consolidation plan that keeps every button as it is: decided, nothing for the repo
  if (o.entry.id.startsWith("buttons~") && d === "approved") return "local-ok"
  if (d === "deprecate") return o.entry.proposal ? "dropped" : "removal"
  if (d && APPROVING.includes(d)) {
    // the fix changed after it was approved: what was approved is not what would be applied
    if (o.hasDraft && (d === "apply-fix" || d === "approved") && o.decision?.version !== o.draftVersion) return "fix-drafted"
    if (o.hasDraft || d === "merge" || d === "variant") return "approved"
    if (o.entry.proposal) return "needs-code"
  }
  if (o.hasDraft) return "fix-drafted"
  if (o.incoming && !d) return "incoming"
  if (o.entry.proposal) return "proposal"
  if (o.entry.confidence === "not-rendered") return d ? "kept" : "not-on-canvas"
  // a confirmed consolidation plan answers the group's notes ("decide which are variants"); the live checks still count
  // Its specimen shows the buttons with placeholder labels, so its live scan is not evidence: the screens check the real ones.
  const group = o.entry.id.startsWith("buttons~")
  if (group && d) return "local-ok"
  const open = openFindings({ entry: o.entry, result: group ? undefined : o.a11y?.current, disposition: o.disposition })
  if (open.length) return o.regressed && !group ? "regressed" : "needs-fix"
  // no live result yet: "nothing open" would be a guess
  if (!o.a11y?.current) return o.a11y?.unseen ? "unseen" : "checking"
  return o.library ? "ok" : "local-ok"
}

/** The next step for one entry: the status's, unless the entry is a group of hand-written buttons, which is consolidated rather than fixed. */
export function nextStep(entry: Entry, status: Status): string {
  if (entry.id.startsWith("buttons~")) {
    if (status === "needs-fix") return "Select it and choose what each button becomes, then confirm the plan and add it to Send to repo."
    if (status === "approved") return "Send it with Send to repo (toolbar)."
  }
  return STATUS[status].next
}

/** Decided on the canvas, but main does not have it yet. */
export const PENDING: Status[] = ["approved", "needs-code", "applying", "in-branch", "merged", "removal"]

/** Statuses that are waiting on you. */
export const WAITING: Status[] = ["regressed", "incoming", "proposal", "not-on-canvas", "needs-fix", "fix-drafted", "sketch", "needs-code", "apply-failed", "merged-failing"]
