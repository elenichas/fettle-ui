/**
 * What a fix leaves open. A component's findings stay the same list while it is being fixed: each one leaves when the
 * fix's code no longer has what it is about, and the rest wait, so they can be dealt with one by one.
 */
import { useEffect, useState } from "react"
import { draftKey, type Project } from "@/projects"
import type { Entry, Note } from "../model/types"
import { lineHas } from "../model/draft-codes"
import { openFindings, type DispositionOf } from "../model/review-model"
import { ownerIn } from "../model/decisions"
import type { FrameA11y } from "../frames/project-frame"

/** Which scanner rule a finding comes from, so a fix can be re-checked rule by rule. */
function ruleOf(text: string): string | null {
  if (/hard-coded colou?r/i.test(text)) return "hex"
  if (/inline style object/i.test(text)) return "inline"
  if (/sets its own font/i.test(text)) return "font"
  if (/under the 12px minimum/i.test(text)) return "tiny"
  if (/to the type scale/i.test(text)) return "scale"
  if (/clickable div/i.test(text)) return "click"
  if (/without alt text/i.test(text)) return "alt"
  if (/none of the theme'?s tokens/i.test(text)) return "tokens"
  // a page project's scanner (scripts/scan-page.mjs) re-checks these on a fix's files too
  if (/^Uses none of the .+ theme's variables/i.test(text)) return "theme-vars"
  if (/colours? not in the .+ theme/i.test(text)) return "loose"
  if (/another theme's colours/i.test(text)) return "other-theme"
  if (/imports nothing from the component library/i.test(text)) return "library"
  return null
}

/** The classes a finding is about, when it is about classes: what Autofix can change for this finding alone. */
export function classesOf(n: Note): string[] | null {
  const item = n.check?.startsWith("theme-") ? n.items?.[0] : undefined
  if (item) return item.add ? null : [item.value]
  const quoted = /^Lint: "([^"\s]+)"/.exec(n.text)?.[1]
  if (quoted) return [quoted]
  const own = /this one has (.+?) for its /.exec(n.text)?.[1]
  return own && !/^(no|its own) /.test(own) ? own.split(/\s+/) : null
}

/** The fix as it stands: its code, and what the scanner's rules find in it. Null while they load. */
export type FixCheck = { notes: Note[] | null; code: string | null }

export function useFixCheck(project: Project, entry: Entry, on: boolean, version?: unknown): FixCheck {
  const [state, setState] = useState<FixCheck>({ notes: null, code: null })
  const id = project.manifest.id
  const key = draftKey(entry.id)
  const source = entry.where ?? entry.pageFile
  useEffect(() => {
    if (!on) return setState({ notes: null, code: null })
    let live = true
    const q = `project=${encodeURIComponent(id)}&entry=${encodeURIComponent(key)}`
    const notes = fetch(`/__canvas/draft-findings?${q}${source ? `&where=${encodeURIComponent(source)}` : ""}&title=${encodeURIComponent(entry.inPlace?.component ?? entry.title)}`).then((r) => (r.ok ? (r.json() as Promise<Note[]>) : []), () => [] as Note[])
    const code = fetch(`/__canvas/draft?${q}`).then((r) => (r.ok ? (r.json() as Promise<{ code?: string }>).then((d) => d.code ?? null) : null), () => null)
    void Promise.all([notes, code]).then(([n, c]) => live && setState({ notes: n, code: c }))
    return () => void (live = false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, id, key, version])
  return state
}

/**
 * A component's findings against its fix: kept (still in the fix's code, or nothing can re-check them), resolved (the
 * fix no longer has them), and introduced (what the scanner's rules find in the fix that the original did not have).
 * While the fix is still being read, everything is kept: nothing leaves the list on a guess.
 */
export function remainingIn(findings: Note[], check: FixCheck): { kept: Note[]; resolved: Note[]; introduced: Note[] } {
  const review = findings.filter((n) => n.level !== "info")
  const openRules = new Set((check.notes ?? []).map((n) => ruleOf(n.text)).filter(Boolean))
  const there = (n: Note) => {
    const classes = classesOf(n)
    if (classes) return check.code === null || lineHas(check.code, classes)
    const rule = ruleOf(n.text)
    return rule ? check.notes === null || openRules.has(rule) : true
  }
  const kept = review.filter(there)
  const known = new Set(review.map((n) => ruleOf(n.text)).filter(Boolean))
  const classes = review.flatMap((n) => classesOf(n) ?? [])
  // the scanner words some of the same things its own way ("Adds text-[10px] to the type scale"): said once
  const introduced = (check.notes ?? []).filter((n) => n.level !== "info" && !(ruleOf(n.text) && known.has(ruleOf(n.text))) && !classes.some((c) => n.text.includes(c)))
  return { kept, resolved: review.filter((n) => !there(n)), introduced }
}

/**
 * What is open on a component now: on the fix when there is one (what its code still has, what it brought, and its live
 * checks), else on the repo's version. One list for every view, so the card, the panel's header, the Checks tab and
 * its groups say the same number. (A screen's hand-written buttons count too: they are asked about in their own card.)
 */
export function openNow(o: { entry: Entry; fixed: boolean; result?: FrameA11y["current"]; reviewClosed?: boolean; check: FixCheck; disposition?: DispositionOf }): Note[] {
  const { disposition } = o
  if (!o.fixed) return openFindings({ entry: o.entry, result: o.result, reviewClosed: o.reviewClosed, disposition })
  const left = o.reviewClosed ? { kept: [], introduced: [] } : remainingIn(o.entry.findings ?? [], o.check)
  return openFindings({ entry: { ...o.entry, findings: [...left.kept, ...left.introduced] }, result: o.result, disposition })
}

/**
 * A component's live findings on elements another component draws (a TabBar inside the frame) are that component's:
 * counted on it, once, and only pointed to from here. A screen counts everything on it. `owners`: the components on
 * the canvas, by name.
 */
export function drawnElsewhere(notes: Note[], o: { entry: Entry; findings?: Array<{ check: string; value: string; what: string; owner?: { name: string } }>; owners?: Record<string, unknown> }): { mine: Note[]; theirs: Array<Note & { owner: string }> } {
  if (o.entry.pageFile || !o.owners) return { mine: notes, theirs: [] }
  const self = o.entry.inPlace?.component ?? o.entry.title
  const mine: Note[] = []
  const theirs: Array<Note & { owner: string }> = []
  for (const n of notes) {
    const owner = n.text.startsWith("Accessibility: ") ? ownerIn(o.findings, n.text, self) : self
    if (owner !== self && o.owners[owner]) theirs.push({ ...n, owner })
    else mine.push(n)
  }
  return { mine, theirs }
}
