/**
 * The Journeys canvas: User flows and the Map, as one. The base view is the map: every flow merged into one graph, a
 * screen several flows pass through shown once, arrows what the user does to move between screens, with the state
 * change in the repo behind each. Pick a flow (the toolbar, or a screen's panel) and its path lights up, its steps
 * are numbered and the rest fades: that is the flow lens. "Lay out in a row" straightens the picked flow into a row,
 * one screen per step, to read it in order and compare steps. The toolbar says how much of the app's navigation the
 * flows cover, and lists the gaps. One toolbar, one panel and one Checks switch for both layouts.
 */
import { InTray } from "@/canvas/tray"
import { setUrlParams, urlParam } from "../../shell/url-state"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { ArrowUpRight, Check, Circle, ClipboardCopy, Eye, FileCode2, Flag, GalleryHorizontal, LocateFixed, Monitor, Route, Smartphone, Tablet, Wand2, Workflow, X } from "lucide-react"
import { Canvas, labelScaleCss, useViewStore, useViewValue, zoomAt, type View } from "@/canvas/canvas"
import { MovedBar, startDrag, useOffsets, useOverlaps } from "@/canvas/move"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { VIEWPORTS, type Entry, type Page, type Viewport } from "../../model/types"
import { builtFrom, entriesByComponent, screenKey, viaState, type Flow, type FlowScreen, type ScreenKind } from "../flows/flows"
import { SCREEN_KIND_LABEL, gapStub, screenGraph, type Gap, type MapEdge, type MapNode, type ScreenGraph } from "../map/map"
import { fitBoxes, layout, type Box, type Layout } from "../map/map-layout"
import { flowLens, rowLayout, stepLabel } from "./lens"
import { PlayerFrame, usePlayer } from "./player"
import { FlowPanel } from "./flow-panel"
import { flowColour, flowEnds, flowRoute, forks as findForks, signals as screenSignals } from "./journey-graphics"
import { JourneyKey, JourneyLines, JourneyMarkers, type Emphasis } from "./journey-lines"
import { Tether, useAnchor, type Anchor } from "./anchored"
import { Ghosts, useJourneyFixes } from "./journey-fix-ui"
import { experienceLogic, friction } from "../flows/experience"
import type { StateSignals } from "../flows/state-signals"
import { useWorkspace } from "../../model/workspace"
import { FrictionSection } from "./flow-panel"
import { Recorder } from "./recorder"
import { flowMermaid, mapMermaid } from "./mermaid"
import { ChecksSwitch, panelShows, useChecksShown, type ChecksShown } from "../flows/checks-switch"
import { ZoomWidget } from "../../shell/zoom-widget"
import { type CanvasId } from "../../shell/canvas-switch"
import { ScreenChecks, ScreenFrame, useApprovedFixes, useScreenStates, type Pinned, type ScreenState } from "../../frames/screen-frame"
import { canvasTop, useToolbarHeight } from "../../shell/project-toolbar"
import { useAudit } from "../audit/audit-data"
import { nodePriorities } from "../audit/audit"
import { PriorityChip } from "../audit/audit-canvas"
import { frameOutline } from "../../frames/project-frame"
import { LogicChip, LogicMenu, LogicSection, useFlowLogic, type FindingActions, type FlowLogic } from "../flows/logic-panel"
import type { LogicFinding } from "../flows/flow-logic"
import type { ScreenControls } from "../../model/types"
import { storageKey } from "@/lib/storage"
import { CanvasShell, CanvasNav, ToolbarRow, ToolbarGroup, ToolbarDivider, ToolbarToggle, ViewportSwitch, useSidebarOpen } from "../../shell/chrome"
import { CHROME_GAP, SIDEBAR_WIDTH } from "../../shell/layout"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ANY, toSelect, fromSelect } from "@/lib/select"
import { Badge } from "@/components/ui/badge"

const PANEL = 400
/** Room between columns for the arrow and its label. */
const GAP_X = 400
const HEADER = { x: 0, y: -460, w: 2400, h: 340 }
/** Room on the left for the Start markers, which grow as you zoom out: fitting the whole map keeps them in view. */
const STARTS = { x: -760, y: 0, w: 1, h: 1 }
/** Below this zoom, screens are title cards: live frames would be too small to read and too many to run. */
const LIVE_ZOOM = 0.15

type Props = {
  project: Project
  pages: Page[]
  /** A flow screen ("<flow>/<screen>") or a node id to select and centre when the canvas opens. */
  focusScreen?: string
  /** Open with the flow its screen is in laid out in a row (an old User flows link). */
  openInRow?: boolean
  openEntry: (id: string, tab?: "checks" | "actions", from?: { key: string; title: string }) => void
  setCanvas: (c: CanvasId) => void
}

export function JourneysCanvas({ project, pages, focusScreen, openInRow, openEntry: openOnComponents, setCanvas }: Props) {
  const { manifest } = project
  const key = storageKey("project", manifest.id)
  const worldRef = useRef<HTMLDivElement>(null)
  // where the canvas is looking is not state of this page: panning and zooming must not render it again (canvas.tsx)
  const view = useViewStore({ x: 320, y: 140, z: 0.12 })
  const setView = view.set
  const setViewState = (v: View | ((v: View) => View)) => view.set(typeof v === "function" ? v : () => v)
  /** Zoomed in far enough for live screens (below it they are title cards): the one thing of the view this page shows. */
  const live = useViewValue(view, (v) => v.z >= LIVE_ZOOM)
  const [themeId, setThemeId] = useState(() => localStorage.getItem(`${key}:theme`)?.replace(/"/g, "") ?? manifest.themes[0].id)
  const theme = manifest.themes.find((t) => t.id === themeId) ?? manifest.themes[0]
  const [vpId, setVpId] = useState<Viewport["id"]>("phone")
  const vp = VIEWPORTS.find((v) => v.id === vpId)!
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
  const [checks, setChecks] = useChecksShown("journeys")
  const showA11y = checks.components
  const [kindFilter, setKindFilter] = useState<ScreenKind | "">("")
  // priorities on screens: each screen's highest open issue (from the audit)
  const [showPriority, setShowPriority] = useState(false)
  const audit = useAudit(project)
  const graph = useMemo(() => screenGraph(project), [project])
  // the flow lens: the picked flow (?f=), and whether it is laid out in a row (?row=1). An old User flows link to a
  // screen picks its flow and lays it out in a row, as User flows showed it.
  const focusFlow = focusScreen?.includes("/") ? focusScreen.split("/")[0] : undefined
  const [flowId, setFlowId] = useState<string | null>(() => urlParam("f") ?? (openInRow ? (focusFlow ?? project.flows[0]?.id ?? null) : null))
  const flow = project.flows.find((f) => f.id === flowId) ?? null
  const [rowOn, setRowOn] = useState(() => urlParam("row") === "1" || !!openInRow)
  const row = rowOn && !!flow
  const lens = useMemo(() => (flow ? flowLens(graph, flow) : null), [graph, flow])
  // screens moved by hand: the layout moves their boxes, so their arrows follow (each layout keeps its own)
  const moves = useOffsets(`${manifest.id}:map`)
  const rowMoves = useOffsets(`${manifest.id}:flows`)
  const mapLaid = useMemo(() => layout(graph, { w: vp.w, h: vp.h, gapX: GAP_X, moved: moves.offsets }), [graph, vp.w, vp.h, moves.offsets])
  const rowLaid = useMemo(() => (row && flow ? rowLayout(graph, flow, { w: vp.w, h: vp.h, gapX: GAP_X, moved: rowMoves.offsets }) : null), [row, flow, graph, vp.w, vp.h, rowMoves.offsets])
  const laid: Layout = rowLaid ?? mapLaid
  const priorities = useMemo(() => nodePriorities(audit.issues, graph), [audit.issues, graph])
  const overlapping = useOverlaps(worldRef, laid)
  /** The map node a frame on the canvas is: in a row, frames are flow screens ("<flow>/<screen>"). */
  const nodeOf = useCallback((k: string) => graph.byScreen[k] ?? k, [graph])
  const titleOf = (id: string) => graph.nodes.find((n) => n.id === nodeOf(id))?.title ?? id
  const [selected, setSelected] = useState<string | null>(() => {
    if (!focusScreen) return null
    if (openInRow && graph.byScreen[focusScreen]) return focusScreen
    return graph.byScreen[focusScreen] ?? (graph.nodes.some((n) => n.id === focusScreen) ? focusScreen : null)
  })
  // the selected screen, the picked flow and its layout are in the address, so a link (or a reload) opens them again
  useEffect(() => setUrlParams({ s: selected, f: flowId, row: row ? "1" : null }), [selected, flowId, row])
  const [pinned, setPinned] = useState<Pinned | null>(null)
  const toolbar = useToolbarHeight()
  const { approved, withFixes, setWithFixes, fixes, loaded: fixesLoaded } = useApprovedFixes(project, pages)
  const { report, shown, dispositions } = useScreenStates(manifest.id)
  const entries = useMemo(() => entriesByComponent(project, pages), [project, pages])
  const uses = useCallback((name: string) => project.scan.usage.filter((u) => u.name === name).length, [project])
  useEffect(() => setPinned(null), [selected, vpId])
  // logic checks: the map's arrows, and what each screen that has run offers the user (a flow screen in a row is
  // the map node it is: one finding per screen, whichever layout checked it)
  const liveControls = useMemo(() => Object.fromEntries(Object.entries(shown).flatMap(([k, st]) => (st.controls ? [[nodeOf(k), st.controls]] : []))) as Record<string, ScreenControls>, [shown, nodeOf])
  // Play: one live copy of the app that walks the picked flow, the view following it
  const stepKey = useCallback((i: number) => (flow ? (row ? screenKey(flow.id, flow.screens[i]?.id) : graph.byScreen[screenKey(flow.id, flow.screens[i]?.id)]) : ""), [flow, row, graph])
  const lineOf = useCallback((via: { file: string; call: string }) => project.scan.navigation.find((n) => n.file === via.file.replace(/:\d+$/, "") && n.call === via.call)?.line, [project])
  const follow = useCallback((i: number) => {
    setSelected(null)
    setTimeout(() => latest.current.centre(stepKey(i)), 30)
  }, [stepKey])
  const player = usePlayer(project, flow, theme, fixes, follow, lineOf)
  // the experience checks: the screens' code (read by the server), what Play saw, the live screens
  const [signals, setSignals] = useState<Record<string, StateSignals>>({})
  const ws = useWorkspace(manifest.id)
  useEffect(() => {
    const files = [...new Set(graph.nodes.map((n) => project.scan.components.find((c) => c.name === n.component)?.file).filter((f): f is string => !!f))]
    if (!files.length) return
    fetch(`/__canvas/journey-code?project=${encodeURIComponent(manifest.id)}&files=${encodeURIComponent(files.join(","))}`).then((r) => r.json()).then(setSignals, () => {})
  }, [graph, project, manifest.id, ws])
  const experience = useMemo(() => experienceLogic(project, graph, liveControls, { signals, played: player.results }), [project, graph, liveControls, signals, player.results])
  const frictions = useMemo(() => friction(project, graph, liveControls), [project, graph, liveControls])
  // journey fixes: made on the canvas (the workspace), drawn as ghosts, cleared by a replay
  const replayRef = useRef<(nodes: string[]) => void>(() => {})
  const fixes_ = useJourneyFixes(project, graph, { entries, dialogOf: (n) => !!liveControls[n]?.dialog, replayFlowThrough: (ns) => replayRef.current(ns) })
  const logic = useFlowLogic(project, graph, liveControls, fixes_.fixState, experience)
  const actions = fixes_.actionsFor(logic.ai.available)

  const area = () => {
    const left = sidebarOpen ? SIDEBAR_WIDTH + CHROME_GAP : 0
    return { left, top: canvasTop() + 40, vw: window.innerWidth - left - (selected ? PANEL + 24 : 0), vh: window.innerHeight }
  }
  const fit = useCallback(
    (ids?: string[]) => {
      const boxes = ids ? ids.map((id) => laid.boxes[id]).filter(Boolean) : [HEADER, STARTS, ...Object.values(laid.boxes)]
      const a = area()
      const v = fitBoxes(boxes, a.vw, a.vh, { left: a.left, top: a.top, maxZ: ids ? 0.7 : 0.6 })
      if (v) setViewState(v)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [laid, sidebarOpen, selected],
  )
  // timers set before a layout change (a flow picked, the row switched on) fit the layout drawn by then
  const latest = useRef({ fit, centre: (_: string) => {}, replay: () => {} })
  latest.current.fit = fit
  /** Pan so a screen is in the middle of the free area, keeping the zoom (zooming in first if it is a title card). */
  const centre = useCallback(
    (id: string) => {
      const b = laid.boxes[id]
      if (!b) return
      const a = area()
      setViewState((v) => {
        const z = Math.max(v.z, 0.3)
        return { z, x: a.left + a.vw / 2 - (b.x + b.w / 2) * z, y: a.top + (a.vh - a.top) / 2 - (b.y + b.h / 2) * z }
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [laid, sidebarOpen, selected],
  )
  latest.current.centre = centre
  // Open on the whole map (or on the screen another canvas asked for).
  useEffect(() => {
    // the whole map of a big app is unreadable (a tenth of its size): start on the first row, readable; F fits it all
    const first = () => {
      const all = Object.values(laid.boxes)
      if (!all.length) return fit()
      const top = Math.min(...all.map((b) => b.y))
      const row = all.filter((b) => b.y < top + Math.min(...all.map((b) => b.h)))
      const a = area()
      const v = fitBoxes([HEADER, STARTS, ...row], a.vw, a.vh, { left: a.left, top: a.top, maxZ: 0.6 })
      if (v) setViewState(v.z < 0.25 ? { ...fitBoxes([HEADER, STARTS, ...row.slice(0, 4)], a.vw, a.vh, { left: a.left, top: a.top, maxZ: 0.6 })! } : v)
    }
    const t = setTimeout(() => (selected && focusScreen ? centre(selected) : row ? fit() : first()), 60)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vpId, row])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName) || e.metaKey || e.ctrlKey || e.altKey) return
      const c = [window.innerWidth / 2, window.innerHeight / 2] as const
      if ((e.shiftKey && e.code === "Digit1") || e.key === "f" || e.key === "F") fit()
      else if ((e.key === "c" || e.key === "C") && selected) centre(selected)
      else if (e.key === "Escape") setSelected(null)
      else if (e.key === "=" || e.key === "+") setView((v) => zoomAt(v, 1.2, ...c))
      else if (e.key === "-") setView((v) => zoomAt(v, 1 / 1.2, ...c))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [fit, centre, selected, setView])

  /** The step Play stopped at, on its frame. */
  const brokenAt = player.mine.find((r) => !r.ok)?.index
  const brokenKey = brokenAt !== undefined ? stepKey(brokenAt) : undefined
  // a fix replays a flow through it: the first flow through all its screens, picked and played from the start
  replayRef.current = (ns: string[]) => {
    const through = project.flows.find((f) => ns.every((n) => flowLens(graph, f).nodes.has(n)))
    if (!through) return
    if (flowId !== through.id) pickFlow(through.id)
    setTimeout(() => latest.current.replay(), 400)
  }
  latest.current.replay = player.controls.restart
  // a finished play is a replay of the fixes on its path
  useEffect(() => {
    if (!flow || !lens || (player.status !== "done" && player.status !== "broken")) return
    fixes_.recordReplay(flow.id, lens, player.status === "done", player.mine.find((r) => !r.ok)?.index)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.status])
  /** Recording a flow from a screen. */
  const [recording, setRecording] = useState<MapNode | null>(null)
  const select = (id: string) => setSelected(id)
  /** Go to a map node: in a row, to its step in the picked flow when it has one, else back to the map. */
  const go = (id: string) => {
    const inRow = row && flow ? flow.screens.map((s) => screenKey(flow.id, s.id)).find((k) => graph.byScreen[k] === id) : undefined
    if (row && !inRow) setRowOn(false)
    const k = inRow ?? id
    setSelected(k)
    setTimeout(() => latest.current.centre(k), 60)
  }
  /** Pick a flow for the lens (null: every flow), and show its whole path. */
  const pickFlow = (id: string | null) => {
    setFlowId(id)
    setSelected(null)
    const f = project.flows.find((x) => x.id === id)
    if (!f) return
    const ids = row ? f.screens.map((s) => screenKey(f.id, s.id)) : [...flowLens(graph, f).nodes]
    setTimeout(() => latest.current.fit(ids), 60)
  }
  const sel = selected ? graph.nodes.find((n) => n.id === nodeOf(selected)) : undefined
  /** The flow screen selected, in a row. */
  const selScreen = row && flow && selected ? flow.screens.find((s) => screenKey(flow.id, s.id) === selected) : undefined
  const open = (name: string) => entries[name] && openEntry(entries[name].id)
  const openEntry = (id: string, tab?: "checks" | "actions") => {
    const at = sel?.at[0]
    openOnComponents(id, tab, at ? { key: selScreen && flow ? screenKey(flow.id, selScreen.id) : `${at.flow}/${at.screen}`, title: sel!.title } : undefined)
  }
  // the screen under the pointer (or the selected one): its ways in and out stand out, the rest fade
  const [hovered, setHovered] = useState<string | null>(null)
  // (under the flow lens, the flow is what stands out)
  const focusId = lens || row ? null : (hovered ?? selected)
  const near = useMemo(() => new Set(focusId ? [focusId, ...graph.edges.flatMap((e) => (e.from === focusId ? [e.to] : e.to === focusId ? [e.from] : []))] : []), [focusId, graph.edges])
  /** What the canvas draws: every map node, or the picked flow's screens in a row. */
  const items: Array<{ key: string; node: MapNode; title: string; base: string; drive: string[]; step?: string; screen?: FlowScreen }> = row && flow
    ? flow.screens.flatMap((s, i) => {
        const k = screenKey(flow.id, s.id)
        const node = graph.nodes.find((n) => n.id === graph.byScreen[k])
        return node ? [{ key: k, node, title: s.title, base: s.base, drive: s.drive, step: String(i + 1), screen: s }] : []
      })
    : graph.nodes.map((n) => ({ key: n.id, node: n, title: n.title, base: n.base, drive: n.drive, step: stepLabel(lens, n.id) }))
  const kinds = [...new Set(graph.nodes.filter((n) => !n.terminal).map((n) => n.kind))]
  const screens = graph.nodes.filter((n) => !n.terminal)
  const flowTitle = (id: string) => project.flows.find((f) => f.id === id)?.title ?? id

  // ── the journeys drawn on the canvas: a colour per flow, the one in focus running, signals on every screen ──
  /** The journey under the pointer (in the key, or a start or goal marker): it lights up while hovered. */
  const [hoveredFlow, setHoveredFlow] = useState<string | null>(null)
  const hoverLens = useMemo(() => {
    const f = !row && hoveredFlow ? project.flows.find((x) => x.id === hoveredFlow) : undefined
    return f ? flowLens(graph, f) : null
  }, [row, hoveredFlow, project.flows, graph])
  const activeFlow = hoveredFlow ?? flow?.id ?? null
  const emphasis = (e: MapEdge, f: string): Emphasis => {
    if (kindFilter && !matches(graph, e, kindFilter)) return "dim"
    if (activeFlow) return f === activeFlow ? "lit" : "dim"
    if (focusId) return e.from === focusId || e.to === focusId ? "lit" : "dim"
    return "normal"
  }
  // where each journey starts and reaches its goal: every flow's on the map, the followed one's in a row
  const nodeEnds = useMemo(() => {
    const e = flowEnds(project.flows, (k) => graph.byScreen[k])
    return { starts: new Set(e.starts.keys()), goals: new Set(e.goals.keys()) }
  }, [project.flows, graph])
  const boxEnds = useMemo(() => flowEnds(row && flow ? [flow] : project.flows, (k) => (row ? k : graph.byScreen[k])), [row, flow, project.flows, graph])
  // screens the canvas could not press its way to: their way in is broken (the app changed, or the flow is wrong)
  const unreached = useMemo(() => {
    const out = new Map<string, { wanted?: string }>()
    for (const [k, st] of Object.entries(shown)) if (st.driven && !st.driven.ok) out.set(nodeOf(k), { wanted: st.driven.wanted })
    return out
  }, [shown, nodeOf])
  const signalsOf = (k: string) => screenSignals(graph, nodeOf(k), logic.byNode[nodeOf(k)], !!liveControls[nodeOf(k)], nodeEnds, unreached.get(nodeOf(k)))
  const waysOn = (k: string) => new Set(graph.edges.filter((e) => e.from === nodeOf(k)).map((e) => e.to)).size
  const forkCount = useMemo(() => findForks(graph).length, [graph])
  const troubles = (id: string) => {
    const f = project.flows.find((x) => x.id === id)
    const on = f ? flowLens(graph, f).nodes : new Set<string>()
    const mine = logic.findings.filter((x) => x.flow === id || (!!x.node && on.has(x.node)))
    return { issues: mine.filter((x) => x.level === "issue").length, warns: mine.filter((x) => x.level === "warn").length }
  }
  // the followed journey's route, for the dot that travels it (not while Play walks it for real)
  const route = useMemo(() => {
    if (!flow || player.active) return null
    const order = project.flows.map((f) => f.id)
    const z = view.get().z
    const gap = Math.max(3, 2.6 / z) * 1.7
    const d = row
      ? flowRoute(flow, laid.edges, order, gap, (_a, b) => laid.edges.find((l) => l.edge.id.endsWith(`@${b}`)), (k) => k)
      : flowRoute(flow, laid.edges, order, gap, (a, b, i) => {
          const mine = laid.edges.filter((l) => l.edge.from === a && l.edge.to === b && l.edge.flows.includes(flow.id))
          return mine.find((l) => l.edge.action === (flow.screens[i].action ?? "")) ?? mine[0]
        }, (k) => graph.byScreen[k])
    return d ? { d, colour: flowColour(project.flows.indexOf(flow)), steps: flow.screens.length } : null
    // the zoom only nudges the strands apart: the route is worked out again when the layout or flow changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, row, laid, graph, project.flows, player.active])
  const followFlow = (id: string | null) => {
    setHoveredFlow(null)
    pickFlow(id)
  }
  /** A signal or marker pressed: select the screen, so its card says what the light means. */
  const pickBox = (k: string) => {
    setSelected(k)
    setTimeout(() => latest.current.centre(k), 30)
  }
  const wide = window.innerWidth >= 640
  const cardLeft = (sidebarOpen ? SIDEBAR_WIDTH + CHROME_GAP : 0) + 12
  const anchor = useAnchor(view, worldRef, selected && wide ? laid.boxes[selected] : undefined, PANEL, cardLeft, canvasTop() + 8)
  // the followed flow's card rides along its journey: beside the step Play is on, or the flow's first screen
  const flowAnchor = useAnchor(view, worldRef, flow && wide ? laid.boxes[stepKey(player.status === "idle" ? 0 : player.at)] : undefined, PANEL, cardLeft, canvasTop() + 8, player.status === "idle" ? "below" : "left")

  return (
    <CanvasShell project={project} canvas="journeys" setCanvas={setCanvas} sidebarOpen={sidebarOpen}>
      <Canvas view={view} worldRef={worldRef} onBackgroundClick={() => setSelected(null)}>
        <div className="relative" style={{ width: laid.width + 200, height: laid.height + 600 }}>
          <header className="absolute max-w-6xl" style={{ left: HEADER.x, top: HEADER.y }}>
            <div className="text-muted-foreground text-3xl font-medium">
              {manifest.name}
              {flow && <> · Flow {project.flows.indexOf(flow) + 1} of {project.flows.length}</>}
            </div>
            <h1 className="mt-2 text-8xl font-semibold tracking-tight">{flow ? flow.title : "Journeys"}</h1>
            <p className="text-muted-foreground mt-5 text-4xl">
              {flow
                ? `${flow.goal}. ${flow.screens.length} steps${row ? ", in order" : ", numbered on the map"}.`
                : `${screens.length} screens from ${project.flows.length} journeys, each shown once. Each journey has its own colour; where journeys share a step their lines run side by side. The light on a screen's left says whether the user can go back, the one on its right whether they can go on. Pick a journey to follow it.`}
            </p>
          </header>
          <JourneyLines edges={laid.edges} view={view} flows={project.flows} emphasis={emphasis} route={route} broken={(e) => unreached.has(e.to)} gapX={GAP_X} />
          {items.map(({ key: k, node: n, title, base, drive, step, screen }) => {
            const b = laid.boxes[k]
            if (!b) return null
            const faded = (!!kindFilter && n.kind !== kindFilter) || (!!focusId && !near.has(n.id)) || (!!hoverLens && !hoverLens.nodes.has(n.id)) || (!hoverLens && !!lens && !row && !lens.nodes.has(n.id))
            const offsets = row ? rowMoves : moves
            const stale = screen && viaState(project, screen.via) === "changed"
            return (
              <div
                key={`${k}-${vpId}-${fixes}`}
                className={cn("absolute transition-opacity", faded && "opacity-25")}
                style={{ left: b.x, top: b.y, width: b.w }}
                onPointerDown={(e) => startDrag(e, view.get().z, offsets.offsets[k], (o) => offsets.set(k, o), offsets.commit)}
                onPointerEnter={() => setHovered(n.id)}
                onPointerLeave={() => setHovered((h) => (h === n.id ? null : h))}
              >
                {n.terminal ? (
                  <EndNode node={n} box={b} selected={selected === k} overlap={overlapping.get(k)?.map(titleOf)} onSelect={() => select(k)} />
                ) : (
                  <ScreenFrame
                    {...{ project, vp, theme, showA11y, fixes, entries, open }}
                    frameKey={k}
                    title={title}
                    label={`${flow && row ? flow.title : "Journeys"}: ${title}`}
                    base={base}
                    drive={drive}
                    component={n.component}
                    step={step}
                    chips={<><KindChip node={n} />{showPriority && <PriorityChip p={priorities[n.id]} />}{checks.logic && <LogicChip findings={logic.byNode[n.id]} />}{stale && <Badge variant="danger">Changed in the repo: trace again</Badge>}{brokenKey === k && <Badge variant="danger">Play stopped here</Badge>}</>}
                    canMount={(live || row) && fixesLoaded}
                    selected={selected === k}
                    overlap={overlapping.get(k)?.map(titleOf)}
                    state={shown[k] ?? {}}
                    report={(st) => report(k, st)}
                    pinned={pinned?.key === k ? pinned : null}
                    onSelect={() => select(k)}
                    onFocus={() => (setSelected(k), setTimeout(() => centre(k), 30))}
                    onLocated={(d) => (d.open && d.chain[0] && entries[d.chain[0].name] ? open(d.chain[0].name) : setPinned({ key: k, chain: d.chain, label: d.label }))}
                  />
                )}
              </div>
            )
          })}
          <JourneyMarkers
            boxes={laid.boxes}
            flows={project.flows}
            starts={boxEnds.starts}
            goals={boxEnds.goals}
            signalsOf={signalsOf}
            waysOn={waysOn}
            focus={activeFlow}
            onFollow={(id) => followFlow(id)}
            onHoverFlow={setHoveredFlow}
            onPick={pickBox}
          />
          <Ghosts changes={fixes_.changes} laid={laid} keyOf={(n) => (row && flow ? flow.screens.map((s) => screenKey(flow.id, s.id)).find((k) => graph.byScreen[k] === n) : n)} />
          {flow && <PlayerFrame player={player} box={laid.boxes[stepKey(player.at)]} vp={vp} title={flow.screens[player.at]?.title ?? flow.title} />}
        </div>
      </Canvas>

      {recording && <Recorder project={project} node={recording} theme={theme} fixes={fixes} onClose={() => setRecording(null)} onSaved={(id) => (setRecording(null), setUrlParams({ f: id, s: null }), setFlowId(id))} />}
      <JourneyKey flows={project.flows} troubles={troubles} followed={flow?.id ?? null} hovered={hoveredFlow} onHover={setHoveredFlow} onFollow={followFlow} forks={forkCount} />
      <MovedBar moved={Object.keys(moves.offsets).length} overlapping={overlapping.size} onReset={moves.reset} />
      <ToolbarRow ref={toolbar}>
        <ToolbarGroup>
          <CanvasNav project={project} current="journeys" setCanvas={setCanvas} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
          <ToolbarDivider />
          <Select value={toSelect(flowId ?? "")} onValueChange={(v) => pickFlow(fromSelect(v) || null)}>
            <SelectTrigger variant="ghost" size="sm" aria-label="Follow a flow" className="max-w-56 min-w-0 text-sm">
              <Workflow className="size-4" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Every flow</SelectItem>
              {project.flows.map((f, i) => (
                <SelectItem key={f.id} value={String(f.id)}>{i + 1}. {f.title}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {flow && (
            <ToolbarToggle pressed={row} onPressedChange={(on) => (setRowOn(on), setSelected(null))} hint={row ? "Back to the map, with this flow lit up" : "Straighten this flow into a row, one screen per step, to read it in order"}>
              <GalleryHorizontal /> Lay out in a row
            </ToolbarToggle>
          )}
          <CopyMermaid text={() => (flow ? flowMermaid(flow, graph) : mapMermaid(graph))} what={flow ? "this flow" : "the whole map"} />
          <ToolbarDivider />
          <Coverage graph={graph} projectId={manifest.id} onGo={go} />
          <LogicMenu logic={logic} graph={graph} onGo={go} actions={actions} hint="Screens are checked once they load: zoom in, or move around the map, to check more." />
          {kinds.length > 1 && !row && (
            <Select value={toSelect(kindFilter)} onValueChange={(v) => setKindFilter(fromSelect(v) as ScreenKind | "")}>
              <SelectTrigger variant="ghost" size="sm" aria-label="Show a kind of screen" className="max-w-44 min-w-0 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Show: all screens</SelectItem>
                {kinds.map((k) => (
                  <SelectItem key={k} value={String(k)}>{SCREEN_KIND_LABEL[k]} · {screens.filter((n) => n.kind === k).length}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </ToolbarGroup>
        <ToolbarGroup>
          <label className="flex items-center gap-1.5 pl-1.5 text-sm">
            <span className="text-muted-foreground text-xs">Theme</span>
            <Select value={toSelect(theme.id)} onValueChange={(v) => (localStorage.setItem(`${key}:theme`, JSON.stringify(fromSelect(v))), setThemeId(fromSelect(v)))}>
              <SelectTrigger variant="ghost" size="sm" className="text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {manifest.themes.map((t) => <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <ToolbarDivider />
          <ViewportSwitch value={vpId} onChange={setVpId} options={[["phone", Smartphone], ["tablet", Tablet], ["desktop", Monitor]] as const} />
          <ToolbarDivider />
          {!!approved.length && (
            <ToolbarToggle pressed={withFixes} onPressedChange={setWithFixes} hint={withFixes ? "Screens show the fixes you made on the canvas. Click to see the app as the repo has it." : "Screens show the app as the repo has it. Click to show your canvas fixes."}>
              <Wand2 /> {withFixes ? `With ${approved.length} canvas fix${approved.length > 1 ? "es" : ""}` : "As in the repo"}
            </ToolbarToggle>
          )}
          <ChecksSwitch shown={checks} set={setChecks} />
          <ToolbarToggle pressed={showPriority} onPressedChange={setShowPriority} hint="Show each screen's highest open issue (from the Audit)">
            <Flag /> Priorities
          </ToolbarToggle>
        </ToolbarGroup>
      </ToolbarRow>
      <ZoomWidget
        view={view}
        fit={() => fit()}
        fitLabel={row ? "Fit the flow (F)" : "Fit the map (F)"}
        extra={selected && <Button variant="quiet" size="icon-sm" aria-label="Centre the selected screen (C)" tooltip="Centre the selected screen (C)" onClick={() => centre(selected)}><LocateFixed /></Button>}
      />
      {!live && !row && (
        <InTray>
          <p className="bg-background/90 text-muted-foreground pointer-events-none rounded-full border px-3 py-1.5 text-xs shadow-sm backdrop-blur">Zoom in to see the live screens</p>
        </InTray>
      )}

      <AnimatePresence>
        {flow && (!sel || player.active) && (
          <FlowPanel key={`flow:${flow.id}`} anchor={flowAnchor} colour={flowColour(project.flows.indexOf(flow))} flow={flow} index={project.flows.indexOf(flow) + 1} player={player} onClose={() => pickFlow(null)}>
            <FrictionSection flow={flow} all={frictions} />
            <LogicSection findings={logic.findings.filter((f) => f.flow === flow.id || (!!lens && !!f.node && lens.nodes.has(f.node)))} logic={logic} live actions={actions} />
          </FlowPanel>
        )}
        {sel && !player.active && (
          <NodePanel
            key="panel"
            anchor={anchor}
            shows={panelShows(checks)}
            project={project}
            graph={graph}
            node={sel}
            flow={flow}
            screen={selScreen}
            logic={logic}
            logicFindings={logic.byNode[sel.id]}
            actions={actions}
            state={shown[selected!] ?? shown[sel.id] ?? {}}
            entries={entries}
            uses={uses}
            flowTitle={flowTitle}
            onGo={go}
            onOpen={(e, tab) => openEntry(e.id, tab)}
            pickFlow={pickFlow}
            onRecord={() => setRecording(sel)}
            onClose={() => setSelected(null)}
            settle={(text, owner) => dispositions.set(selected!, text, { state: "checked", note: `Looked at on ${sel.title} (${vp.label})` }, owner)}
          />
        )}
      </AnimatePresence>
      {sel && !player.active ? <Tether anchor={anchor} /> : flow && <Tether anchor={flowAnchor} />}
    </CanvasShell>
  )
}

/** Copy as Mermaid: the picked flow, or the whole map, for docs and pull requests. */
function CopyMermaid({ text, what }: { text: () => string; what: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(text())
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }
  return (
    <Button variant="ghost" size="sm" onClick={() => void copy()} title={`Copy ${what} as a Mermaid diagram, to paste into docs or a pull request`}>
      {copied ? <Check /> : <ClipboardCopy />} {copied ? "Copied" : "Mermaid"}
    </Button>
  )
}

const matches = (g: ScreenGraph, e: MapEdge, kind: ScreenKind) => [e.from, e.to].some((id) => g.nodes.find((n) => n.id === id)?.kind === kind)


function KindChip({ node }: { node: MapNode }) {
  if (node.kind === "page" && node.kindGuessed) return null
  return (
    <Badge variant={node.kindGuessed ? "outline" : "neutral"} className={cn(node.kindGuessed && "border-dashed")} title={node.kindGuessed ? "Guessed from the state change that opens it. Set kind on the flow screen if it is wrong." : "Set on the flow screen"}>
      {SCREEN_KIND_LABEL[node.kind]}
    </Badge>
  )
}

/** Somewhere a flow leads that the canvas cannot show. */
function EndNode({ node, box, selected, overlap, onSelect }: { node: MapNode; box: Box; selected: boolean; overlap?: string[]; onSelect: () => void }) {
  return (
    <div data-frame={node.id} onPointerDown={onSelect} className={cn("text-muted-foreground grid place-items-center p-6 text-center", frameOutline(selected, overlap?.length ? "overlap" : "idle", true))} style={{ height: box.h }} title={overlap?.length ? `On top of ${overlap.join(", ")}: move it apart` : undefined}>
      <div style={{ transform: `scale(min(calc(${labelScaleCss(2.4)} / 1.6), 1.8))` }}>
        <div className="text-2xl leading-snug font-semibold text-foreground">{node.title}</div>
        <div className="mt-1 text-md">Not on the canvas</div>
      </div>
    </div>
  )
}

/* ───────────────────────── coverage and gaps ───────────────────────── */

function Coverage({ graph, projectId, onGo }: { graph: ScreenGraph; projectId: string; onGo: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const { traced, total } = graph.coverage
  const pct = total ? traced / total : 1
  const node = (id?: string) => graph.nodes.find((n) => n.id === id)
  const copy = async (g: Gap) => {
    await navigator.clipboard.writeText(gapStub(g, graph))
    setCopied(`${g.file}:${g.call}`)
    setTimeout(() => setCopied(null), 1600)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
      <Button variant="ghost" size="sm" title="How much of the app's navigation the flows cover">
        <Route className="size-4" />
        {/* nothing to trace is not "all traced": no bar for it */}
        <span className="tabular-nums">{total ? `${traced} of ${total} transitions traced` : "No transitions found to trace"}</span>
        {total > 0 && (
          <span className="bg-muted h-1.5 w-14 overflow-hidden rounded-full" aria-hidden>
            <span className={cn("block h-full rounded-full", pct === 1 ? "bg-success" : pct >= 0.6 ? "bg-warning" : "bg-danger")} style={{ width: `${pct * 100}%` }} />
          </span>
        )}
      </Button>
      </PopoverTrigger>
        <PopoverContent align="start" className="flex max-h-[70vh] w-136 max-w-viewport whitespace-normal flex-col p-0">
          <div className="border-b p-3">
            <p className="text-sm font-semibold">{graph.gaps.length ? `${graph.gaps.length} not traced yet` : "Every transition is traced"}</p>
            <p className="text-muted-foreground mt-0.5 text-xs leading-snug">
              Places where the code moves the user that no flow cites. Some are other ways into a mapped screen; some are flows still to trace. Copy one as a flow, paste it into src/projects/{projectId}/flows.ts and fill in the TODOs.
            </p>
          </div>
          <ul className="flex-1 overflow-y-auto p-1">
            {graph.gaps.map((g) => {
              const near = node(g.near)
              const k = `${g.file}:${g.call}`
              return (
                <li key={k} className="hover:bg-accent/60 flex items-start gap-2 rounded-md px-2 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-xs font-semibold">{g.call}</span>
                    <span className="text-muted-foreground block truncate font-mono text-xs">
                      {g.file}:{g.lines.join(", ")}
                      {g.inside && ` · in ${g.inside}`}
                    </span>
                    {near && (
                      <Button variant="link" size="inline" onClick={() => (setOpen(false), onGo(near.id))} className="mt-0.5 text-xs">
                        On {near.title}
                      </Button>
                    )}
                  </span>
                  <Button variant="outline" size="compact" onClick={() => void copy(g)} title="Copy a flow for this transition, to paste into flows.ts">
                    {copied === k ? <Check className="size-3.5" /> : <ClipboardCopy className="size-3.5" />} {copied === k ? "Copied" : "Copy as flow"}
                  </Button>
                </li>
              )
            })}
          </ul>
        </PopoverContent>
    </Popover>
  )
}

/* ───────────────────────── panel for the selected screen ───────────────────────── */

type PanelProps = {
  /** Where the card sits, next to its screen on the canvas (none: docked at the side, on a small window). */
  anchor: Anchor | null
  shows: ChecksShown
  project: Project
  graph: ScreenGraph
  node: MapNode
  /** The flow picked for the lens, and the step of it selected (in a row). */
  flow: Flow | null
  screen?: FlowScreen
  state: ScreenState
  entries: Record<string, Entry>
  uses: (n: string) => number
  flowTitle: (id: string) => string
  onGo: (id: string) => void
  onOpen: (e: Entry, tab?: "checks" | "actions") => void
  pickFlow: (id: string) => void
  onRecord: () => void
  onClose: () => void
  settle: (findingText: string, owner?: string) => void
  logic: FlowLogic
  logicFindings?: LogicFinding[]
  actions?: FindingActions
}

function NodePanel({ anchor, shows, logic, logicFindings, actions, project, graph, node, flow, screen, state, entries, uses, flowTitle, onGo, onOpen, pickFlow, onRecord, onClose, settle }: PanelProps) {
  const comp = project.scan.components.find((c) => c.name === node.component)
  const title = (id: string) => graph.nodes.find((n) => n.id === id)?.title ?? id
  const incoming = graph.edges.filter((e) => e.to === node.id)
  const outgoing = graph.edges.filter((e) => e.from === node.id)
  // components this screen is built from that the Components canvas shows (itself first)
  const parts = node.component ? [...builtFrom(project, node.component)].filter((n) => entries[n]).sort((a, b) => Number(b === node.component) - Number(a === node.component)) : []
  const h = "mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase"
  const Step = ({ e, other }: { e: MapEdge; other: string }) => (
    <li className="flex items-start gap-2 text-ui leading-snug">
      <span className="min-w-0 flex-1">
        <span className={cn(e.state === "changed" && "text-danger")}>{e.action || "Next"}</span> <span className="text-muted-foreground">·</span>{" "}
        <Button variant="link" size="inline" onClick={() => onGo(other)}>{title(other)}</Button>
        {e.vias.map((v) => (
          <span key={`${v.file}${v.call}`} className={cn("block font-mono text-xs", e.state === "changed" ? "text-danger" : "text-muted-foreground")}>
            {v.call} · {v.file.split("/").pop()}
            {e.state === "changed" && " · no longer in the repo"}
          </span>
        ))}
      </span>
    </li>
  )
  return (
    <motion.aside
      initial={{ scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.96, opacity: 0 }}
      transition={{ duration: 0.16 }}
      style={anchor ? { left: anchor.left, top: anchor.top, width: anchor.width, maxHeight: anchor.maxHeight } : { width: PANEL }}
      className={cn(
        "bg-background flex flex-col overflow-hidden rounded-xl border shadow-lg",
        anchor ? "fixed z-20 origin-top-left" : "top-canvas absolute right-3 bottom-3 z-10 max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-[45dvh]! max-sm:w-auto! max-sm:rounded-b-none",
      )}
      aria-label={`${node.title} details`}
    >
      <header className="flex items-start gap-2 border-b p-4">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">{node.terminal ? "Not on the canvas" : `${SCREEN_KIND_LABEL[node.kind]}${node.kindGuessed && node.kind !== "page" ? " (guessed)" : ""} · in ${node.at.length} flow${node.at.length > 1 ? "s" : ""}`}</p>
          <h2 className="text-base font-semibold">{node.title}</h2>
          {comp && (
            <p className="text-muted-foreground mt-0.5 flex items-center gap-1.5 font-mono text-xs">
              <FileCode2 className="size-3.5 shrink-0" />
              <span className="truncate">{comp.name} · {comp.file}:{comp.line}</span>
            </p>
          )}
        </div>
        <Button variant="quiet" size="icon-sm" onClick={onClose} aria-label="Close details">
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section>
          <h3 className={h}>{node.terminal ? "Reached from" : "In these flows"}</h3>
          <ul className="space-y-1.5">
            {node.at.map((a) => (
              <li key={`${a.flow}/${a.screen}`} className="flex items-center gap-2 text-ui">
                <Workflow className="text-muted-foreground size-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">
                  {flowTitle(a.flow)} <span className="text-muted-foreground">· {a.title}</span>
                </span>
                {!node.terminal && a.flow !== flow?.id && (
                  <Button variant="link" size="inline" onClick={() => pickFlow(a.flow)} className="gap-0.5 text-xs" title="Light up this flow and number its steps">
                    <Eye className="size-3.5" /> Follow
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
        {!node.terminal && (
          <section>
            <Button variant="outline" size="compact" onClick={onRecord} title="Click through the app from this screen; each press becomes a step of a new flow. No AI.">
              <Circle className="text-danger size-3 fill-current" /> Record a flow from here
            </Button>
          </section>
        )}
        {flow && screen && <FlowPath project={project} flow={flow} screen={screen} state={state} />}
        {!!incoming.length && !screen && (
          <section>
            <h3 className={h}>How the user gets here</h3>
            <ul className="space-y-2">{incoming.map((e) => <Step key={e.id} e={e} other={e.from} />)}</ul>
          </section>
        )}
        {!!outgoing.length && (
          <section>
            <h3 className={h}>Where the user can go</h3>
            <ul className="space-y-2">{outgoing.map((e) => <Step key={e.id} e={e} other={e.to} />)}</ul>
          </section>
        )}
        {!node.terminal && shows.logic && <LogicSection findings={logicFindings} logic={logic} live={!!state.controls} actions={actions} />}
        {!node.terminal && shows.components && <ScreenChecks state={state} component={node.component} entries={entries} uses={uses} onOpen={onOpen} settle={settle} />}
        {!!parts.length && (
          <section>
            <h3 className={h}>Built from</h3>
            <ul className="space-y-1">
              {parts.slice(0, 16).map((n) => (
                <li key={n} className="flex items-center gap-2 text-ui">
                  <span className="min-w-0 flex-1 truncate font-medium">{n}</span>
                  <span className="text-muted-foreground shrink-0 text-xs">{n === node.component ? "this screen" : `${uses(n)} use${uses(n) === 1 ? "" : "s"}`}</span>
                  <Button variant="link" size="inline" onClick={() => onOpen(entries[n])} className="gap-0.5 text-xs">
                    Open component <ArrowUpRight className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
            {parts.length > 16 && <p className="text-muted-foreground mt-1 text-xs">and {parts.length - 16} more</p>}
          </section>
        )}
        {!node.terminal && !!node.drive.length && (
          <section>
            <h3 className={h}>Presses from the start</h3>
            <p className="text-muted-foreground font-mono text-xs leading-relaxed break-words">{node.base} › {node.drive.join(" › ")}</p>
          </section>
        )}
      </div>
    </motion.aside>
  )
}

/** In a row: the steps of the flow up to the selected one, with the code behind each. */
function FlowPath({ project, flow, screen, state }: { project: Project; flow: Flow; screen: FlowScreen; state: ScreenState }) {
  const path = flow.screens.slice(0, flow.screens.findIndex((s) => s.id === screen.id) + 1)
  return (
    <section>
      <h3 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">How the user gets here in {flow.title}</h3>
      <ol className="space-y-2">
        {path.map((s, i) => (
          <li key={s.id} className="flex gap-2 text-ui leading-snug">
            <span className="text-muted-foreground w-4 shrink-0 tabular-nums">{i + 1}</span>
            <span>
              {i === 0 ? <>Starts on <span className="font-medium">{s.title}</span></> : <>{s.action} → <span className="font-medium">{s.title}</span></>}
              {s.via && (
                <span className={cn("block font-mono text-xs", viaState(project, s.via) === "changed" ? "text-danger" : "text-muted-foreground")}>
                  {s.via.call} · {s.via.file.split("/").pop()}
                  {viaState(project, s.via) === "changed" && " · no longer in the repo"}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {state.driven && !state.driven.ok && <p className="mt-2 text-xs text-danger">The canvas pressed {state.driven.done} of {screen.drive.length} controls, then found no “{state.driven.wanted}”. The app probably changed: trace this flow again.</p>}
      {screen.note && <p className="text-muted-foreground mt-2 text-xs leading-snug">{screen.note}</p>}
    </section>
  )
}
