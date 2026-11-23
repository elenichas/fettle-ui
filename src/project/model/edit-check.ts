/**
 * The Edit tab's live check ("Checked as it changes"): the version on the canvas with the edits, visual ones
 * included, checked as it changes against the repo's version. What fails now, and by name what the edits made worse
 * (which check, on which element). One computation for the strip in the Edit tab and for the design agent, so the two
 * never disagree about what is on the canvas.
 */
import type { A11yResult, FrameA11y } from "../frames/project-frame"

type Finding = A11yResult["findings"][number]
export type EditCheck = { failing: number; warnings: number; worse: Finding[]; fixed: number; /** what failed on the repo's version and no longer does */ gone: string[]; at?: number }

/** A failing check, once: "<check> on <what>". */
export const failKey = (f: { check: string; what: string }) => `${f.check} on ${f.what}`

/** `edited`: the component has changes (code or visual); otherwise the repo's version is what is checked. */
export function editCheckOf(a11y: FrameA11y | undefined, edited: boolean): EditCheck | null {
  const now = edited ? a11y?.draft : a11y?.current
  if (!now) return null
  const before = a11y?.current
  const was = new Set((edited ? (before?.findings ?? []) : []).filter((f) => f.level === "fail").map(failKey))
  const worse = edited && before ? [...new Map(now.findings.filter((f) => f.level === "fail" && !was.has(failKey(f))).map((f) => [failKey(f), f])).values()] : []
  const fixed = edited && before ? new Set(before.findings.filter((f) => f.level === "fail").map(failKey)).size - new Set(now.findings.filter((f) => f.level === "fail" && was.has(failKey(f))).map(failKey)).size : 0
  const failsNow = new Set(now.findings.filter((f) => f.level === "fail").map(failKey))
  const gone = edited && before ? [...new Set(before.findings.filter((f) => f.level === "fail").map(failKey))].filter((k) => !failsNow.has(k)) : []
  return { failing: now.issues, warnings: now.warnings, worse, fixed, gone, at: now.at }
}
