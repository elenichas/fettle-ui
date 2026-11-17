/**
 * The Map canvas: every flow merged into one graph. A screen several flows pass through is shown once; arrows are
 * what the user does to move between screens, with the state change in the repo behind each. The toolbar says how
 * much of the app's navigation the flows cover, and lists the gaps.
 */
import { setUrlParams } from "../../shell/url-state"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { ArrowUpRight, Check, ClipboardCopy, FileCode2, Flag, LocateFixed, Monitor, Route, Smartphone, Tablet, Wand2, Workflow, X } from "lucide-react"
import { Canvas, labelScaleCss, useViewStore, useViewValue, zoomAt, type View, type ViewStore } from "@/canvas/canvas"
import { MovedBar, startDrag, useOffsets, useOverlaps } from "@/canvas/move"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { VIEWPORTS, type Entry, type Page, type Viewport } from "../../model/types"
import { builtFrom, entriesByComponent, type ScreenKind } from "../flows/flows"
import { SCREEN_KIND_LABEL, gapStub, screenGraph, type Gap, type MapEdge, type MapNode, type ScreenGraph } from "./map"
import { fitBoxes, layout, type Box } from "./map-layout"
import { ChecksSwitch, panelShows, useChecksShown, type ChecksShown } from "../flows/checks-switch"
import { ZoomWidget } from "../../shell/zoom-widget"
import { type CanvasId } from "../../shell/canvas-switch"
import { ScreenChecks, ScreenFrame, labelScale, useApprovedFixes, useScreenStates, type Pinned, type ScreenState } from "../../frames/screen-frame"
import { canvasTop, useToolbarHeight } from "../../shell/project-toolbar"
import { useAudit } from "../audit/audit-data"
import { nodePriorities } from "../audit/audit"
import { PriorityChip } from "../audit/audit-canvas"
import { frameOutline } from "../../frames/project-frame"
import { LogicChip, LogicMenu, LogicSection, useFlowLogic, type FlowLogic } from "../flows/logic-panel"
import type { LogicFinding } from "../flows/flow-logic"
import type { ScreenControls } from "../../model/types"
import { storageKey } from "@/lib/storage"
import { CanvasShell, CanvasNav, ToolbarRow, ToolbarGroup, ToolbarDivider, ToolbarToggle, ViewportSwitch, useSidebarOpen } from "../../shell/chrome"
import { CHROME_GAP, SIDEBAR_WIDTH } from "../../shell/layout"
import { sparks } from "@/canvas/sparks"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ANY, toSelect, fromSelect } from "@/lib/select"
import { Badge } from "@/components/ui/badge"

const PANEL = 400
/** Room between columns for the arrow and its label. */
const GAP_X = 400
const HEADER = { x: 0, y: -460, w: 2400, h: 340 }
/** Below this zoom, screens are title cards: live frames would be too small to read and too many to run. */
const LIVE_ZOOM = 0.15

type Props = {
  project: Project
  pages: Page[]
  /** A flow screen ("<flow>/<screen>") or a node id to select and centre when the canvas opens. */
  focusScreen?: string
  openEntry: (id: string, tab?: "checks" | "actions", from?: { key: string; title: string }) => void
  /** Open a flow screen on the User flows canvas. */
  openScreen: (key: string) => void
  setCanvas: (c: CanvasId) => void
}

export function MapCanvas({ project, pages, focusScreen, openEntry: openOnComponents, openScreen, setCanvas }: Props) {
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
  const [checks, setChecks] = useChecksShown("map")
  const showA11y = checks.components
  const [kindFilter, setKindFilter] = useState<ScreenKind | "">("")
  // priorities on screens: each screen's highest open issue (from the audit)
  const [showPriority, setShowPriority] = useState(false)
  const audit = useAudit(project)
  const graph = useMemo(() => screenGraph(project), [project])
  // screens moved by hand: the layout moves their boxes, so their arrows follow
  const moves = useOffsets(`${manifest.id}:map`)
  const laid = useMemo(() => layout(graph, { w: vp.w, h: vp.h, gapX: GAP_X, moved: moves.offsets }), [graph, vp.w, vp.h, moves.offsets])
  const priorities = useMemo(() => nodePriorities(audit.issues, graph), [audit.issues, graph])
  const overlapping = useOverlaps(worldRef, laid)
  const titleOf = (id: string) => graph.nodes.find((n) => n.id === id)?.title ?? id
  const [selected, setSelected] = useState<string | null>(() => (focusScreen ? (graph.byScreen[focusScreen] ?? (graph.nodes.some((n) => n.id === focusScreen) ? focusScreen : null)) : null))
  // the selected screen is in the address, so a link (or a reload) opens it again
  useEffect(() => setUrlParams({ s: selected }), [selected])
  const [pinned, setPinned] = useState<Pinned | null>(null)
  const toolbar = useToolbarHeight()
  const { approved, withFixes, setWithFixes, fixes } = useApprovedFixes(project, pages)
  const { report, shown, dispositions } = useScreenStates(manifest.id)
  const entries = useMemo(() => entriesByComponent(project, pages), [project, pages])
  const uses = useCallback((name: string) => project.scan.usage.filter((u) => u.name === name).length, [project])
  useEffect(() => setPinned(null), [selected, vpId])
  // logic checks: the map's arrows, and what each screen that has run offers the user
  const liveControls = useMemo(() => Object.fromEntries(Object.entries(shown).flatMap(([k, st]) => (st.controls ? [[k, st.controls]] : []))) as Record<string, ScreenControls>, [shown])
  const logic = useFlowLogic(project, graph, liveControls)

  const area = () => {
    const left = sidebarOpen ? SIDEBAR_WIDTH + CHROME_GAP : 0
    return { left, top: canvasTop() + 40, vw: window.innerWidth - left - (selected ? PANEL + 24 : 0), vh: window.innerHeight }
  }
  const fit = useCallback(
    (ids?: string[]) => {
      const boxes = ids ? ids.map((id) => laid.boxes[id]).filter(Boolean) : [HEADER, ...Object.values(laid.boxes)]
      const a = area()
      const v = fitBoxes(boxes, a.vw, a.vh, { left: a.left, top: a.top, maxZ: ids ? 0.7 : 0.6 })
      if (v) setViewState(v)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [laid, sidebarOpen, selected],
  )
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
  // Open on the whole map (or on the screen another canvas asked for).
  useEffect(() => {
    // the whole map of a big app is unreadable (a tenth of its size): start on the first row, readable; F fits it all
    const first = () => {
      const all = Object.values(laid.boxes)
      if (!all.length) return fit()
      const top = Math.min(...all.map((b) => b.y))
      const row = all.filter((b) => b.y < top + Math.min(...all.map((b) => b.h)))
      const a = area()
      const v = fitBoxes([HEADER, ...row], a.vw, a.vh, { left: a.left, top: a.top, maxZ: 0.6 })
      if (v) setViewState(v.z < 0.25 ? { ...fitBoxes([HEADER, ...row.slice(0, 4)], a.vw, a.vh, { left: a.left, top: a.top, maxZ: 0.6 })! } : v)
    }
    const t = setTimeout(() => (selected && focusScreen ? centre(selected) : first()), 60)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vpId])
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

  const select = (id: string) => (id !== selected && sparks(), setSelected(id))
  const go = (id: string) => (setSelected(id), setTimeout(() => centre(id), 30))
  const sel = selected ? graph.nodes.find((n) => n.id === selected) : undefined
  const open = (name: string) => entries[name] && openEntry(entries[name].id)
  const openEntry = (id: string, tab?: "checks" | "actions") => {
    const at = sel?.at[0]
    openOnComponents(id, tab, at ? { key: `${at.flow}/${at.screen}`, title: sel!.title } : undefined)
  }
  // the screen under the pointer (or the selected one): its ways in and out stand out, the rest fade
  const [hovered, setHovered] = useState<string | null>(null)
  const focusId = hovered ?? selected
  const near = useMemo(() => new Set(focusId ? [focusId, ...graph.edges.flatMap((e) => (e.from === focusId ? [e.to] : e.to === focusId ? [e.from] : []))] : []), [focusId, graph.edges])
  const kinds = [...new Set(graph.nodes.filter((n) => !n.terminal).map((n) => n.kind))]
  const screens = graph.nodes.filter((n) => !n.terminal)
  const flowTitle = (id: string) => project.flows.find((f) => f.id === id)?.title ?? id

  return (
    <CanvasShell project={project} canvas="map" setCanvas={setCanvas} sidebarOpen={sidebarOpen}>
      <Canvas view={view} worldRef={worldRef} onBackgroundClick={() => setSelected(null)}>
        <div className="relative" style={{ width: laid.width + 200, height: laid.height + 600 }}>
          <header className="absolute max-w-6xl" style={{ left: HEADER.x, top: HEADER.y }}>
            <div className="text-muted-foreground text-3xl font-medium">{manifest.name}</div>
            <h1 className="mt-2 text-8xl font-semibold tracking-tight">Map</h1>
            <p className="text-muted-foreground mt-5 text-4xl">
              {screens.length} screens from {project.flows.length} flows, each shown once. Arrows are what the user does; dashed red arrows cite code that is no longer in the repo. Logic, in the toolbar, says where the user cannot get on or back.
            </p>
          </header>
          <Edges edges={laid.edges} view={view} dim={(e) => (!!kindFilter && !matches(graph, e, kindFilter)) || (!!focusId && e.from !== focusId && e.to !== focusId)} />
          {graph.nodes.map((n) => {
            const b = laid.boxes[n.id]
            const faded = (!!kindFilter && n.kind !== kindFilter) || (!!focusId && !near.has(n.id))
            return (
              <div
                key={`${n.id}-${vpId}-${fixes}`}
                className={cn("absolute transition-opacity", faded && "opacity-25")}
                style={{ left: b.x, top: b.y, width: b.w }}
                onPointerDown={(e) => startDrag(e, view.get().z, moves.offsets[n.id], (o) => moves.set(n.id, o), moves.commit)}
                onPointerEnter={() => setHovered(n.id)}
                onPointerLeave={() => setHovered((h) => (h === n.id ? null : h))}
              >
                {n.terminal ? (
                  <EndNode node={n} box={b} selected={selected === n.id} overlap={overlapping.get(n.id)?.map(titleOf)} onSelect={() => select(n.id)} />
                ) : (
                  <ScreenFrame
                    {...{ project, vp, theme, showA11y, fixes, entries, open }}
                    frameKey={n.id}
                    title={n.title}
                    label={`Map: ${n.title}`}
                    base={n.base}
                    drive={n.drive}
                    component={n.component}
                    chips={<><KindChip node={n} />{showPriority && <PriorityChip p={priorities[n.id]} />}{checks.logic && <LogicChip findings={logic.byNode[n.id]} />}</>}
                    canMount={live}
                    selected={selected === n.id}
                    overlap={overlapping.get(n.id)?.map(titleOf)}
                    state={shown[n.id] ?? {}}
                    report={(st) => report(n.id, st)}
                    pinned={pinned?.key === n.id ? pinned : null}
                    onSelect={() => select(n.id)}
                    onFocus={() => go(n.id)}
                    onLocated={(d) => (d.open && d.chain[0] && entries[d.chain[0].name] ? open(d.chain[0].name) : setPinned({ key: n.id, chain: d.chain, label: d.label }))}
                  />
                )}
              </div>
            )
          })}
        </div>
      </Canvas>

      <MovedBar moved={Object.keys(moves.offsets).length} overlapping={overlapping.size} onReset={moves.reset} left={sidebarOpen ? SIDEBAR_WIDTH + CHROME_GAP : CHROME_GAP} />
      <ToolbarRow ref={toolbar}>
        <ToolbarGroup>
          <CanvasNav project={project} current="map" setCanvas={setCanvas} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
          <ToolbarDivider />
          <Coverage graph={graph} projectId={manifest.id} onGo={go} />
          <LogicMenu logic={logic} graph={graph} onGo={go} hint="Screens are checked once they load: zoom in, or move around the map, to check more." />
          {kinds.length > 1 && (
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
        fitLabel="Fit the map (F)"
       
        extra={selected && <Button variant="quiet" size="icon-sm" aria-label="Centre the selected screen (C)" tooltip="Centre the selected screen (C)" onClick={() => centre(selected)}><LocateFixed /></Button>}
      />
      {!live && (
        <p className="bg-background/90 text-muted-foreground pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border px-3 py-1.5 text-xs shadow-sm backdrop-blur">Zoom in to see the live screens</p>
      )}

      <AnimatePresence>
        {sel && (
          <NodePanel
            key="panel"
            shows={panelShows(checks)}
            project={project}
            graph={graph}
            node={sel}
            logic={logic}
            logicFindings={logic.byNode[sel.id]}
            state={shown[sel.id] ?? {}}
            entries={entries}
            uses={uses}
            flowTitle={flowTitle}
            onGo={go}
            onOpen={(e, tab) => openEntry(e.id, tab)}
            openScreen={openScreen}
            onClose={() => setSelected(null)}
            settle={(text, owner) => dispositions.set(selected!, text, { state: "checked", note: `Looked at on ${sel.title} (${vp.label})` }, owner)}
          />
        )}
      </AnimatePresence>
    </CanvasShell>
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

/* ───────────────────────── arrows ───────────────────────── */

function Edges({ edges, view, dim }: { edges: ReturnType<typeof layout>["edges"]; view: ViewStore; dim: (e: MapEdge) => boolean }) {
  // the arrows' weight follows the zoom: they read it themselves, so zooming draws the arrows again and nothing else
  const zoom = useViewValue(view, (v) => v.z)
  const k = labelScale(zoom)
  const focusing = edges.some((l) => dim(l.edge))
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height="100%" aria-hidden>
        <defs>
          {(["ok", "changed"] as const).map((m) => (
            <marker key={m} id={`map-arrow-${m}`} viewBox="0 0 12 12" refX="10" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
              <path d="M1 1 L10 6 L1 11" fill="none" stroke={m === "changed" ? "var(--danger)" : "var(--muted-foreground)"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </marker>
          ))}
        </defs>
        {edges.map((l) => {
          const changed = l.edge.state === "changed"
          return (
            <path
              key={l.edge.id}
              d={l.d}
              fill="none"
              stroke={changed ? "var(--danger)" : "var(--muted-foreground)"}
              strokeWidth={Math.max(3, 2 / zoom)}
              strokeDasharray={changed ? `${12 / Math.min(zoom * 2, 1)} ${10 / Math.min(zoom * 2, 1)}` : undefined}
              markerEnd={`url(#map-arrow-${changed ? "changed" : "ok"})`}
              opacity={dim(l.edge) ? 0.2 : 1}
            />
          )
        })}
      </svg>
      {/* zoomed out, the labels are unreadable and tangle: only the selected screen's ways in and out keep theirs */}
      {edges.filter((l) => zoom >= 0.3 || (focusing && !dim(l.edge))).map((l) => (
        <div
          key={l.edge.id}
          className={cn("pointer-events-none absolute w-max -translate-x-1/2 -translate-y-1/2 rounded-md border bg-card/95 px-2 py-1 text-center text-ui leading-tight shadow-sm", l.edge.state === "changed" && "border-danger/40 text-danger", dim(l.edge) && "opacity-20")}
          style={{ left: l.label.x, top: l.label.y, maxWidth: (GAP_X - 60) / k, transform: `scale(${k})` }}
          title={l.edge.vias.map((v) => `${v.call} · ${v.file}`).join("\n")}
        >
          <span className="font-medium">{l.edge.action || "Next"}</span>
          {l.edge.state === "changed" && <span className="block text-xs font-semibold">Changed in the repo: trace again</span>}
        </div>
      ))}
    </>
  )
}

/** Somewhere a flow leads that the canvas cannot show. */
function EndNode({ node, box, selected, overlap, onSelect }: { node: MapNode; box: Box; selected: boolean; overlap?: string[]; onSelect: () => void }) {
  return (
    <div data-frame={node.id} onPointerDown={onSelect} className="text-muted-foreground grid place-items-center p-6 text-center" style={{ height: box.h, ...frameOutline(selected, overlap?.length ? "overlap" : "idle"), outlineStyle: overlap?.length ? "solid" : "dashed", outlineWidth: overlap?.length ? 3 : 2 }} title={overlap?.length ? `On top of ${overlap.join(", ")}: move it apart` : undefined}>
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
  shows: ChecksShown
  project: Project
  graph: ScreenGraph
  node: MapNode
  state: ScreenState
  entries: Record<string, Entry>
  uses: (n: string) => number
  flowTitle: (id: string) => string
  onGo: (id: string) => void
  onOpen: (e: Entry, tab?: "checks" | "actions") => void
  openScreen: (key: string) => void
  onClose: () => void
  settle: (findingText: string, owner?: string) => void
  logic: FlowLogic
  logicFindings?: LogicFinding[]
}

function NodePanel({ shows, logic, logicFindings, project, graph, node, state, entries, uses, flowTitle, onGo, onOpen, openScreen, onClose, settle }: PanelProps) {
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
    <motion.aside initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }} transition={{ duration: 0.2 }} style={{ width: PANEL }} className="top-canvas bg-background absolute right-3 bottom-3 z-10 flex flex-col overflow-hidden rounded-xl border shadow-lg max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-[45dvh]! max-sm:w-auto! max-sm:rounded-b-none" aria-label={`${node.title} details`}>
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
                {!node.terminal && (
                  <Button variant="link" size="inline" onClick={() => openScreen(`${a.flow}/${a.screen}`)} className="gap-0.5 text-xs">
                    Open in Flows <ArrowUpRight className="size-3.5" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
        {!!incoming.length && (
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
        {!node.terminal && shows.logic && <LogicSection findings={logicFindings} logic={logic} live={!!state.controls} />}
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
