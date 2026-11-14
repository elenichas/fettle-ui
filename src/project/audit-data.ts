/**
 * The audit's data in the browser: the Components canvas's entries, their last live checks (saved per scanned
 * commit by the dev server), what reviewers settled, the triage of each issue, and each entry's status. Used by the
 * Audit canvas, and by the Map and Flows for the priority badges.
 */
import { useCallback, useEffect, useMemo, useState } from "react"
import { draftKey, type Project } from "@/projects"
import type { Entry } from "./types"
import type { A11yResult } from "./project-frame"
import { usePlacements } from "./placements"
import { componentPages, newFromMain } from "./pages"
import { useDecisions, useDispositions } from "./decisions"
import { useStored } from "./store"
import { draftVersions, listDrafts, repoApi } from "./draft-api"
import { manualApi } from "./manual"
import { statusOf, type Applied } from "./review-model"
import { issuesOf, patternsOf, type Triage } from "./audit"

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
    return () => {
      hot?.off("canvas:applied", on)
      hot?.off("canvas:status", on)
      window.removeEventListener("focus", reload)
    }
  }, [id, reload])

  const decisions = useDecisions(id)
  const dispositions = useDispositions(id)
  const [triage, setTriageMap] = useStored<Record<string, Triage>>(id, "triage", {})
  const setTriage = useCallback(
    (issue: string, t: Omit<Triage, "at"> | null) =>
      setTriageMap((m) => {
        const next = { ...m }
        if (t) next[issue] = { ...t, at: new Date().toISOString() }
        else delete next[issue]
        return next
      }),
    [setTriageMap],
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
      regressed: Object.keys(saved.firstSeen[e.id] ?? {}).filter((k) => !dispositions.get(e.id, `Accessibility: ${k}`)).length,
      library: !!e.where && library.some((f) => e.where!.startsWith(f + ":")),
      decision: decisions.get(e.id),
      a11y: saved.results[e.id] ? { current: saved.results[e.id] } : undefined,
      applied: applied[draftKey(e.id)],
      disposition: (text) => dispositions.get(e.id, text),
    })
  const issues = useMemo(
    () => issuesOf({ project, entries, results: saved.results, settled: (e, text) => dispositions.get(e, text), triage, reviewClosed: closed, statusOf: entryStatus }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, entries, saved, dispositions, triage, applied, drafts, versions, manual, decisions.map, incoming],
  )
  const patterns = useMemo(() => patternsOf(issues), [issues])
  const live = { checked: entries.filter((e) => saved.results[e.id]).length, total: entries.length }
  return { pages, entries, pageOf, issues, patterns, live, results: saved.results, triage, setTriage, reload, decisions: decisions.map }
}
export type Audit = ReturnType<typeof useAudit>

