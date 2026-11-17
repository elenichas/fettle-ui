import { useEffect, useRef, useState } from "react"
import { ownerIn } from "./decisions"
import { tabKeys } from "./tab-keys"
import { motion } from "motion/react"
import { FileCode2, Layers, ListChecks, PenTool, Wrench, X } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Decision, Entry } from "./types"
import type { FrameA11y } from "./project-frame"
import type { DecisionRecord, Dispositions } from "./decisions"
import { autofixCodeApi } from "./draft-api"
import { useAiFixer, type AutofixReport } from "./fix-step"
import { autofixBlocked, openFindings, type Applied, type FixType, type Status } from "./review-model"
import type { ManualEdit, Picked } from "./manual"
import { EditorTab } from "./editor-panel"
import { ChecksTab, type AutofixPreview } from "./panel-checks"
import { Badges } from "./badges"
import { ActionsTab } from "./panel-actions"
import type { ResponsiveResult } from "./responsive"
import type { RoutingInfo } from "./panel-checks"
import { VariantsTab } from "./variants-panel"
import { duplicatePairs, mergeLabel, variantComponentOf, type Merges, type VariantMerge } from "./merges"
import { openMerge } from "./duplicate-merge"

/** The panel's tabs: what the canvas found, the fixes, and changing it yourself. */
export type PanelTab = "checks" | "actions" | "edit" | "variants"

type Props = {
  project: Project
  entry: Entry
  status: Status
  a11y?: FrameA11y
  hasDraft: boolean
  hasCode: boolean
  applied?: Applied
  onDraftsChanged: () => void
  onAppliedChanged: () => void
  decision?: DecisionRecord
  setDecision: (status: Decision | null, note?: string) => void
  onClose: () => void
  manual: ManualEdit[]
  setManual: (edits: ManualEdit[]) => void
  /** The element selected in the Edit tab, and selecting one by selector (its parent, an edited one). */
  picked: Picked | null
  pick: (selector: string) => void
  tab: FixType | null
  setTab: (t: FixType | null) => void
  /** Turns the sparkly cloud on the frame on or off. */
  setFixing: (kind: "autofix" | "ai" | null) => void
  showOriginal: boolean
  setShowOriginal: (on: boolean) => void
  /** Which tab of the panel is open; kept by the canvas so it survives selecting another component. */
  panelTab: PanelTab
  setPanelTab: (t: PanelTab) => void
  /** The project's merges (merges.ts): the Variants tab makes and undoes them. */
  merges: Merges
  setMerge: (id: string, m: VariantMerge | null) => void
  responsive: ResponsiveResult | null
  allWidths: boolean
  showAllWidths: () => void
  /** Where each fix belongs, and how far this component reaches. */
  routing: RoutingInfo
  dispositions: Dispositions
  /** Failing checks that appeared when main moved: "<check> on <what>" → the commit. */
  newSince: Record<string, string>
  logs: Record<string, string[]>
}

/**
 * The panel for the selected component: a header with its status, then two tabs.
 * Checks: only what the canvas found. Actions: the three ways to fix, versions, and applying to the repo.
 * Removing and choosing between components happen on the canvas itself.
 */
export function DetailPanel(p: Props) {
  const { project, entry, status, a11y, hasDraft, panelTab, setPanelTab } = p
  const fixer = useAiFixer(p)
  const variantOf = variantComponentOf(project, entry)
  // this component and another take the same props: they can be merged
  const pair = duplicatePairs(project).find((x) => [x.a, x.b].some((s) => entry.where === `${s.file}:${s.line}` || (entry.inPlace?.component === s.name && !!entry.where?.startsWith(`${s.file}:`))))

  // Autofix: rule-based and instant; the cloud stays for a moment so the change is visible.
  const [autofixReport, setAutofixReport] = useState<AutofixReport | null>(null)
  const [autofixError, setAutofixError] = useState<string | null>(null)
  const [autofixBusy, setAutofixBusy] = useState(false)
  useEffect(() => (setAutofixReport(null), setAutofixError(null)), [entry.id])
  // After Autofix the canvas re-checks the result; a result with more failures than before is undone at once.
  const guard = useRef<{ before: number; at: number } | null>(null)
  useEffect(() => {
    const g = guard.current
    const r = a11y?.draft
    // any result after the fix was written counts (the frame reloads with the new draft), a render failure included
    if (!g || !r?.at || r.at < g.at) return
    guard.current = null
    if (r.issues <= g.before) return
    void fetch("/__canvas/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: project.manifest.id, entry: draftKey(entry.id), action: "undo" }) }).then(() => {
      p.onDraftsChanged()
      setAutofixReport(null)
      setAutofixError(`Autofix made it worse (${g.before} → ${r.issues} failing checks), so it was undone. Use AI fix, or change it yourself in the Edit tab.`)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a11y?.draft?.at])
  const runAutofix = async () => {
    setAutofixBusy(true)
    setAutofixError(null)
    p.setShowOriginal(false)
    p.setFixing("autofix")
    const started = Date.now()
    const before = (p.hasCode ? a11y?.draft?.issues : a11y?.current?.issues) ?? 0
    try {
      const report = await autofixCodeApi({ project: project.manifest.id, entry: draftKey(entry.id), where: entry.where, title: entry.title })
      await new Promise((r) => setTimeout(r, Math.max(0, 1400 - (Date.now() - started))))
      setAutofixReport(report)
      if (report.changes.length) guard.current = { before, at: started }
      p.onDraftsChanged()
    } catch (e) {
      setAutofixError(String((e as Error).message))
    } finally {
      setAutofixBusy(false)
      p.setFixing(null)
    }
  }
  // Autofix dry run: what the rules would change on the version shown, so routes are honest before anything runs.
  const [preview, setPreview] = useState<AutofixPreview>(null)
  const [previewTick, setPreviewTick] = useState(0)
  useEffect(() => {
    const hot = import.meta.hot
    const bump = (d: { project: string; key?: string }) => d.project === project.manifest.id && (!d.key || d.key === "policies") && setPreviewTick((n) => n + 1)
    hot?.on("canvas:history", bump)
    hot?.on("canvas:store", bump)
    return () => {
      hot?.off("canvas:history", bump)
      hot?.off("canvas:store", bump)
    }
  }, [project.manifest.id])
  useEffect(() => {
    setPreview(null)
    if (autofixBlocked(entry) || entry.confidence === "not-rendered") return
    let alive = true
    fetch("/__canvas/autofix-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: project.manifest.id, entry: draftKey(entry.id), where: entry.where, title: entry.title, dry: true }) })
      .then((r) => (r.ok ? r.json() : { changes: [] }))
      .then((d) => alive && setPreview({ changes: d.changes ?? [] }), () => alive && setPreview({ changes: [] }))
    return () => void (alive = false)
    // keyed on the entry's identity, not the object: it is rebuilt on every render of the canvas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.manifest.id, entry.id, entry.where, p.hasCode, previewTick, autofixReport])
  // AI fix: the cloud stays while Claude writes and while the canvas re-checks (and retries).
  useEffect(() => {
    if (fixer.busy) p.setShowOriginal(false)
    p.setFixing(fixer.busy ? "ai" : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixer.busy])

  const fixed = hasDraft && !p.showOriginal
  const reviewClosed = !!p.applied?.merged && !!p.applied.retired
  // whose finding it is: the component that drew the element (from the live check), else the one this entry shows
  const ownerOf = (t: string) =>
    ownerIn([...(a11y?.current?.findings ?? []), ...(a11y?.draft?.findings ?? [])], t, entry.inPlace?.component ?? entry.title)
  const disposition = (t: string) => p.dispositions.get(entry.id, t, ownerOf(t))
  const openNotes = openFindings({ entry: fixed ? { ...entry, findings: [] } : entry, result: fixed ? a11y?.draft : a11y?.current, reviewClosed, disposition })
  // what breaks the theme counts its places in the code, as its badge does (one finding is a kind of value)
  const open = openNotes.reduce((n, x) => n + (x.items?.reduce((c, i) => c + i.count, 0) || 1), 0)
  const settle = { get: disposition, set: (t: string, d: Parameters<Dispositions["set"]>[2]) => p.dispositions.set(entry.id, t, d, ownerOf(t)) }

  return (
    <motion.aside
      initial={{ x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 24, opacity: 0 }}
      transition={{ duration: 0.2 }}
      // on a phone it is a sheet from the bottom, the full width, the component it is about still in view above it
      className="bg-background absolute right-3 bottom-3 z-10 flex w-[420px] flex-col overflow-hidden rounded-xl border shadow-lg max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-[45dvh]! max-sm:w-auto max-sm:rounded-b-none"
      style={{ top: "var(--canvas-top, 64px)" }}
      aria-label={`${entry.title} details`}
    >
      <header className="p-4 pb-0">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">{entry.title}</h2>
            {entry.where && (
              <p className="text-muted-foreground mt-0.5 flex items-center gap-1.5 font-mono text-xs">
                <FileCode2 className="size-3.5 shrink-0" />
                <span className="truncate">{entry.where}</span>
              </p>
            )}
          </div>
          <button onClick={p.onClose} aria-label="Close details" className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <Badges status={status} decision={p.decision ? { status: p.decision.status, note: p.decision.note } : undefined} notes={openNotes} checked={!!(fixed ? a11y?.draft : a11y?.current)} />
        </div>
        <div role="tablist" aria-label="Panel" onKeyDown={tabKeys} className="mt-3 -mb-px flex gap-4 border-b">
          {(
            [
              { id: "checks", label: "Checks", icon: ListChecks, badge: open },
              { id: "actions", label: "Actions", icon: Wrench, badge: 0 },
              { id: "edit", label: "Edit", icon: PenTool, badge: p.manual.length },
              // a library component with values to merge (Button's variants) gets its own tab
              ...(variantOf ? [{ id: "variants", label: "Variants", icon: Layers, badge: 0 }] : []),
            ] as Array<{ id: PanelTab; label: string; icon: typeof Layers; badge: number }>
          ).map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={panelTab === t.id}
              tabIndex={panelTab === t.id ? 0 : -1}
              onClick={() => setPanelTab(t.id)}
              className={cn("flex items-center gap-1.5 border-b-2 pb-2 text-[13px] font-medium", panelTab === t.id ? "border-foreground text-foreground" : "text-muted-foreground hover:text-foreground border-transparent")}
            >
              <t.icon className="size-3.5" /> {t.label}
              {!!t.badge && <span className={cn("rounded-full px-1.5 text-[12px] font-semibold tabular-nums", t.id === "edit" ? "bg-fuchsia-500/15 text-fuchsia-700" : "bg-red-500 text-white")} title={t.id === "edit" ? `${t.badge} edited element${t.badge > 1 ? "s" : ""}` : undefined}>{t.badge}</span>}
            </button>
          ))}
        </div>
      </header>

      <div className={cn("flex-1 overflow-y-auto", panelTab !== "edit" && "p-4")}>
        {panelTab === "variants" && variantOf ? (
          <VariantsTab project={project} component={variantOf} merges={p.merges} setMerge={p.setMerge} />
        ) : panelTab === "edit" ? (
          <EditorTab project={project} entry={entry} a11y={a11y} manual={p.manual} setManual={p.setManual} picked={p.picked} pick={p.pick} openChecks={() => setPanelTab("checks")} hasCode={p.hasCode} />
        ) : panelTab === "checks" ? (
          <>
          {pair && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/60 p-2.5 text-[12.5px]">
              <span className="min-w-0 flex-1">
                {p.merges[pair.id] ? <>Merged: <b>{mergeLabel(p.merges[pair.id])}</b>, waiting in Send to repo.</> : <>{pair.a.name} and {pair.b.name} are duplicates: the same props, written twice.</>}
              </span>
              <button onClick={() => openMerge(pair.id)} className="hover:bg-accent flex h-7 items-center gap-1.5 rounded-md border bg-white px-2 text-[12px] font-medium">
                <Layers className="size-3.5" /> {p.merges[pair.id] ? "See the merge" : "Merge duplicates…"}
              </button>
            </div>
          )}
          <ChecksTab
            project={project}
            entry={entry}
            a11y={a11y}
            fixed={fixed}
            responsive={p.responsive}
            allWidths={p.allWidths}
            showAllWidths={p.showAllWidths}
            routing={p.routing}
            settle={settle}
            settled={p.dispositions.map[entry.id] ?? {}}
            reviewClosed={reviewClosed}
            newSince={p.newSince}
            preview={preview}
            logs={p.logs}
            onSuggest={(t) => {
              // Autofix is instant, rule-based and can be undone: pressing it here runs it, and Actions shows what it
              // changed, with Compare and send next. AI fix (it costs a Claude call) opens its tool
              // there, ready to start.
              p.setTab(t)
              if (t === "autofix") void runAutofix()
              setPanelTab("actions")
            }}
          />
          </>
        ) : (
          <ActionsTab {...p} openEditor={() => setPanelTab("edit")} preview={preview} onVersion={() => (setAutofixReport(null), setAutofixError(null))} fixer={fixer} runAutofix={runAutofix} autofixBusy={autofixBusy} autofixReport={autofixReport} autofixError={autofixError} />
        )}
      </div>
      <footer className="text-muted-foreground border-t px-4 py-2 text-[12px]">
        Scanned {new Date(project.scan.scannedAt).toLocaleString()} at {project.scan.commit}
      </footer>
    </motion.aside>
  )
}
