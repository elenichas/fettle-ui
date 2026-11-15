/**
 * "Show" on the Components canvas: only the components at one stage (needing a fix, drafted, approved, in the repo…),
 * so what is waiting on you is one choice away instead of a walk across every frame.
 */
import type { Status } from "./review-model"

export type Show = "all" | "open" | "draft" | "approved" | "repo" | "unchecked" | "clean"

export const SHOWS: Array<{ id: Show; label: string; hint: string; has: Status[] }> = [
  { id: "all", label: "All", hint: "Every component on this page.", has: [] },
  { id: "open", label: "Needs a fix", hint: "Open issues and no fix yet, or broken again after a merge.", has: ["needs-fix", "regressed", "merged-failing", "apply-failed", "incoming", "proposal"] },
  { id: "draft", label: "Draft", hint: "A fix is drafted and waits for you to compare and approve it.", has: ["fix-drafted", "sketch"] },
  { id: "approved", label: "Approved", hint: "Approved; the repo does not have it yet.", has: ["approved", "needs-code", "removal"] },
  { id: "repo", label: "In the repo", hint: "On a branch, or merged and being verified.", has: ["applying", "in-branch", "merged"] },
  { id: "unchecked", label: "Not checked", hint: "Nothing could be measured for it.", has: ["checking", "not-on-canvas", "kept", "unseen"] },
  { id: "clean", label: "No issues", hint: "Checked, and nothing is open.", has: ["ok", "local-ok", "verified", "removed", "dropped", "flagged"] },
]

export const showsStatus = (show: Show, status: Status) => show === "all" || !!SHOWS.find((s) => s.id === show)?.has.includes(status)
/** How many of these statuses each choice would show. */
export const showCounts = (statuses: Status[]): Record<Show, number> =>
  Object.fromEntries(SHOWS.map((s) => [s.id, s.id === "all" ? statuses.length : statuses.filter((x) => s.has.includes(x)).length])) as Record<Show, number>
