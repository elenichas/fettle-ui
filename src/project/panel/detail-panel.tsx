import { useEffect, useRef, useState } from "react"
import { ownerIn } from "../model/decisions"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { motion } from "motion/react"
import { Bot, Component, FileCode2, Layers, LoaderCircle, Monitor, ListChecks, PenTool, X } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Decision, Entry, Note } from "../model/types"
import { suggestName } from "../fixes/mark-finding"
import type { FrameA11y } from "../frames/project-frame"
import type { DecisionRecord, Dispositions } from "../model/decisions"
import { autofixCodeApi, bakeEditsApi, revertFixApi } from "../model/draft-api"
import { describeElements } from "../fixes/edit-elements"
import { confirmDialog, promptDialog } from "@/components/confirm"
import type { AutofixReport } from "./fix-step"
import type { AgentAsk } from "./agent-panel"
import { autofixBlocked, type Applied, type FixType, type Status } from "../model/review-model"
import type { ManualEdit, Picked } from "../model/manual"
import { EditorTab } from "./editor-panel"
import { useEditLayers } from "./edit-layers"
import { ChecksTab, type AutofixPreview } from "./panel-checks"
import { Badges } from "../canvases/components/badges"
import { ActionsTab, UndoRedo } from "./panel-actions"
import type { ResponsiveResult } from "../model/responsive"
import type { RoutingInfo } from "./panel-checks"
import { VariantsTab } from "./variants-panel"
import { scopeOf } from "../fixes/scope"
import { buttonsIn, mainLook, type Consolidation } from "../fixes/consolidate"
import { ScreenButtons } from "./screen-buttons"
import { markFinding } from "../fixes/mark-finding"
import { FindingLink, type Link } from "./finding-link"
import { drawnElsewhere, openNow, useFixCheck } from "./fix-remaining"
import { countGroups } from "../model/finding-groups"
import { duplicatePairs, mergeLabel, variantComponentOf, type Merges, type VariantMerge } from "../fixes/merges"
import { openMerge } from "./duplicate-merge"
import { Button } from "@/components/ui/button"

/** The panel's tabs: what the canvas found, the fixes, and changing it yourself. */
/** The edits someone was already asked about (here only, or the component too), per project and entry: asked once. */
const ASKED = new Map<string, Set<string>>()
const askedHere = (project: string, entry: string) => {
  const k = `${project}/${entry}`
  if (!ASKED.has(k)) ASKED.set(k, new Set())
  return ASKED.get(k)!
}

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
  pick: (selector: string, add?: boolean) => void
  tab: FixType | null
  setTab: (t: FixType | null) => void
  /** Opened to ask the agent about this kind of problem (an issue type id): the Agent tab has the request ready. */
  ask?: string
  /** Turns the sparkly cloud on the frame on or off. */
  setFixing: (kind: "autofix" | "ai" | "agent" | null) => void
  showOriginal: boolean
  setShowOriginal: (on: boolean) => void
  /** Which tab of the panel is open; kept by the canvas so it survives selecting another component. */
  /** What was decided for the buttons built on screens (a screen's Checks asks, where the button is). */
  consolidation: Consolidation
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
 * Checks: only what the canvas found. Agent: the design agent, for what the rules cannot fix. Autofix runs from Checks; undo and redo are in the header.
 * Removing and choosing between components happen on the canvas itself.
 */
/** The checks a result fails, each once: "<check> on <element>", whatever its value or how many copies show it. */
const failingIn = (r: { findings: Array<{ level: string; check: string; what: string }> } | undefined) => new Set((r?.findings ?? []).filter((f) => f.level === "fail").map((f) => `${f.check} on ${f.what}`))

export function DetailPanel(p: Props) {
  const { project, entry, status, a11y, hasDraft, panelTab, setPanelTab } = p
  // what the component's frame draws, for the Editor and for the edit actions (the agent's too)
  const layers = useEditLayers(project, entry, hasDraft)
  // the design agent: opened from Checks on one kind of problem, and working (the cloud on the frame)
  // (opened from the Audit to ask the agent about one kind: the request is ready in the Agent tab)
  const [agentAsk, setAgentAsk] = useState<AgentAsk | null>(p.ask ? { kind: p.ask, n: 1 } : null)
  useEffect(() => {
    setAgentAsk(p.ask ? { kind: p.ask, n: 1 } : null)
  }, [entry.id, p.ask])
  const [agentBusy, setAgentBusy] = useState(false)
  const variantOf = variantComponentOf(project, entry)
  // this component and another take the same props: they can be merged
  const pair = duplicatePairs(project).find((x) => [x.a, x.b].some((s) => entry.where === `${s.file}:${s.line}` || (entry.inPlace?.component === s.name && !!entry.where?.startsWith(`${s.file}:`))))

  // Autofix: rule-based and instant; the cloud stays for a moment so the change is visible.
  const [autofixReport, setAutofixReport] = useState<AutofixReport | null>(null)
  const [autofixError, setAutofixError] = useState<string | null>(null)
  const [autofixBusy, setAutofixBusy] = useState(false)
  useEffect(() => (setAutofixReport(null), setAutofixError(null)), [entry.id])
  // After Autofix the canvas re-checks the result; a result that fails a check the version before passed is undone at
  // once. Failures are compared as findings are counted everywhere: one check on one element is one, however many
  // copies of the component the frame draws (a fix's frame can draw more than the original's).
  const guard = useRef<{ failing: Set<string>; at: number } | null>(null)
  useEffect(() => {
    const g = guard.current
    const r = a11y?.draft
    // any result after the fix was written counts (the frame reloads with the new draft), a render failure included
    if (!g || !r?.at || r.at < g.at) return
    guard.current = null
    const worse = [...failingIn(r)].filter((k) => !g.failing.has(k))
    if (!worse.length) return
    void fetch("/__canvas/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: project.manifest.id, entry: draftKey(entry.id), action: "undo" }) }).then(() => {
      p.onDraftsChanged()
      setAutofixReport(null)
      // name what fails now that did not before, so the person knows what the rules broke
      setAutofixError(`Autofix was undone: its result fails ${worse.length === 1 ? "a check" : `${worse.length} checks`} that passed before (${worse.slice(0, 3).join("; ")}${worse.length > 3 ? `, and ${worse.length - 3} more` : ""}). Ask the design agent (Agent tab), or change it yourself in the Edit tab.`)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a11y?.draft?.at])
  const runAutofix = async (only?: string[][], policies?: string[]) => {
    setAutofixBusy(true)
    setAutofixError(null)
    p.setShowOriginal(false)
    p.setFixing("autofix")
    const started = Date.now()
    const failing = failingIn(p.hasCode ? a11y?.draft : a11y?.current)
    try {
      const report = await autofixCodeApi({ project: project.manifest.id, entry: draftKey(entry.id), where: entry.where, title: entry.title, ...(only?.length ? { only } : {}), ...(policies?.length ? { policies } : {}) })
      await new Promise((r) => setTimeout(r, Math.max(0, 1400 - (Date.now() - started))))
      setAutofixReport(report)
      if (report.changes.length) guard.current = { failing, at: started }
      p.onDraftsChanged()
    } catch (e) {
      setAutofixError(String((e as Error).message))
    } finally {
      setAutofixBusy(false)
      p.setFixing(null)
    }
  }
  // Edit opened from a finding starts on the element the finding is about. The edit layer's frame is still loading
  // when the tab opens, so the pick is asked for until the frame reports it (or a few seconds pass).
  const [wantPick, setWantPick] = useState<string | null>(null)
  const pickedNow = p.picked?.selector
  useEffect(() => {
    if (!wantPick || panelTab !== "edit") return
    if (pickedNow === wantPick) return setWantPick(null)
    let tries = 0
    p.pick(wantPick)
    const t = setInterval(() => (++tries > 8 ? setWantPick(null) : p.pick(wantPick)), 600)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantPick, panelTab, pickedNow])
  useEffect(() => setWantPick(null), [entry.id])
  // A change made in the Edit tab is a fix like any other: once the hand is off it, the rules write it into the
  // component's code where a class says the same (a theme colour, a weight, a size on the scale), so every screen that
  // shows the component gets it. An edit on an element another component drew asks where it belongs.
  const manualKey = JSON.stringify(p.manual)
  const drewAt = useRef(a11y?.draft?.at)
  drewAt.current = a11y?.draft?.at
  const baking = useRef(false)
  useEffect(() => {
    if (panelTab !== "edit" || !p.manual.length || baking.current) return
    const t = setTimeout(async () => {
      if (baking.current) return
      baking.current = true
      try {
        const id = project.manifest.id
        const elements = describeElements(project, entry.id, p.manual.map((m) => m.selector))
        const r = await bakeEditsApi({ project: id, entry: draftKey(entry.id), where: entry.where, title: entry.title, edits: p.manual, elements })
        let edits = r.edits
        // drawn by another component: this place only, or the component (and so every screen that shows it)
        const asked = askedHere(id, entry.id)
        for (const author of [...new Set(r.foreign.filter((f) => !asked.has(f.selector)).map((f) => f.author))]) {
          const theirs = r.foreign.filter((f) => f.author === author && !asked.has(f.selector)).map((f) => f.selector)
          const owner = p.routing.entries[author]
          for (const sel of theirs) asked.add(sel)
          if (!owner) continue
          const others = scopeOf(project, owner)?.screens.filter((x) => x !== entry.title) ?? []
          const here = scope?.kind === "screen" ? "this screen" : entry.title
          const both = await confirmDialog({
            title: `Update ${author} too?`,
            description: `This is part of the ${author} component. Updating ${author} changes it everywhere it is used${others.length ? `: ${others.join(", ")}` : ""}. Otherwise only ${here} changes.`,
            action: `Update ${author}`,
            cancel: `Only ${here}`,
          })
          if (!both) continue
          const mine = edits.filter((e) => theirs.includes(e.selector))
          const o = await bakeEditsApi({ project: id, entry: draftKey(owner.id), where: owner.where, title: owner.title, edits: mine, elements: Object.fromEntries(theirs.map((sel) => [sel, elements[sel]])) })
          // what the rules wrote into the component is no longer an edit of this place
          if (o.baked) edits = [...edits.filter((e) => !theirs.includes(e.selector)), ...o.edits]
        }
        if (r.baked || edits !== r.edits) {
          const keep = p.picked?.selector
          const at = Date.now()
          p.onDraftsChanged()
          // the visual edits that are now in the code go once the frame has drawn that code (checked it again), so the
          // canvas and its checks never show the look from before in between
          for (let i = 0; i < 40 && (drewAt.current ?? 0) < at; i++) await new Promise((res) => setTimeout(res, 100))
          p.setManual(edits)
          // the frame redraws with the new code: stay on what was selected
          if (keep) setWantPick(keep)
        }
      } catch {
        // the edits stay as they are: visual, written in when they are sent
      } finally {
        baking.current = false
      }
    }, 900)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manualKey, panelTab, entry.id])
  // one fix taken back: its lines go back to the source's, the rest of the fix stays
  const revertOne = async (classes: string[]) => {
    setAutofixError(null)
    setAutofixReport(null)
    await revertFixApi({ project: project.manifest.id, entry: draftKey(entry.id), where: entry.where, title: entry.title, only: [classes] })
    p.onDraftsChanged()
  }
  // A control with no name: a person says what it does, and that is written as its label where the control is drawn
  // (the component that owns it, when this is a screen showing that component). No AI.
  const nameIt = async (note: Note) => {
    const owner = ownerOf(note.text)
    const target = owner && owner !== (p.routing.self ?? entry.inPlace?.component ?? entry.title) ? p.routing.entries[owner] : undefined
    const name = await promptDialog({
      title: "What does this control do?",
      description: `A screen reader announces it as just “button”. Give it a short name that says what it does (“Show password”, “Close”).${target ? ` It is drawn by ${owner}, so the name is written there: every screen that shows ${owner} gets it.` : ""}`,
      placeholder: "Show password",
      initial: suggestName(entry.id, note),
      action: "Name it",
      required: true,
    })
    if (!name?.trim()) return
    const to = target ?? entry
    setAutofixError(null)
    setAutofixReport(null)
    try {
      await autofixCodeApi({ project: project.manifest.id, entry: draftKey(to.id), where: to.where, title: to.title, name: name.trim() })
      p.onDraftsChanged()
    } catch (e) {
      setAutofixError(String((e as Error).message))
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
  // the design agent: the cloud stays on the frame while it works, and its changes show as they are made
  useEffect(() => {
    if (agentBusy) p.setShowOriginal(false)
    p.setFixing(agentBusy ? "agent" : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentBusy])

  const fixed = hasDraft && !p.showOriginal
  const reviewClosed = !!p.applied?.merged && !!p.applied.retired
  // whose finding it is: the component that drew the element (from the live check), else the one this entry shows
  const ownerOf = (t: string) =>
    ownerIn([...(a11y?.current?.findings ?? []), ...(a11y?.draft?.findings ?? [])], t, entry.inPlace?.component ?? entry.title)
  const disposition = (t: string) => p.dispositions.get(entry.id, t, ownerOf(t))
  // a fix: what it leaves open is what the original had, minus what the fix's code no longer has (fix-remaining.ts)
  const fixCheck = useFixCheck(project, entry, fixed, a11y?.draft?.at)
  // one list for the header's badges, the Checks tab's number and its groups, and the card on the canvas (fix-remaining.ts)
  // (what another component draws inside this one is counted on it: drawnElsewhere)
  const openNotes = drawnElsewhere(openNow({ entry, fixed, result: fixed ? a11y?.draft : a11y?.current, reviewClosed, check: fixCheck, disposition }), { entry, findings: (fixed ? a11y?.draft : a11y?.current)?.findings, owners: p.routing.entries }).mine
  // for the design agent: what the fix took care of (open on the repo's version, not on the fix), as Checks' Fixed says
  const openTexts = new Set(openNotes.map((n) => n.text))
  const repoNotes = fixed ? drawnElsewhere(openNow({ entry, fixed: false, result: a11y?.current, reviewClosed, check: fixCheck, disposition }), { entry, findings: a11y?.current?.findings, owners: p.routing.entries }).mine : []
  const fixedNotes = repoNotes.filter((n) => !openTexts.has(n.text))
  // and what the changes made new that the live check does not measure: the design findings the fix's code has and
  // the repo's version does not (Checks lists them; the Edit strip counts only what renders)
  const repoTexts = new Set(repoNotes.map((n) => n.text))
  const newDesign = fixed ? openNotes.filter((n) => !n.text.startsWith("Accessibility: ") && !repoTexts.has(n.text)) : []
  // what breaks the theme counts its places in the code, as its badge does (one finding is a kind of value)
  const open = countGroups(openNotes).reduce((n, c) => n + c.n, 0)
  const settle = { get: disposition, set: (t: string, d: Parameters<Dispositions["set"]>[2]) => p.dispositions.set(entry.id, t, d, ownerOf(t)) }

  const [buttonLink, setButtonLink] = useState<Link | null>(null)
  // the file it is drawn in: a screen's page, or the component's own
  const ownFile = entry.pageFile ?? entry.where?.replace(/:\d+$/, "")
  const scope = scopeOf(project, entry)

  return (
    <motion.aside
      initial={{ x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 24, opacity: 0 }}
      transition={{ duration: 0.2 }}
      // on a phone it is a sheet from the bottom, the full width, the component it is about still in view above it
      className="bg-background top-canvas absolute right-3 bottom-3 z-10 flex w-panel flex-col overflow-hidden rounded-xl border shadow-lg max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-[45dvh]! max-sm:w-auto max-sm:rounded-b-none"
      aria-label={`${entry.title} details`}
      // the canvas's bottom row stops at its edge (canvas/tray.tsx)
      data-detail-panel=""
      // the panel itself never scrolls (its tabs' content does): focusing a field deep in a tab could move it, leaving the
      // header and the content out of sight with no way back
      onScroll={(e) => {
        if (e.currentTarget.scrollTop) e.currentTarget.scrollTop = 0
      }}
    >
      <header className="p-4 pb-0">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">{entry.title}</h2>
            {(entry.where ?? entry.pageFile) && (
              <p className="text-muted-foreground mt-0.5 flex items-center gap-1.5 font-mono text-xs">
                <FileCode2 className="size-3.5 shrink-0" />
                <span className="truncate">{entry.where ?? entry.pageFile}</span>
              </p>
            )}
            {scope && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-snug" data-scope={scope.kind}>
                {scope.kind === "screen" ? <Monitor className="mt-px size-3.5 shrink-0" /> : <Component className="mt-px size-3.5 shrink-0" />}
                <span>
                  <b className="font-semibold">{scope.short}.</b> <span className="text-muted-foreground">{scope.text}</span>
                </span>
              </p>
            )}
          </div>
          <Button variant="quiet" size="icon-sm" onClick={p.onClose} aria-label="Close details">
            <X className="size-4" />
          </Button>
        </div>
        {/* one line of one height, whatever loads into it (the history, a long version label): the tabs below never
            move under the pointer. The version label gives way first. */}
        <div className="mt-2.5 flex h-7 min-w-0 items-center gap-1.5">
          <span className="flex shrink-0 items-center gap-1.5">
            <Badges status={status} decision={p.decision ? { status: p.decision.status, note: p.decision.note } : undefined} notes={openNotes} checked={!!(fixed ? a11y?.draft : a11y?.current)} />
          </span>
          {/* every fix is a version: step back and forth between them, from any tab */}
          <UndoRedo project={project} entry={entry} onDraftsChanged={p.onDraftsChanged} setShowOriginal={p.setShowOriginal} onVersion={() => (setAutofixReport(null), setAutofixError(null))} />
        </div>
        {p.applied?.state === "error" && <p className="mt-2 text-xs text-danger">The last send left it out: {p.applied.error}</p>}
        <Tabs value={panelTab} onValueChange={(v) => setPanelTab(v as PanelTab)} className="mt-3">
          <TabsList variant="line" aria-label="Panel" className="h-9 w-full justify-start border-b">
            {(
              [
                { id: "checks", label: "Checks", icon: ListChecks, badge: open },
                { id: "actions", label: "Agent", icon: Bot, badge: 0 },
                { id: "edit", label: "Edit", icon: PenTool, badge: p.manual.length },
                // a library component with values to merge (Button's variants) gets its own tab
                ...(variantOf ? [{ id: "variants", label: "Variants", icon: Layers, badge: 0 }] : []),
              ] as Array<{ id: PanelTab; label: string; icon: typeof Layers; badge: number }>
            ).map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="flex-none text-ui">
                <t.icon /> {t.label}
                {!!t.badge && (
                  <Badge variant={t.id === "edit" ? "brand" : "danger"} className="px-1.5 tabular-nums" title={t.id === "edit" ? `${t.badge} edited element${t.badge > 1 ? "s" : ""}` : undefined}>
                    {t.badge}
                  </Badge>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </header>

      <div className={cn("flex-1 overflow-y-auto", panelTab !== "edit" && "p-4")}>
        {panelTab === "variants" && variantOf ? (
          <VariantsTab project={project} component={variantOf} merges={p.merges} setMerge={p.setMerge} />
        ) : panelTab === "edit" ? (
          <EditorTab project={project} entry={entry} a11y={a11y} manual={p.manual} setManual={p.setManual} picked={p.picked} pick={p.pick} openChecks={() => setPanelTab("checks")} hasCode={p.hasCode} layers={layers} onDraftsChanged={p.onDraftsChanged} owners={p.routing.entries} />
        ) : panelTab === "checks" ? (
          <>
          {/* the buttons its file builds instead of taking them from the library (a screen's, or a component's), each asked about here */}
          {buttonsIn(project, ownFile).length > 0 && (
            <div className="mb-3 space-y-3">
              <ScreenButtons
                project={project}
                buttons={buttonsIn(project, ownFile)}
                consolidation={p.consolidation}
                point={(b, row) => {
                  const note = b ? ({ level: "warn", check: "theme-button-corners", text: "", items: [{ value: (mainLook(b).cls.split(/\s+/).find((c) => /^rounded(-|$)/.test(c)) ?? ""), label: b.label, count: 1, files: [b.file], add: !/(^|\s)rounded(-|\s|$)/.test(mainLook(b).cls) }] } as Note) : null
                  setButtonLink(note && row ? { from: row.getBoundingClientRect(), to: markFinding(entry.id, note) } : (markFinding(entry.id, null), null))
                }}
              />
              <FindingLink link={buttonLink} />
            </div>
          )}
          {/* Autofix runs here, where the findings are: what it is doing, and why when it changed nothing */}
          {autofixBusy ? (
            <p className="text-muted-foreground mb-3 flex items-center gap-2 text-xs"><LoaderCircle className="size-3.5 animate-spin" /> Autofix is fixing it…</p>
          ) : autofixError ? (
            <p className="mb-3 rounded-lg border border-danger/30 bg-danger/5 p-2.5 text-xs text-danger">{autofixError}</p>
          ) : autofixReport && !autofixReport.changes.length ? (
            <p className="text-muted-foreground mb-3 rounded-lg border p-2.5 text-xs">Autofix&apos;s rules had nothing to change for this. Ask the design agent (Agent tab), change it yourself in the Edit tab, or settle it.</p>
          ) : null}
          {pair && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-primary/5 p-2.5 text-xs">
              <span className="min-w-0 flex-1">
                {p.merges[pair.id] ? <>Merged: <b>{mergeLabel(p.merges[pair.id])}</b>, waiting in Send to repo.</> : <>{pair.a.name} and {pair.b.name} are duplicates: the same props, written twice.</>}
              </span>
              <Button variant="outline" size="compact" onClick={() => openMerge(pair.id)} className="text-xs">
                <Layers className="size-3.5" /> {p.merges[pair.id] ? "See the merge" : "Merge duplicates…"}
              </Button>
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
            onRevert={revertOne}
            onName={(n) => void nameIt(n)}
            ownerOf={(text) => {
              const name = ownerOf(text)
              const e = name && name !== (p.routing.self ?? entry.inPlace?.component ?? entry.title) ? p.routing.entries[name] : undefined
              return e ? { name: name!, reach: scopeOf(project, e)?.short ?? "a shared component", open: () => p.routing.openEntry(e.id) } : null
            }}
            onSuggest={(t, only, select, policies, kind) => {
              // Autofix is instant, rule-based and can be undone: it runs here, and what it fixed moves to Fixed in
              // this list. The agent opens its own tab, with a message about this kind ready for the person's guidance.
              if (t === "autofix") return void runAutofix(only, policies)
              // a small visual change: the Edit tab, to make it by hand
              if (t === "manual") return setWantPick(select ?? null), setPanelTab("edit")
              if (t === "ai") setAgentAsk((a) => ({ kind, n: (a?.n ?? 0) + 1 }))
              p.setTab(t)
              setPanelTab("actions")
            }}
          />
          </>
        ) : (
          <ActionsTab {...p} owners={p.routing.entries} openEditor={() => setPanelTab("edit")} preview={preview} onVersion={() => (setAutofixReport(null), setAutofixError(null))} notes={openNotes} fixedNotes={fixedNotes} newDesign={newDesign} checkedAt={(fixed ? a11y?.draft : a11y?.current)?.at} fixed={fixed} agentAsk={agentAsk} onAgentBusy={setAgentBusy} runAutofix={() => void runAutofix()} autofixBusy={autofixBusy} autofixReport={autofixReport} autofixError={autofixError} />
        )}
      </div>
      <footer className="text-muted-foreground border-t px-4 py-2 text-xs">
        Scanned {new Date(project.scan.scannedAt).toLocaleString()} at {project.scan.commit}
      </footer>
    </motion.aside>
  )
}
