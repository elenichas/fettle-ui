import { setUrlParams, urlParam } from "../../shell/url-state"
import { useSpacingCheck } from "../../model/spacing-check"
import { WonkyWidget, type WonkyHistory } from "../../panel/spacing-panel"
import { SHOWS, showCounts, showsStatus, type Show } from "./show-filter"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence } from "motion/react"
import { ArrowLeft, ArrowUpRight, ChevronRight, LayoutGrid } from "lucide-react"
import { Canvas, useViewStore, zoomAt } from "@/canvas/canvas"
import { MovedBar, startDrag, useOffsets, useOverlaps } from "@/canvas/move"
import { autoId, draftKey, type Project } from "@/projects"
import { VIEWPORTS, type Decision, type Entry, type Page, type Section } from "../../model/types"
import { componentPages, newFromMain, newScreens } from "./pages"
import { ProjectFrame, withOtherWidths, type FrameA11y } from "../../frames/project-frame"
import { ProjectToolbar, canvasTop, type ViewportMode } from "../../shell/project-toolbar"
import { DetailPanel, type PanelTab } from "../../panel/detail-panel"
import type { AgentRequest } from "../../panel/agent-panel"
import { ownerIn, useDecisions, useDispositions } from "../../model/decisions"
import { UpdateBanner } from "../../shell/update-banner"
import { draftApi, draftVersions, listDrafts, repoApi } from "../../model/draft-api"
import { CanvasActions } from "./canvas-actions"
import { BadgeLegend } from "./badge-legend"
import { applyPlan } from "../../panel/panel-actions"
import { usePlacements } from "./placements"
import type { ResponsiveResult } from "../../model/responsive"
import { PENDING, WAITING, statusOf, type Applied, type FixType, type Status } from "../../model/review-model"
import { applyEdit, applyManualOps, describeEdit, describeOps, manualApi, manualOps, type ManualEdit, type ManualOp, type Picked } from "../../model/manual"
import { myName, presenceSession } from "@/canvas/presence"
import { notify } from "@/canvas/notice"
import { useOutbox } from "../../model/outbox"
import { sampleData } from "./coverage"
import { componentBrief, duplicatePairs, entryMerges, mergeLabel, mergesKey, mergeSentence, useMerges, type ComponentMerge, type VariantMerge } from "../../fixes/merges"
import { DuplicateMerge, OPEN_MERGE } from "../../panel/duplicate-merge"
import type { SendCandidate } from "../../shell/send-menu"
import type { Tool } from "@/preview/measure"
import { componentOf, entriesByComponent, reachOf } from "../flows/flows"
import type { CanvasId } from "../../shell/canvas-switch"
import { isGroup, readPlan, useConsolidation } from "../../fixes/consolidate"
import { useButtonsChange } from "../../fixes/buttons-change"
import { useWorkspace } from "../../model/workspace"
import { scopeOf } from "../../fixes/scope"
import { draftCodes, useDraftCodes } from "../../model/draft-codes"
import { OPEN_ENTRY, PLACE_ENTRY, THEME_FOCUS, markTheme, type ThemeFocus, type ToPlace } from "../../fixes/theme-focus"
import { storageKey } from "@/lib/storage"
import { CanvasShell, useSidebarOpen } from "../../shell/chrome"
import { CHROME_GAP, PANEL_EDGE, PANEL_WIDTH, SIDEBAR_WIDTH } from "../../shell/layout"
import { Button } from "@/components/ui/button"
import { withChecks } from "../../model/finding-groups"

/** One empty list of edits: a new [] on every render would read as new edits to the frames, again and again. */
const NO_EDITS: ManualEdit[] = []

const MIN_Z = 0.06
const MAX_Z = 3
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z))
const readLocal = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
const writeLocal = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* storage blocked */
  }
}

/** Where the details sheet starts on a phone, as a share of the window's height. */
const PHONE_SHEET_TOP = 0.45

type CanvasProps = {
  project: Project
  /** An entry to open on arrival (asked for by the User flows canvas). */
  focusEntry?: string
  /** The panel tab to open it on. */
  focusTab?: "checks" | "actions"
  /** The flow screen the user came from, to go back to. */
  focusFrom?: { key: string; title: string }
  /** Opened to ask the agent about one kind of problem (from the Audit): its Agent tab opens with the request ready. */
  focusAsk?: AgentRequest
  /** Open the next component to ask the agent about, with the same request. */
  askNext?: (entry: string, ask: AgentRequest) => void
  /** Open a flow screen ("<flow>/<screen>") on the User flows canvas. */
  openScreen: (key: string) => void
  setCanvas: (c: CanvasId) => void
  /** The page the address names (/p/<project>/components/<page>), and how to put one there. */
  page?: string
  setPage: (page: string) => void
}

export function ProjectCanvas({ project, page: routePage, setPage, focusEntry, focusTab, focusFrom, focusAsk, askNext, openScreen, setCanvas }: CanvasProps) {
  const { manifest } = project
  const key = storageKey("project", manifest.id)
  const worldRef = useRef<HTMLDivElement>(null)
  // where the canvas is looking is not state of this page: panning and zooming must not render it again (canvas.tsx)
  const view = useViewStore({ x: 80, y: 120, z: 0.5 })
  const setView = view.set
  const setViewState = view.set

  const placements = usePlacements(manifest.id)
  // what was fixed on the canvas is not open any more (workspace.ts)
  const workspace = useWorkspace(manifest.id)
  // nor is what a component's or a screen's fix no longer has (draft-codes.ts): the Theme counts those too
  const fixCodes = useDraftCodes(manifest.id)
  // nor is a button built on a screen, once it was decided what it becomes (consolidate.ts)
  const buttonsDecided = JSON.stringify(readPlan(manifest.id).choices)
  const pages: Page[] = useMemo(() => componentPages(project, placements.list), [project, placements.list, workspace, fixCodes, buttonsDecided])
  const pageOf = (id: string) => pages.find((p) => p.sections.some((s) => s.entries.some((e) => e.id === id)))
  const [pageId, setPageId] = useState(() => (focusEntry && pageOf(focusEntry)?.id) || routePage || pages[0].id)
  /** An entry to select and zoom to once its page is on screen. */
  const pendingFocus = useRef<string | null>(focusEntry ?? null)
  /**
   * Isolation: arriving from a flow screen shows only the component to fix, not the whole page around it.
   * Going on to one of its parts (or to what uses it) adds to the trail, so the way back stays visible.
   */
  const [isolate, setIsolate] = useState<string[]>(focusEntry ? [focusEntry] : [])
  const isolated = isolate[isolate.length - 1] ?? null
  const page: Page = pages.find((p) => p.id === pageId) ?? pages[0]
  const [themeId, setThemeId] = useState<string>(() => readLocal(`${key}:theme`, manifest.themes[0].id))
  const theme = manifest.themes.find((t) => t.id === themeId) ?? manifest.themes[0]
  const [viewport, setViewport] = useState<ViewportMode>(() => readLocal(`${key}:viewport`, "phone"))
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
  const [showA11y, setShowA11y] = useState(true)
  /** Show only what main has: hides things decided on the canvas that the repo has not caught up with, and proposals. */
  const [onlyMain, setOnlyMain] = useState(false)
  // which components the page shows, by where they stand (kept in the address, so a link opens the same list)
  const [show, setShowState] = useState<Show>(() => (SHOWS.some((s) => s.id === urlParam("show")) ? (urlParam("show") as Show) : "all"))
  const setShow = (s: Show) => (setShowState(s), setUrlParams({ show: s === "all" ? null : s }))
  // selection: one component opens the panel; shift-click adds more to compare them on the canvas
  const [selection, setSelection] = useState<string[]>([])
  const selected = selection.length === 1 ? selection[0] : null
  const setSelected = (id: string | null) => setSelection(id ? [id] : [])
  const select = (id: string, add: boolean) => {
    setSelection((s) => (add ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]))
    // the details panel opens over the right of the canvas: slide the frame clear of it (and of the sidebar)
    setTimeout(() => reveal(id), 60)
  }
  /** Pan (never zoom) so a frame is not under the details panel or the sidebar. */
  const reveal = (id: string) => {
    const el = worldRef.current?.querySelector<HTMLElement>(`[data-fit="${CSS.escape(id)}"]`)
    if (!el || window.innerWidth < 640) return
    const r = el.getBoundingClientRect()
    const left = (sidebarOpen ? SIDEBAR_WIDTH + CHROME_GAP : 0) + 24
    const right = window.innerWidth - PANEL_EDGE
    const top = canvasTop() + 70
    let dx = 0
    if (r.right > right) dx = right - r.right
    if (r.left + dx < left) dx = left - r.left
    const dy = r.top < top ? top - r.top : r.top > window.innerHeight - 160 ? window.innerHeight - 320 - r.top : 0
    if (dx || dy) setViewState((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
  }
  const [panelTab, setPanelTab] = useState<PanelTab>(focusTab ?? "checks")
  const [a11y, setA11y] = useState<Record<string, FrameA11y>>({})
  const [seen, setSeen] = useState<{ firstSeen: Record<string, Record<string, string>>; logs: Record<string, string[]> }>({ firstSeen: {}, logs: {} })
  const [responsive, setResponsive] = useState<Record<string, ResponsiveResult | null>>({})
  const onResponsive = useCallback((id: string, r: ResponsiveResult | null) => setResponsive((m) => ({ ...m, [id]: r })), [])
  const [drafts, setDrafts] = useState<Set<string>>(new Set())
  /** The fixes on the canvas have been listed (until then "no fixes" is not known: see ready, below). */
  const [draftsLoaded, setDraftsLoaded] = useState(false)
  const decisions = useDecisions(manifest.id)
  const dispositions = useDispositions(manifest.id)
  const consolidation = useConsolidation(manifest.id)
  const outbox = useOutbox(manifest.id)
  // what was decided for the buttons built on screens goes to the repo as one change (fixes/buttons-change.ts)
  useButtonsChange(project, consolidation.plan, outbox)
  // merges made on the canvas (variants of a component, duplicate components), and the merge view for duplicates
  const { merges, set: setMerge, loaded: mergesLoaded } = useMerges(manifest.id)
  const mKey = mergesKey(merges)
  const pairs = useMemo(() => duplicatePairs(project), [project])
  const [mergePair, setMergePair] = useState<string | null>(() => urlParam("merge"))
  useEffect(() => {
    const on = (e: Event) => setMergePair((e as CustomEvent<{ pair: string }>).detail.pair)
    window.addEventListener(OPEN_MERGE, on)
    return () => window.removeEventListener(OPEN_MERGE, on)
  }, [])

  const [versions, setVersions] = useState<Record<string, string>>({})
  const refreshDrafts = useCallback(
    () => Promise.all([listDrafts(manifest.id).then((d) => setDrafts(new Set(d))).finally(() => setDraftsLoaded(true)), draftVersions(manifest.id).then(setVersions), draftCodes.load(manifest.id)]),
    [manifest.id],
  )
  // any fix that rewrites a draft (AI fix finishing, undo, redo) can change its version
  useEffect(() => {
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === manifest.id && void refreshDrafts()
    hot?.on("canvas:history", on)
    hot?.on("canvas:autofix", on)
    return () => {
      hot?.off("canvas:history", on)
      hot?.off("canvas:autofix", on)
    }
  }, [manifest.id, refreshDrafts])
  useEffect(() => void refreshDrafts(), [refreshDrafts])

  // Fixes applied to repo branches; re-read when a branch changes or the watcher fetches main (it may now be merged).
  const [applied, setApplied] = useState<Record<string, Applied>>({})
  const refreshApplied = useCallback(() => repoApi.list(manifest.id).then((l) => setApplied(Object.fromEntries(l.map((a) => [a.entry, a])))), [manifest.id])
  useEffect(() => {
    void refreshApplied()
    const hot = import.meta.hot
    const on = () => void refreshApplied()
    // a merged fix's draft was retired: the component shows main's code again
    const retired = (d: { project: string; entry: string }) => {
      if (d.project !== manifest.id) return
      void refreshApplied()
      void refreshDrafts()
      takeManual(d.entry, [])
    }
    hot?.on("canvas:applied", on)
    hot?.on("canvas:status", on)
    hot?.on("canvas:retired", retired)
    return () => {
      hot?.off("canvas:applied", on)
      hot?.off("canvas:status", on)
      hot?.off("canvas:retired", retired)
    }
  }, [refreshApplied, refreshDrafts, manifest.id])
  // Manual edits per draft key (drafts/<key>.manual.json), the inspect toggle, and the element picked in a fix frame.
  const [manual, setManualState] = useState<Record<string, ManualEdit[]>>({})
  const [manualLoaded, setManualLoaded] = useState(false)
  // Several people can edit one component: what the server last confirmed (per draft key) and what this tab has
  // now. A save sends the property changes between the two (manualOps), and the server merges them with everyone's.
  const confirmedManual = useRef<Record<string, ManualEdit[]>>({})
  const latestManual = useRef<Record<string, ManualEdit[]>>({})
  /** The server's edits for a key, with this tab's changes it has not saved yet put back on top. */
  const takeManual = useCallback((key: string, server: ManualEdit[]) => {
    const pending = manualOps(confirmedManual.current[key] ?? [], latestManual.current[key] ?? [])
    confirmedManual.current[key] = server
    const next = pending.length ? applyManualOps(server, pending).edits : server
    latestManual.current[key] = next
    setManualState((m) => ({ ...m, [key]: next }))
  }, [])
  useEffect(() => {
    manualApi.list(manifest.id).then(async (keys) => {
      const all = await Promise.all(keys.map(async (k) => [k, await manualApi.get(manifest.id, k)] as const))
      for (const [k, edits] of all) takeManual(k, edits)
    }).finally(() => setManualLoaded(true))
  }, [manifest.id, takeManual])
  const titleOf = (key: string) => all.find((e) => draftKey(e.id) === key)?.title ?? "a component"
  const manualTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const saveManual = async (key: string) => {
    const next = latestManual.current[key] ?? []
    const ops = manualOps(confirmedManual.current[key] ?? [], next)
    if (!ops.length) return
    try {
      const r = await manualApi.patch(manifest.id, key, { ops, from: presenceSession, by: myName() })
      confirmedManual.current[key] = r.edits
      // nothing newer here: show the server's edits, which include everyone's
      if (latestManual.current[key] === next) takeManual(key, r.edits)
      if (r.conflicts.length) notify(`Your change replaced one someone else had just made on ${titleOf(key)}: ${describeOps(r.conflicts)}.`)
    } catch (e) {
      notify(`Your edit to ${titleOf(key)} is not saved: ${(e as Error).message}. It stays on screen; edit again to retry.`, "error")
    }
  }
  const setManual = (key: string, edits: ManualEdit[]) => {
    latestManual.current[key] = edits
    setManualState((m) => ({ ...m, [key]: edits }))
    // one timer per component: editing another one straight after must not drop this one's save
    clearTimeout(manualTimers.current[key])
    manualTimers.current[key] = setTimeout(() => void saveManual(key), 250)
  }
  // someone else's edits: merged in live; said when it is the component you have open
  const selectedKey = selected ? draftKey(selected) : null
  const selectedKeyRef = useRef(selectedKey)
  selectedKeyRef.current = selectedKey
  useEffect(() => {
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string; from?: string; by?: string; ops: ManualOp[] }) => {
      if (d.project !== manifest.id || d.from === presenceSession) return
      void manualApi.get(manifest.id, d.entry).then((edits) => {
        takeManual(d.entry, edits)
        if (selectedKeyRef.current === d.entry && d.ops.length) notify(`${d.by ?? "Someone"} changed ${titleOf(d.entry)}: ${describeOps(d.ops)}.`)
      })
    }
    hot?.on("canvas:manual", on)
    return () => hot?.off("canvas:manual", on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest.id, takeManual])
  // Which components are being fixed right now (the sparkly cloud), and whether to show the original instead of the fix.
  const [fixing, setFixingState] = useState<Record<string, "autofix" | "ai" | "agent" | null>>({})
  const panelOwns = useRef(new Set<string>())
  const setFixing = useCallback((id: string, kind: "autofix" | "ai" | "agent" | null, fromPanel = false) => {
    if (fromPanel) kind ? panelOwns.current.add(id) : panelOwns.current.delete(id)
    setFixingState((m) => ({ ...m, [id]: kind }))
  }, [])
  // AI fixes run on the server: show the cloud for them even when the panel is closed.
  useEffect(() => {
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string; job: { state: string } }) => {
      if (d.project !== manifest.id) return
      const e = all.find((x) => draftKey(x.id) === d.entry)
      if (!e || panelOwns.current.has(e.id)) return
      setFixingState((m) => ({ ...m, [e.id]: d.job.state === "running" ? "ai" : null }))
    }
    hot?.on("canvas:autofix", on)
    return () => hot?.off("canvas:autofix", on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest.id])
  const [showOriginal, setShowOriginal] = useState(false)
  useEffect(() => setShowOriginal(false), [selected])
  // the selected component is in the address, so a link (or a reload) opens it again
  useEffect(() => setUrlParams({ e: selected }), [selected])
  const [picked, setPicked] = useState<Picked | null>(null)
  /** Select an element of the edit layer from the Editor panel; n makes the same selector a new request. */
  const [pick, setPick] = useState<{ selector: string; n: number; add?: boolean } | undefined>(undefined)
  const [fixTab, setFixTab] = useState<FixType | null>(null)
  useEffect(() => {
    setPicked(null)
    setPick(undefined)
    setFixTab(null)
  }, [selected])
  // The Edit tab turns the selected component into its edit layer, where you measure and change it.
  // Wonky Watch on: the selected one is measured as you point at it, and takes its fixes as edits
  const wonky = useSpacingCheck()
  const wonkyOn = (id: string | null) => !!id && wonky && !isGroup(id) && id !== "themes"
  const tool: Tool = selected && panelTab === "edit" ? "edit" : wonkyOn(selected) ? "measure" : "off"
  useEffect(() => setPicked(null), [tool])
  // An AI fix writes the manual edits into the code and clears them; re-read when it finishes.
  useEffect(() => {
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string; job: { state: string } }) =>
      d.project === manifest.id && d.job.state === "done" && manualApi.get(manifest.id, d.entry).then((edits) => takeManual(d.entry, edits))
    hot?.on("canvas:autofix", on)
    return () => hot?.off("canvas:autofix", on)
  }, [manifest.id, takeManual])
  /** The fix row shows when there is a draft, manual edits, or you are about to make some. */
  const hasFix = (id: string) => drafts.has(draftKey(id)) || !!manual[draftKey(id)]?.length || (selected === id && tool !== "off")

  const incoming = useMemo(() => new Set([...(newFromMain(project)?.entries.map((e) => e.id) ?? []).filter((id) => !placements.get(id)), ...newScreens(project)]), [project, placements])
  const libraryFiles = project.config.library ?? []
  const statusFor = (e: Entry): Status =>
    statusOf({
      entry: e,
      incoming: incoming.has(e.id),
      hasDraft: drafts.has(draftKey(e.id)),
      manual: manual[draftKey(e.id)]?.length ?? 0,
      draftVersion: versions[draftKey(e.id)],
      regressed: Object.keys(seen.firstSeen[e.id] ?? {}).filter((k) => !dispositions.get(e.id, `Accessibility: ${k}`, ownerIn(a11y[e.id]?.current?.findings, `Accessibility: ${k}`, e.inPlace?.component ?? e.title))).length,
      library: !!e.where && libraryFiles.some((f) => e.where!.startsWith(f + ":")),
      decision: decisions.get(e.id),
      a11y: a11y[e.id],
      // a card whose only change is a merge that was sent shows where that send stands
      // (a merge not sent yet is a new change: the card is Changed again, whatever was sent before)
      applied: mergeWaiting(e) ? undefined : (applied[draftKey(e.id)] ?? mergeSent(e)),
      disposition: (text) => dispositions.get(e.id, text, ownerIn(a11y[e.id]?.current?.findings, text, e.inPlace?.component ?? e.title)),
      queued: !!outbox[draftKey(e.id)] || mergeWaiting(e),
    })
  /** A merge on this card that is not sent yet. */
  const mergeWaiting = (e: Entry) => entryMerges(project, merges, e).ids.some((id) => !applied[id] || applied[id].state === "error" || !!applied[id].retired)
  /** The send of this card's merges, when all of them were sent. */
  const mergeSent = (e: Entry) => {
    const ids = entryMerges(project, merges, e).ids
    return ids.length && ids.every((id) => applied[id] && applied[id].state !== "error" && !applied[id].retired) ? applied[ids[0]] : undefined
  }
  /** Merges, as Send to repo offers them: one line each, the canvas's own writing for variants, Claude's for duplicates. */
  const mergeCandidates: SendCandidate[] = Object.entries(merges).flatMap(([id, m]): SendCandidate[] => {
    const a = applied[id]
    if (a && (a.state === "running" || (a.state === "done" && !a.retired))) return []
    const discard = async () => setMerge(id, null)
    if (m.kind === "variant") {
      const vm = m as VariantMerge
      return [{ key: id, title: `${vm.component} · ${mergeLabel(vm)}`, group: "merges", what: mergeSentence(vm), on: true, discard, change: { entry: id, id, title: `${vm.component}: merge ${vm.prop} ${mergeLabel(vm)}`, kind: "brief", brief: mergeSentence(vm), ops: [{ op: "merge-variant", file: vm.file, component: vm.component, prop: vm.prop, from: vm.from, into: vm.into, ...(vm.mode === "pick" && vm.classes !== undefined ? { classes: vm.classes } : {}) }] } }]
    }
    const cm = m as ComponentMerge
    return [{ key: id, title: `${cm.keep.name} ← ${cm.drop.name}`, group: "merges", what: mergeSentence(cm), on: true, ai: true, discard, change: { entry: id, id, title: `Merge ${cm.drop.name} into ${cm.keep.name}`, kind: "brief", brief: componentBrief(cm) } }]
  })
  // a merge whose send is merged in main, and rescanned, is done: it leaves the canvas
  useEffect(() => {
    for (const id of Object.keys(merges)) if (applied[id]?.merged && applied[id]?.scanned) setMerge(id, null)
  }, [applied, merges, setMerge])
  /** What a card shows of the merges: its frames render with them, chips say what went into what. */
  const frameMerges = (e: Entry) => {
    const em = entryMerges(project, merges, e)
    const labels = [
      ...em.variant.map((m) => ({ text: mergeLabel(m), hint: `${mergeSentence(m)}. Made on the canvas; it goes with your next Send to repo.` })),
      ...(em.component ? [{ text: em.role === "keep" ? `${em.component.keep.name} ← ${em.component.drop.name}` : `${em.component.drop.name} → ${em.component.keep.name}`, hint: `${mergeSentence(em.component)}.` }] : []),
    ]
    return { key: onlyMain ? "" : mKey, view: em.view, labels, into: em.role === "drop" ? em.component!.keep.name : undefined }
  }
  /**
   * What one component has waiting for Send to repo: a fix, its visual edits, a decision. Everything is ticked to
   * start with, except a fix that still fails its checks. Null when it has nothing, or it is sent already.
   */
  const sendFor = (e: Entry): SendCandidate | null => {
    const k = draftKey(e.id)
    const a = applied[k]
    if (isGroup(e.id) || outbox[k] || a?.state === "running" || (a?.state === "done" && !a.retired)) return null
    const d = decisions.get(e.id)
    const edits = manual[k] ?? []
    const hasDraft = drafts.has(k)
    const plan = applyPlan({ entry: e, decision: d, hasCode: hasDraft, manual: edits, status: statusFor(e) })
    const base = { entry: k, id: e.id, title: e.title, where: e.where, note: d?.note || undefined }
    const n = edits.length
    const editLine = n ? `${n} visual edit${n === 1 ? "" : "s"}: ${edits.slice(0, 2).map((m) => `${m.label} (${describeEdit(m)})`).join("; ")}${n > 2 ? "…" : ""}` : ""
    // putting it back as the repo has it: the fix, the edits and the decision go
    const discard = async () => {
      if (hasDraft) await draftApi(manifest.id, k).remove()
      if (n) setManual(k, [])
      if (d?.status && ["merge", "variant", "deprecate"].includes(d.status)) decisions.set(e.id, null)
      await refreshDrafts()
    }
    const scope = scopeOf(project, e)?.short
    if ("blocked" in plan) return n ? { key: k, title: e.title, group: "edits", what: editLine, scope, change: { ...base, kind: "edits", edits: true }, on: true, discard } : null
    const change = { ...base, kind: plan.kind, brief: plan.brief, removes: plan.removes, ...(n ? { edits: true } : {}) }
    if (plan.kind === "brief") return { key: k, title: e.title, group: "decisions", what: [plan.label, d?.note, n ? `with ${editLine}` : ""].filter(Boolean).join(" · "), scope, change, on: true, discard }
    const file = e.where?.split(":")[0] ?? e.pageFile
    const failing = a11y[e.id]?.draft?.issues ?? 0
    const what = [plan.kind === "new" ? "New library component" : `Fix${file ? ` in ${file}` : ""}`, n ? `with ${editLine}` : ""].filter(Boolean).join(" · ")
    return { key: k, title: e.title, group: "fixes", what, scope, change, on: !failing, failing, discard }
  }
  useEffect(() => writeLocal(`${key}:theme`, themeId), [key, themeId])
  useEffect(() => writeLocal(`${key}:viewport`, viewport), [key, viewport])
  // the page shown is in the address; an address that names another page (Back, a link) shows that one
  useEffect(() => setPage(page.id), [page.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (routePage) setPageId(routePage)
    else setPage(page.id) // an address that names no page (Components pressed again): put this one back
  }, [routePage]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Fit frames (all on the page, or the given ids) into the area between the sidebar and the detail panel. */
  const fit = useCallback(
    (ids?: string[]) => {
      const world = worldRef.current
      if (!world) return
      const els = [...world.querySelectorAll<HTMLElement>("[data-fit]")].filter((el) => !ids || ids.includes(el.dataset.fit!))
      if (!els.length) return
      // Measure against the world element as it is on screen, not the view state: with fits in quick succession
      // the state can be ahead of what has rendered, and mixing the two puts the frame far off screen.
      const wr = world.getBoundingClientRect()
      const scale = wr.width / (world.offsetWidth || 1) || 1
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const el of els) {
        const r = el.getBoundingClientRect()
        // the label and decision bar sit above the frame (and grow when zoomed out): keep them in view too
        const label = el.querySelector(":scope > div")?.getBoundingClientRect()
        const top = Math.min(r.top, label?.top ?? r.top)
        x0 = Math.min(x0, (r.left - wr.left) / scale)
        y0 = Math.min(y0, (top - wr.top) / scale - 16)
        x1 = Math.max(x1, (r.right - wr.left) / scale)
        y1 = Math.max(y1, (r.bottom - wr.top) / scale)
      }
      setViewState(() => {
        // on a phone the details are a sheet over the bottom half (see DetailPanel): fit above it, the full width
        const phone = window.innerWidth < 640
        const left = sidebarOpen && !phone ? SIDEBAR_WIDTH + CHROME_GAP : 0
        const vw = window.innerWidth - left - (ids && !phone ? PANEL_WIDTH : 0)
        const vh = phone && ids ? window.innerHeight * PHONE_SHEET_TOP : window.innerHeight
        const pad = phone ? 16 : 60
        const z = clampZ(Math.min((vw - pad * 2) / (x1 - x0), (vh - pad - canvasTop() - (phone ? 40 : 90)) / (y1 - y0), ids ? 1 : 0.9))
        // keep clear of the toolbar, plus room for the decision bar above a selected frame (and the trail when isolated)
        const top = canvasTop() + 20
        return { z, x: left + (vw - (x1 - x0) * z) / 2 - x0 * z, y: top + Math.max(0, (vh - top - (y1 - y0) * z) / 2) - y0 * z }
      })
    },
    [selected, sidebarOpen],
  )

  /**
   * Keep a component you just opened in view while the page settles: frames above it grow as their previews load.
   * Stops after a few seconds, or as soon as you pan or zoom yourself.
   */
  const following = useRef<{ id: string; until: number } | null>(null)
  const follow = (id: string) => (following.current = { id, until: Date.now() + 10_000 })
  useEffect(() => {
    const world = worldRef.current
    if (!world) return
    let t: ReturnType<typeof setTimeout> | undefined
    const ro = new ResizeObserver(() => {
      const f = following.current
      if (!f || Date.now() > f.until) return
      clearTimeout(t)
      t = setTimeout(() => fit([f.id]), 150)
    })
    ro.observe(world)
    const stop = () => (following.current = null)
    const canvas = world.parentElement
    canvas?.addEventListener("wheel", stop, { passive: true })
    canvas?.addEventListener("pointerdown", stop)
    return () => {
      ro.disconnect()
      clearTimeout(t)
      canvas?.removeEventListener("wheel", stop)
      canvas?.removeEventListener("pointerdown", stop)
    }
  }, [fit])

  // New page or viewport: show the top of the page at a readable zoom
  useEffect(() => {
    const want = pendingFocus.current
    setSelected(want)
    const t = setTimeout(() => {
      pendingFocus.current = null
      if (want) {
        fit([want])
        return void follow(want)
      }
      fit()
      // the same start on every project: readable (half size or more on a wide window), its top clear of the toolbar;
      // a wide page then runs off to the right, to pan to, rather than shrinking to a size nobody can read
      setViewState((v) => {
        const z = Math.min(1, Math.max(v.z, window.innerWidth >= 900 ? 0.5 : 0.32))
        return { z, x: z === v.z ? v.x : (sidebarOpen && window.innerWidth >= 640 ? SIDEBAR_WIDTH + CHROME_GAP : 0) + 40, y: canvasTop() + 24 }
      })
    }, want ? 350 : 80)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id, viewport])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return
      const c = [window.innerWidth / 2, window.innerHeight / 2] as const
      if (e.shiftKey && e.code === "Digit1") fit()
      else if (e.key === "Escape") setSelected(null)
      else if ((e.key === "=" || e.key === "+") && !e.metaKey && !e.ctrlKey) setView((v) => zoomAt(v, 1.2, ...c))
      else if (e.key === "-" && !e.metaKey && !e.ctrlKey) setView((v) => zoomAt(v, 1 / 1.2, ...c))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [fit, setView])

  const all = pages.flatMap((p) => p.sections.flatMap((s) => s.entries))
  // components moved by hand, and which end up on top of another
  const moves = useOffsets(`${manifest.id}:components`)
  const overlapping = useOverlaps(worldRef, `${JSON.stringify(moves.offsets)}|${page.id}|${viewport}|${show}|${onlyMain}|${isolated}`)
  const entryTitle = (id: string) => all.find((e) => e.id === id)?.title ?? id
  // Waiting on you: anything incoming, needing a fix, or with a fix to look at, on any page.
  const reviewPage = pages.find((p) => p.kind === "review")
  const reviewCount = (reviewPage?.sections.flatMap((s) => s.entries) ?? []).filter((e) => WAITING.includes(statusFor(e))).length
  const selectedEntry: Entry | undefined = all.find((e) => e.id === selected)
  // Live results are saved per scanned commit, so every page knows its statuses without rendering every frame first.
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const onA11y = useCallback(
    (id: string, r: FrameA11y) => {
      // until the server answers with every width it has, keep what other widths found: a frame measures only its own
      // (the panel's preview passing at one width must not show the component as "nothing open" for a moment)
      setA11y((m) => ({ ...m, [id]: { ...m[id], ...r, ...(r.current ? { current: withOtherWidths(m[id]?.current, r.current) } : {}) } }))
      if (!r.current) return
      clearTimeout(saveTimers.current[id])
      // what the frame shows (a component in place: the screens it is driven to). When that changes, a new failure
      // comes from the canvas showing another state, not from a merge.
      // a what-if palette (vars only, not the repo's own theme) is not the app: its results are not saved
      if (theme.id !== manifest.themes[0].id && !theme.attrs) return
      const shown = withChecks(all.find((e) => e.id === id)?.inPlace?.screens.map((x) => x.drive.join(">")).join("|") ?? "")
      const result = { ...r.current, shown, theme: theme.name }
      saveTimers.current[id] = setTimeout(
        () =>
          void fetch(`/__canvas/results?project=${encodeURIComponent(manifest.id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entry: id, result }) })
            .then((r) => r.json())
            .then((d: { firstSeen?: Record<string, string>; result?: FrameA11y["current"] }) => {
              if (d.firstSeen) setSeen((h) => ({ ...h, firstSeen: { ...h.firstSeen, [id]: d.firstSeen! } }))
              // what counts is every width measured, not only the ones on screen now: a desktop pass keeps a phone failure
              if (d.result) setA11y((m) => ({ ...m, [id]: { ...m[id], current: d.result } }))
            }, () => {}),
        1500,
      )
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [manifest.id, pages, theme],
  )
  // When each failing check first appeared (a commit), and the commits each merge brought: regressions.
  useEffect(() => {
    const load = () =>
      fetch(`/__canvas/results?project=${encodeURIComponent(manifest.id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((saved: { results: Record<string, FrameA11y["current"]>; firstSeen: Record<string, Record<string, string>>; logs: Record<string, string[]> } | null) => {
          if (!saved) return
          // what the frames on screen report wins; saved results fill in the rest (background checks among them)
          // a component the background checks found on none of its screens is shown as such, not as passing
          setA11y((m) => ({ ...Object.fromEntries(Object.entries(saved.results).map(([id, current]) => [id, (current as { unseen?: boolean } | undefined)?.unseen ? { unseen: true } : { current }])), ...m }))
          setSeen({ firstSeen: saved.firstSeen ?? {}, logs: saved.logs ?? {} })
        }, () => {})
    void load()
    let t: ReturnType<typeof setTimeout> | undefined
    const fresh = () => (clearTimeout(t), (t = setTimeout(load, 1500)))
    window.addEventListener("canvas:results", fresh)
    return () => window.removeEventListener("canvas:results", fresh)
  }, [manifest.id, project.scan.commit])
  const widths = viewport === "all" ? VIEWPORTS : VIEWPORTS.filter((v) => v.id === viewport)

  // Fix routing: which entry shows which repo component, and how far a change to it reaches.
  const byComponent = useMemo(() => entriesByComponent(project, pages), [project, pages])
  const openEntry = (id: string) => {
    const target = pageOf(id)
    if (!target) return
    if (isolated) {
      setIsolate((t) => (t.includes(id) ? t.slice(0, t.indexOf(id) + 1) : [...t, id]))
      setSelected(id)
      setTimeout(() => fit([id]), 120)
      setTimeout(() => fit([id]), 1600)
      return
    }
    if (target.id === page.id) {
      setSelected(id)
      setTimeout(() => fit([id]), 60)
      follow(id)
    } else {
      pendingFocus.current = id
      setPageId(target.id)
    }
  }
  // the Theme entry's Checks: zoom the Theme card to the part and tokens being looked at, and mark them; a link there
  // to a component flies to it (theme-focus.ts)
  const openRef = useRef(openEntry)
  openRef.current = openEntry
  useEffect(() => {
    const onOpen = (e: Event) => openRef.current((e as CustomEvent<{ id: string }>).detail.id)
    const onFocus = (e: Event) => {
      const f = (e as CustomEvent<ThemeFocus>).detail
      const world = worldRef.current
      const frame = world?.querySelector<HTMLIFrameElement>('[data-fit="themes"] iframe')
      const doc = frame?.contentDocument
      if (!world || !frame || !doc) return
      const els = markTheme(doc, f)
      if (!f || !els.length) return
      // the frame is drawn at the canvas's scale: a token's place in the world is the frame's, plus its own in the frame
      const wr = world.getBoundingClientRect()
      const scale = wr.width / (world.offsetWidth || 1) || 1
      const fr = frame.getBoundingClientRect()
      const fx = (fr.left - wr.left) / scale
      const fy = (fr.top - wr.top) / scale
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const el of els) {
        const r = el.getBoundingClientRect()
        x0 = Math.min(x0, fx + r.left - 24)
        y0 = Math.min(y0, fy + r.top - 24)
        x1 = Math.max(x1, fx + r.right + 24)
        y1 = Math.max(y1, fy + r.bottom + 24)
      }
      following.current = null
      setViewState(() => {
        const phone = window.innerWidth < 640
        const left = sidebarOpen && !phone ? SIDEBAR_WIDTH + CHROME_GAP : 0
        const vw = window.innerWidth - left - (phone ? 0 : PANEL_WIDTH)
        const vh = phone ? window.innerHeight * PHONE_SHEET_TOP : window.innerHeight
        const top = canvasTop() + 20
        const z = clampZ(Math.min((vw - 80) / (x1 - x0), (vh - top - 40) / (y1 - y0), 1.4))
        return { z, x: left + (vw - (x1 - x0) * z) / 2 - x0 * z, y: top + Math.max(0, (vh - top - (y1 - y0) * z) / 2) - y0 * z }
      })
    }
    // a component the canvas did not show: put it on the Components page (rendered with no props, like any found
    // component), then go to it once it is there
    const onPlace = (e: Event) => {
      const c = (e as CustomEvent<ToPlace>).detail
      const id = autoId(c.file, c.name)
      if (!pageOfRef.current(id)) {
        const used = ((project.scan as unknown as { usage?: Array<{ name: string }> }).usage ?? []).some((u) => u.name === c.name)
        void placementsRef.current.place({ id, title: c.name, where: `${c.file}:${c.line}`, page: "components", section: used ? "Added from the theme" : "Not used in the app" })
      }
      toOpen.current = id
      setPlacedTick((n) => n + 1)
    }
    window.addEventListener(OPEN_ENTRY, onOpen)
    window.addEventListener(THEME_FOCUS, onFocus)
    window.addEventListener(PLACE_ENTRY, onPlace)
    return () => {
      window.removeEventListener(OPEN_ENTRY, onOpen)
      window.removeEventListener(THEME_FOCUS, onFocus)
      window.removeEventListener(PLACE_ENTRY, onPlace)
    }
  }, [sidebarOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const pageOfRef = useRef(pageOf)
  pageOfRef.current = pageOf
  const placementsRef = useRef(placements)
  placementsRef.current = placements
  const toOpen = useRef<string | null>(null)
  const [placedTick, setPlacedTick] = useState(0)
  useEffect(() => {
    const id = toOpen.current
    if (id && pageOf(id)) {
      toOpen.current = null
      openEntry(id)
    }
  }, [pages, placedTick]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Leave isolation and show the component among its neighbours. */
  const showAll = () => {
    const id = isolated
    setIsolate([])
    if (!id) return
    const target = pageOf(id)
    if (target && target.id !== page.id) {
      pendingFocus.current = id
      setPageId(target.id)
    } else setTimeout(() => fit([id]), 120)
  }
  // Which version each frame shows (a fix replaces the original; screens of the app show the fixes swapped in; merges
  // change what renders) is only known once fixes, edits and merges are read: frames wait for them, instead of loading
  // the repo's version and then loading again with the fix.
  const framesReady = draftsLoaded && manualLoaded && mergesLoaded
  // Sample data: said once, under the page's title, for the components on it rendered alone (not on every card)
  const pageDrawn = page.sections.flatMap((s) => s.entries).filter((e) => e.confidence !== "not-rendered")
  const pageSampled = pageDrawn.filter(sampleData).length
  // Fixes on the canvas (draft code): screens of the real app show them swapped in.
  const approvedFixes = onlyMain ? [] : all.filter((e) => drafts.has(draftKey(e.id))).map((e) => draftKey(e.id))
  const fixesKey = approvedFixes.join(",")
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fixes = useMemo(() => approvedFixes, [fixesKey])
  const isoEntry = isolated ? all.find((e) => e.id === isolated) : undefined
  // what you opened while a filter is on stays in view when its stage changes (fixed, it is no longer "Needs a fix"),
  // so you see your result; choosing a filter again starts over
  const worked = useRef<{ show: Show; ids: Set<string> }>({ show, ids: new Set() })
  if (worked.current.show !== show) worked.current = { show, ids: new Set() }
  for (const id of selection) worked.current.ids.add(id)
  const visible = (e: Entry) => (!onlyMain || !PENDING.includes(statusFor(e))) && (showsStatus(show, statusFor(e)) || worked.current.ids.has(e.id))
  const shownSections: Section[] = isoEntry ? [{ title: "", entries: [isoEntry] }] : page.sections.map((s) => ({ ...s, entries: s.entries.filter(visible) })).filter((s) => s.entries.length)
  const pageStatuses = page.sections.flatMap((s) => s.entries).map(statusFor)
  // A long page is laid out wider, so it is not a thin column that "Fit page" shrinks until nothing can be read:
  // about as many frames across as rows down.
  const shownCount = shownSections.reduce((n, s) => n + s.entries.length, 0)
  const worldWidth = Math.max(viewport === "all" ? 5200 : viewport === "desktop" ? 4200 : 3000, Math.min(12000, Math.round(Math.sqrt(shownCount) * 1300)))
  const selfName = selectedEntry ? componentOf(project, selectedEntry) : null
  const routing = {
    self: selfName,
    entries: byComponent,
    uses: (name: string) => project.scan.usage.filter((u) => u.name === name).length,
    reach: selfName ? reachOf(project, selfName) : null,
    openEntry,
    openScreen,
  }

  return (
    <CanvasShell project={project} canvas="components" setCanvas={setCanvas} sidebarOpen={sidebarOpen}>
      <Canvas view={view} worldRef={worldRef} onBackgroundClick={() => setSelected(null)}>
        <div className="flex w-max flex-col gap-28 p-10">
          {!isoEntry && (
            <header data-fit="__header" className="max-w-6xl">
              <div className="text-muted-foreground text-3xl font-medium">{manifest.name}</div>
              <h1 className="mt-2 text-8xl font-semibold tracking-tight">{page.title}</h1>
              <p className="text-muted-foreground mt-5 text-4xl">{page.blurb}</p>
              {pageSampled > 0 && (
                <p role="note" className="text-muted-foreground mt-6 border-l-8 border-warning pl-6 text-3xl leading-snug">
                  Sample data is used to render {pageSampled === pageDrawn.length ? "the components on this page" : `${pageSampled} of the ${pageDrawn.length} components on this page`}.
                </p>
              )}
            </header>
          )}
          {!isoEntry && !shownSections.length && (
            <p className="text-muted-foreground max-w-5xl text-4xl">
              Nothing on this page is “{SHOWS.find((s) => s.id === show)?.label}”{onlyMain ? " (showing only what is in main)" : ""}.{" "}
              <Button variant="link" size="inline" onClick={() => setShow("all")}>Show all</Button>
            </p>
          )}
          {/* sections flow like words: short ones (a file with two components) sit side by side, a long one takes a row */}
          <div className="flex flex-wrap items-start gap-x-40 gap-y-28" style={{ maxWidth: worldWidth }}>
          {shownSections.map((s) => (
            <section key={s.title || isolated} className="min-w-0">
              {!isoEntry && (
                <div className="mb-60">
                  <h2 className="text-6xl font-semibold tracking-tight">{s.title}</h2>
                  {s.blurb && <p className="text-muted-foreground mt-3 max-w-5xl text-3xl">{s.blurb}</p>}
                </div>
              )}
              <div className="flex flex-wrap items-start gap-x-16 gap-y-56" style={{ maxWidth: worldWidth }}>
                {s.entries.map((e) => (
                  <ProjectFrame
                    key={`${e.id}-${viewport}`}
                    project={project}
                    entry={e}
                    owners={byComponent}
                    widths={widths}
                    theme={theme}
                    view={view}
                    selected={selection.includes(e.id)}
                    showA11y={showA11y}
                    saved={a11y[e.id]?.current}
                    decision={decisions.get(e.id)?.status}
                    decisionNote={decisions.get(e.id)?.note}
                    hasDraft={hasFix(e.id)}
                    hasCode={drafts.has(draftKey(e.id))}
                    showOriginal={selected === e.id && showOriginal}
                    fixing={fixing[e.id] ?? null}
                    status={statusFor(e)}
                    manual={manual[draftKey(e.id)] ?? NO_EDITS}
                    tool={selected === e.id ? tool : "off"}
                    onPicked={setPicked}
                    onEdit={(c) => setManual(draftKey(e.id), applyEdit(latestManual.current[draftKey(e.id)] ?? manual[draftKey(e.id)] ?? NO_EDITS, c))}
                    pick={selected === e.id ? pick : undefined}
                    fixes={fixes}
                    plan={isGroup(e.id) ? consolidation.plan : undefined}
                    onSelect={() => select(e.id, false)}
                    offset={moves.offsets[e.id]}
                    onDrag={(ev) => startDrag(ev, view.get().z, moves.offsets[e.id], (o) => moves.set(e.id, o), moves.commit)}
                    overlap={overlapping.get(e.id)?.map(entryTitle)}
                    actions={selection[selection.length - 1] === e.id && !isGroup(e.id) ? <CanvasActions {...{ project, entry: e, selection, decisions, hasFix: hasFix(e.id), showOriginal, setShowOriginal, setSelected, setPanelTab, setTab: setFixTab, placements, pages, inReview: page.kind === "review" || incoming.has(e.id), version: versions[draftKey(e.id)], failing: drafts.has(draftKey(e.id)) ? (a11y[e.id]?.draft?.issues ?? 0) : 0 }} /> : undefined}
                    onFocus={() => fit([e.id])}
                    onA11y={onA11y}
                    onResponsive={onResponsive}
                    reviewClosed={applied[draftKey(e.id)]?.merged && applied[draftKey(e.id)]?.retired ? applied[draftKey(e.id)].sha : undefined}
                    merges={frameMerges(e)}
                    ready={framesReady}
                  />
                ))}
              </div>
            </section>
          ))}
          </div>
        </div>
      </Canvas>

      <MovedBar moved={Object.keys(moves.offsets).length} overlapping={overlapping.size} onReset={moves.reset} />
      <ProjectToolbar
        project={project}
        pages={pages}
        fresh={Object.fromEntries(pages.map((pg) => [pg.id, pg.sections.reduce((n, s) => n + s.entries.filter((e) => statusFor(e) === "incoming").length, 0)]))}
        page={page}
        setPage={(id) => (setIsolate([]), setPageId(id))}
        reviewCount={reviewCount}
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        themes={manifest.themes}
        theme={theme}
        setTheme={setThemeId}
        viewport={viewport}
        setViewport={setViewport}
        showA11y={showA11y}
        setShowA11y={setShowA11y}
        onlyMain={onlyMain}
        setOnlyMain={setOnlyMain}
        show={show}
        setShow={(s) => (setShow(s), setTimeout(() => fit(), 120))}
        showCounts={showCounts(pageStatuses)}
        view={view}
        fit={() => fit()}
        decisions={decisions}
        entries={all}
        drafts={drafts}
        setCanvas={setCanvas}
        openEntry={(id) => (setIsolate([]), openEntry(id))}
        openEntryByKey={(k) => {
          const e = all.find((x) => draftKey(x.id) === k)
          if (e) (setIsolate([]), openEntry(e.id))
        }}
        applied={Object.values(applied)}
        sendable={[...all.map(sendFor).filter((c): c is SendCandidate => !!c), ...mergeCandidates]}
      />

      {selectedEntry && !isGroup(selectedEntry.id) && selectedEntry.id !== "themes" && selectedEntry.confidence !== "not-rendered" && (
        <Dock
          entry={selectedEntry.id}
          edit={tool === "edit"}
          onExit={() => setPanelTab("checks")}
          history={{ project, entry: selectedEntry, manual: manual[draftKey(selectedEntry.id)] ?? NO_EDITS, setManual: (edits) => setManual(draftKey(selectedEntry.id), edits), onDraftsChanged: refreshDrafts }}
        />
      )}

      {/* what the badges mean; it moves left of a component's panel while one is open */}
      {!(selectedEntry && window.innerWidth < 900) && <BadgeLegend />}

      {/* on a phone the details sheet takes the bottom of the screen: the news from main waits until it closes */}
      {!isoEntry && !(selectedEntry && window.innerWidth < 640) && <UpdateBanner project={manifest.id} changes={project.changes} screens={newScreens(project).length} onReview={project.changes.added.length ? () => setPageId((reviewPage ?? pages.find((p) => p.sections.some((sec) => sec.entries.some((e) => incoming.has(e.id)))) ?? page).id) : undefined} />}

      {isoEntry && (
        <div className="left-chrome right-panel top-canvas pointer-events-none absolute flex justify-center transition-[left] duration-200">
          <nav aria-label="Where you are" className="bg-background pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1.5 text-sm shadow-md">
            {focusAsk && (
              <>
                <Button variant="ghost" size="sm" onClick={() => setCanvas("audit")} title="Back to the Audit, where this kind of problem is listed across components">
                  <ArrowLeft className="size-4" /> Audit
                </Button>
                <ChevronRight className="text-muted-foreground size-4" />
              </>
            )}
            {focusFrom && (
              <>
                <Button variant="ghost" size="sm" onClick={() => openScreen(focusFrom.key)} title="Back to this screen on Journeys">
                  <ArrowLeft className="size-4" /> {focusFrom.title}
                </Button>
                <ChevronRight className="text-muted-foreground size-4" />
              </>
            )}
            {isolate.map((id, i) => {
              const e = all.find((x) => x.id === id)
              const last = i === isolate.length - 1
              return (
                <span key={id} className="flex items-center gap-1">
                  {i > 0 && <ChevronRight className="text-muted-foreground size-4" />}
                  <Button variant="ghost" size="sm" disabled={last} onClick={() => openEntry(id)} aria-current={last ? "page" : undefined}>
                    {e?.title ?? id}
                  </Button>
                </span>
              )
            })}
            <span className="bg-border mx-1 h-5 w-px" />
            {focusFrom && drafts.has(draftKey(isolate[0])) && (
              <Button variant="success" size="sm" onClick={() => openScreen(focusFrom.key)} title="The screen renders with the fix">
                See it on the screen <ArrowUpRight className="size-4" />
              </Button>
            )}
            {/* asking the agent about one kind across several components (from the Audit): one at a time, the next when you are ready */}
            {focusAsk && focusAsk.next.length > 0 && askNext && (
              <Button variant="outline" size="sm" onClick={() => askNext(focusAsk.next[0], { kind: focusAsk.kind, next: focusAsk.next.slice(1) })} title="Open the next component with this kind of problem, with the same request ready for the agent">
                Next: {all.find((x) => x.id === focusAsk.next[0])?.title ?? focusAsk.next[0]} <span className="text-muted-foreground tabular-nums">({focusAsk.next.length} left)</span> <ChevronRight className="size-4" />
              </Button>
            )}
            <Button variant="quiet" size="sm" onClick={showAll} title="Leave this focused view">
              <LayoutGrid className="size-4" /> Show all components
            </Button>
          </nav>
        </div>
      )}

      <AnimatePresence>
        {selectedEntry && !isGroup(selectedEntry.id) && (
          <DetailPanel
            key="panel"
            project={project}
            consolidation={consolidation}
            entry={selectedEntry}
            a11y={a11y[selectedEntry.id]}
            hasDraft={hasFix(selectedEntry.id)}
            hasCode={drafts.has(draftKey(selectedEntry.id))}
            status={statusFor(selectedEntry)}
            manual={manual[draftKey(selectedEntry.id)] ?? NO_EDITS}
            setManual={(edits) => setManual(draftKey(selectedEntry.id), edits)}
            picked={picked}
            pick={(selector, add) => setPick((p) => ({ selector, add, n: (p?.n ?? 0) + 1 }))}
            tab={fixTab}
            setTab={setFixTab}
            ask={focusAsk && selectedEntry.id === focusEntry ? focusAsk.kind : undefined}
            setFixing={(kind) => setFixing(selectedEntry.id, kind, true)}
            showOriginal={showOriginal}
            setShowOriginal={setShowOriginal}
            applied={applied[draftKey(selectedEntry.id)]}
            onAppliedChanged={refreshApplied}
            onDraftsChanged={refreshDrafts}
            decision={decisions.get(selectedEntry.id)}
            // approving a fix records the version approved, as the Approve above the frame does
            setDecision={(status: Decision | null, note?: string) => decisions.set(selectedEntry.id, status, note, undefined, status === "apply-fix" ? versions[draftKey(selectedEntry.id)] : undefined)}
            onClose={() => setSelected(null)}
            panelTab={panelTab}
            setPanelTab={setPanelTab}
            merges={merges}
            setMerge={setMerge}
            responsive={responsive[selectedEntry.id] ?? null}
            allWidths={viewport === "all"}
            showAllWidths={() => setViewport("all")}
            routing={routing}
            dispositions={dispositions}
            newSince={seen.firstSeen[selectedEntry.id] ?? {}}
            logs={seen.logs}
          />
        )}
      </AnimatePresence>
      {mergePair && pairs.find((x) => x.id === mergePair) && (
        <DuplicateMerge project={project} pair={pairs.find((x) => x.id === mergePair)!} merges={merges} setMerge={setMerge} onClose={() => (setMergePair(null), setUrlParams({ merge: null }))} />
      )}
    </CanvasShell>
  )
}

/** While the Edit tab is open: what the pointer does in the component, and the way back. */
/** At the bottom centre of the canvas while a component or screen is selected: Wonky Watch, and in Edit its hint and toolbar. */
function Dock({ entry, edit, onExit, history }: { entry: string; edit: boolean; onExit: () => void; history: WonkyHistory }) {
  // the canvas's notices (checks running, saving) stack above it, never on top of it (save-status.tsx)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement
    const ro = new ResizeObserver(() => root.style.setProperty("--canvas-dock-h", `${el.offsetHeight + 8}px`))
    ro.observe(el)
    return () => {
      ro.disconnect()
      root.style.removeProperty("--canvas-dock-h")
    }
  }, [])
  return (
    <div ref={ref} data-canvas-dock className="left-chrome right-panel pointer-events-none absolute bottom-16 flex flex-col items-center gap-2 px-3 max-sm:hidden">
      {edit && <ToolHint onExit={onExit} />}
      <div className="flex max-w-full flex-wrap items-end justify-center gap-2">
        {/* the Edit tab's toolbar (add, duplicate, delete, undo) is drawn here, Figma style (editor-panel.tsx) */}
        {edit && <div id="edit-toolbar" className="pointer-events-auto empty:hidden" />}
        <WonkyWidget entry={entry} edit={edit} history={history} />
      </div>
    </div>
  )
}

function ToolHint({ onExit }: { onExit: () => void }) {
  return (
    <>
      <div role="status" className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-primary/25 bg-primary/5 py-1 pr-1 pl-3 text-xs text-primary shadow-md">
        <span className="font-semibold">Edit</span>
        <span className="min-w-0 truncate">Click to select, again to go in, Esc: up, ⌘-click: deepest · Shift-click to select several · drag it to move, corners to resize · drag elsewhere to measure an area · double-click text · Alt: distances</span>
        <Button variant="outline" size="xs" onClick={onExit} className="rounded-full">
          Done
        </Button>
      </div>
    </>
  )
}
