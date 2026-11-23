/**
 * The Edit tab's live check ("Checked as it changes"): the version on the canvas with the edits, visual ones
 * included, checked as it changes against the repo's version. What fails now, and by name what the edits made worse
 * (which check, on which element). One computation for the strip in the Edit tab and for the design agent, so the two
 * never disagree about what is on the canvas.
 *
 * Counted as the header and Checks count: a failing check on an element is one, and what another component draws (an
 * IconButton inside) is that component's, said apart (`elsewhere`). What the edits made worse is listed whoever draws
 * it, with its owner, so a person and the agent see every failure the edits caused.
 */
import type { A11yResult, FrameA11y } from "../frames/project-frame"
import type { Entry } from "./types"

type Finding = A11yResult["findings"][number]
export type EditCheck = {
  /** failing checks on this component's own elements */
  failing: number
  warnings: number
  /** failing checks on elements other components draw, by component */
  elsewhere: Record<string, number>
  /** what the edits made worse, with the component that draws it when it is another one */
  worse: Array<Finding & { drawnBy?: string }>
  fixed: number
  /** what failed on the repo's version and no longer does */
  gone: string[]
  at?: number
}

/** A failing check, once: "<check> on <what>". */
export const failKey = (f: { check: string; what: string }) => `${f.check} on ${f.what}`

/**
 * `edited`: the component has changes (code or visual); otherwise the repo's version is what is checked. `entry` and
 * `owners` (the components on the canvas, by name) say which elements are another component's.
 */
export function editCheckOf(a11y: FrameA11y | undefined, edited: boolean, scope?: { entry: Entry; owners?: Record<string, unknown> }): EditCheck | null {
  const now = edited ? a11y?.draft : a11y?.current
  if (!now) return null
  const before = a11y?.current
  const self = scope ? (scope.entry.inPlace?.component ?? scope.entry.title) : undefined
  const ownerOf = (f: Finding) => (scope && !scope.entry.pageFile && scope.owners && f.owner?.name && f.owner.name !== self && scope.owners[f.owner.name] ? f.owner.name : undefined)
  const fails = (r?: { findings: Finding[] }) => [...new Map((r?.findings ?? []).filter((f) => f.level === "fail").map((f) => [failKey(f), f])).values()]
  const nowFails = fails(now)
  const was = new Set(edited && before ? fails(before).map(failKey) : [])
  // what another component draws is counted on it, unless these edits made it fail: an edit made here counts here (a
  // library Button added and recoloured here is this component's problem, not Button's)
  const theirs = (f: Finding) => !!ownerOf(f) && (!edited || was.has(failKey(f)))
  const elsewhere: Record<string, number> = {}
  for (const f of nowFails.filter(theirs)) elsewhere[ownerOf(f)!] = (elsewhere[ownerOf(f)!] ?? 0) + 1
  const nowKeys = new Set(nowFails.map(failKey))
  const worse = edited && before ? nowFails.filter((f) => !was.has(failKey(f))).map((f) => ({ ...f, drawnBy: ownerOf(f) })) : []
  const gone = [...was].filter((k) => !nowKeys.has(k))
  return { failing: nowFails.filter((f) => !theirs(f)).length, warnings: now.warnings, elsewhere, worse, fixed: gone.length, gone, at: now.at }
}
