/**
 * The audit's data in the browser: the Components canvas's entries, their last live checks (saved per scanned
 * commit by the dev server), what reviewers settled, the triage of each issue, and each entry's status. Used by the
 * Audit canvas, and by the Map and Flows for the priority badges.
 */
import { useCallback, useEffect, useMemo, useState } from "react"
import { draftKey, type Project } from "@/projects"
import type { Entry } from "../../model/types"
import type { A11yResult } from "../../frames/project-frame"
import { usePlacements } from "../components/placements"
import { componentPages, newFromMain } from "../components/pages"
import { ownerIn, useDecisions, useDispositions } from "../../model/decisions"
import { useStored } from "../../model/store"
import { draftVersions, listDrafts, repoApi } from "../../model/draft-api"
import { manualApi } from "../../model/manual"
import { useOutbox } from "../../model/outbox"
import { statusOf, type Applied } from "../../model/review-model"
import { issuesOf, patternsOf, reconcileTriage, type Triage } from "./audit"
import type { FamilyChoice, FamilyChoices } from "./families"

type Saved = { results: Record<string, A11yResult>; firstSeen: Record<string, Record<string, string>> }

export function useAudit(project: Project) {
  const id = project.manifest.id
  const placements = usePlacements(id)
  const pages = useMemo(() => componentPages(project, placements.list), [project, placements.list])
  const entries = useMemo(() => pages.flatMap((p) => p.sections.flatMap((s) => s.entries)), [pages])
  const pageOf = useCallback((entry: string) => pages.find((p) => p.sections.some((s) => s.entries.some((e) => e.id === entry))), [pages])

  const [saved, setSaved] = useState<Saved>({ results: {}, firstSeen: {} })
  const [drafts, setDrafts] = useState<Set<string>>(new Set())
  const [versions, setVersions] = useState<Record<string, string>>({})
  const [applied, setApplied] = useState<Record<string, Applied>>({})
  const [manual, setManual] = useState<Set<string>>(new Set())
  const outbox = useOutbox(id)
  const reload = useCallback(() => {
    fetch(`/__canvas/results?project=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Saved | null) => d && setSaved({ results: d.results ?? {}, firstSeen: d.firstSeen ?? {} }), () => {})
    void listDrafts(id).then((d) => setDrafts(new Set(d)))
    void draftVersions(id).then(setVersions)
    void repoApi.list(id).then((l) => setApplied(Object.fromEntries(l.map((a) => [a.entry, a]))))
    void manualApi.list(id).then((k) => setManual(new Set(k)))
  }, [id])
  // the Components canvas saves results as frames report; pick them up when you come back to this tab
  useEffect(() => {
    reload()
    const hot = import.meta.hot
    const on = (d: { project?: string }) => (!d.project || d.project === id) && reload()
    hot?.on("canvas:applied", on)
    hot?.on("canvas:status", on)
    window.addEventListener("focus", reload)
    // the background checks save results as they go (background-checks.tsx)
    let t: ReturnType<typeof setTimeout> | undefined
    const fresh = () => (clearTimeout(t), (t = setTimeout(reload, 800)))
    window.addEventListener("canvas:results", fresh)
    return () => {
      window.removeEventListener("canvas:results", fresh)
      hot?.off("canvas:applied", on)
      hot?.off("canvas:status", on)
      window.removeEventListener("focus", reload)
    }
  }, [id, reload])

  const decisions = useDecisions(id)
  const dispositions = useDispositions(id)
  const [triage, setTriageMap, triageLoaded] = useStored<Record<string, Triage>>(id, "triage", {})
  /** Decisions per consistency family (families.ts): one for all its members; null removes it (the policy applies). */
  const [families, setFamilies] = useStored<FamilyChoices>(id, "families", {})
  const setFamily = useCallback(
    (key: string, c: Omit<FamilyChoice, "at"> | null) =>
      setFamilies((m) => {
        const next = { ...m }
        if (c) next[key] = { ...c, at: new Date().toISOString() }
        else delete next[key]
        return next
      }),
    [setFamilies],
  )
  /**
   * Intentional is the canvas's Settle (accepted, with the reason): the findings behind the issue are settled for
   * everyone, so they leave To do too, and settling on the canvas shows here as Intentional. Reopening unsettles them.
   * Filed (a link to a tracker) is the audit's own.
   */
  const setTriage = useCallback(
    (issue: { id: string; entry: string; findings: string[]; component: string; ownership?: { owner?: { name: string } } }, t: Omit<Triage, "at"> | null) => {
      if (t?.state !== "filed") for (const f of issue.findings) dispositions.set(issue.entry, f, t ? { state: "accepted", note: t.note ?? "" } : null, issue.ownership?.owner?.name ?? issue.component)
      setTriageMap((m) => {
        const next = { ...m }
        if (t?.state === "filed") next[issue.id] = { ...t, entry: issue.entry, at: new Date().toISOString() }
        else delete next[issue.id]
        return next
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setTriageMap, dispositions.set],
  )

  const incoming = useMemo(() => new Set((newFromMain(project)?.entries.map((e) => e.id) ?? []).filter((e) => !placements.get(e))), [project, placements])
  const library = project.config.library ?? []
  const closed = (e: string) => !!applied[draftKey(e)]?.merged && !!applied[draftKey(e)]?.retired
  const entryStatus = (e: Entry) =>
    statusOf({
      entry: e,
      incoming: incoming.has(e.id),
      hasDraft: drafts.has(draftKey(e.id)),
      manual: manual.has(draftKey(e.id)) ? 1 : 0,
      draftVersion: versions[draftKey(e.id)],
      regressed: Object.keys(saved.firstSeen[e.id] ?? {}).filter((k) => !dispositions.get(e.id, `Accessibility: ${k}`, ownerIn(saved.results[e.id]?.findings, `Accessibility: ${k}`, e.inPlace?.component ?? e.title))).length,
      library: !!e.where && library.some((f) => e.where!.startsWith(f + ":")),
      decision: decisions.get(e.id),
      a11y: saved.results[e.id] ? { current: saved.results[e.id] } : undefined,
      applied: applied[draftKey(e.id)],
      disposition: (text) => dispositions.get(e.id, text, ownerIn(saved.results[e.id]?.findings, text, e.inPlace?.component ?? e.title)),
      queued: !!outbox[draftKey(e.id)],
    })
  const issues = useMemo(
    () => issuesOf({ project, entries, results: Object.fromEntries(Object.entries(saved.results).filter(([, r]) => !(r as { unseen?: boolean }).unseen)), settled: (e, text, owner) => dispositions.get(e, text, owner), triage, families, reviewClosed: closed, statusOf: entryStatus }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, entries, saved, dispositions, triage, families, applied, drafts, versions, manual, decisions.map, incoming, outbox],
  )
  const patterns = useMemo(() => patternsOf(issues), [issues])
  // decisions saved under an earlier id: moved to their issue's own id while the match is certain (so adding a
  // same-named component later cannot detach them); the ones that can no longer be placed are shown to reattach
  const reconciled = useMemo(() => reconcileTriage(issues, triage), [issues, triage])
  useEffect(() => {
    if (!reconciled.migrate.length || !triageLoaded || !placements.loaded) return
    setTriageMap((m) => {
      const next = { ...m }
      for (const { from, to, entry } of reconciled.migrate) if (next[from] && !next[to]) ((next[to] = { ...next[from], entry }), delete next[from])
      return next
    })
  }, [reconciled.migrate, setTriageMap, triageLoaded, placements.loaded])
  /** Attach an unmatched earlier decision to one issue (to: null discards it). */
  const reattach = useCallback(
    (key: string, to: { id: string; entry: string } | null) =>
      setTriageMap((m) => {
        const next = { ...m }
        if (to && next[key]) next[to.id] = { ...next[key], entry: to.entry }
        delete next[key]
        return next
      }),
    [setTriageMap],
  )
  // what can be checked: not proposals or entries the canvas cannot render
  const checkable = entries.filter((e) => !e.proposal && e.confidence !== "not-rendered")
  const unseen = checkable.filter((e) => (saved.results[e.id] as { unseen?: boolean } | undefined)?.unseen).length
  // at which widths the components were checked (a width checked counts even when it passed)
  const widths: Record<string, number> = {}
  const themes: Record<string, number> = {}
  for (const e of checkable) {
    const r = saved.results[e.id] as { viewports?: string[]; themes?: string[]; unseen?: boolean } | undefined
    if (!r || r.unseen) continue
    // a result saved before widths and themes were recorded still counts as checked: said as such, so the
    // numbers add up (and the background checks measure it again)
    for (const w of r.viewports?.length ? r.viewports : [UNKNOWN_WIDTH]) widths[w] = (widths[w] ?? 0) + 1
    for (const t of r.themes?.length ? r.themes : [UNKNOWN_THEME]) themes[t] = (themes[t] ?? 0) + 1
  }
  // when the newest measurement was made, for the report's heading
  const lastAt = Math.max(0, ...checkable.map((e) => Number((saved.results[e.id] as { at?: number } | undefined)?.at ?? 0)))
  const live = { checked: checkable.filter((e) => saved.results[e.id]).length - unseen, unseen, total: checkable.length - unseen, widths, themes, lastAt: lastAt || undefined }
  return { pages, entries, pageOf, issues, patterns, live, results: saved.results, triage, setTriage, families, setFamily, unmatchedTriage: reconciled.unmatched, reattach, reload, decisions: decisions.map }
}
export type Audit = ReturnType<typeof useAudit>
/** Coverage of results saved before the width or theme was recorded. */
export const UNKNOWN_WIDTH = "width not recorded"
export const UNKNOWN_THEME = "theme not recorded"

