/**
 * The Map canvas: every flow merged into one graph. A screen several flows pass through is shown once; arrows are
 * what the user does to move between screens, with the state change in the repo behind each. The toolbar says how
 * much of the app's navigation the flows cover, and lists the gaps.
 */
import { setUrlParams } from "./url-state"
import { sidebarStartsOpen } from "./store"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { ArrowUpRight, Check, ClipboardCopy, FileCode2, Flag, LocateFixed, Monitor, Route, Smartphone, Tablet, Wand2, Workflow, X } from "lucide-react"
import { Canvas, zoomAt, type View } from "@/canvas/canvas"
import { MovedBar, startDrag, useOffsets, useOverlaps } from "@/canvas/move"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { VIEWPORTS, type Entry, type Page, type Viewport } from "./types"
import { builtFrom, entriesByComponent, type ScreenKind } from "./flows"
import { SCREEN_KIND_LABEL, gapStub, screenGraph, type Gap, type MapEdge, type MapNode, type ScreenGraph } from "./map"
import { fitBoxes, layout, type Box } from "./map-layout"
import { Sidebar, SidebarToggle } from "./sidebar"
import { useRepoStatus } from "./repo-status"
import { ChecksSwitch, panelShows, useChecksShown, type ChecksShown } from "./checks-switch"
import { ZoomWidget } from "./zoom-widget"
import { CanvasSwitch, type CanvasId } from "./canvas-switch"
import { frameOutline } from "./project-frame"
import { ScreenChecks, ScreenFrame, labelScale, useApprovedFixes, useScreenStates, type Pinned, type ScreenState } from "./screen-frame"
import { canvasTop, useToolbarHeight } from "./project-toolbar"
import { useAudit } from "./audit-data"
import { nodePriorities } from "./audit"
import { PriorityChip } from "./audit-canvas"
import { LogicChip, LogicMenu, LogicSection, useFlowLogic, type FlowLogic } from "./logic-panel"
import type { LogicFinding } from "./flow-logic"
import type { ScreenControls } from "./types"

const SIDEBAR = 272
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
  const key = `motioncn:project:${manifest.id}`
  const worldRef = useRef<HTMLDivElement>(null)
  const [view, setViewState] = useState<View>({ x: 320, y: 140, z: 0.12 })
  const setView = useCallback((fn: (v: View) => View) => setViewState(fn), [])
  const [themeId, setThemeId] = useState(() => localStorage.getItem(`${key}:theme`)?.replace(/"/g, "") ?? manifest.themes[0].id)
  const theme = manifest.themes.find((t) => t.id === themeId) ?? manifest.themes[0]
  const [vpId, setVpId] = useState<Viewport["id"]>("phone")
  const vp = VIEWPORTS.find((v) => v.id === vpId)!
  const [sidebarOpen, setSidebarOpen] = useState(sidebarStartsOpen)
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
  const repo = useRepoStatus()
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
    const left = sidebarOpen ? SIDEBAR : 0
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

  const select = (id: string) => setSelected(id)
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
    <div className="relative h-full w-full">
      <Canvas view={view} setView={setView} worldRef={worldRef} onBackgroundClick={() => setSelected(null)}>
        <div className="relative" style={{ width: laid.width + 200, height: laid.height + 600 }}>
          <header className="absolute max-w-6xl" style={{ left: HEADER.x, top: HEADER.y }}>
            <div className="text-muted-foreground text-3xl font-medium">{manifest.name}</div>
            <h1 className="mt-2 text-8xl font-semibold tracking-tight">Map</h1>
            <p className="text-muted-foreground mt-5 text-4xl">
              {screens.length} screens from {project.flows.length} flows, each shown once. Arrows are what the user does; dashed red arrows cite code that is no longer in the repo. Logic, in the toolbar, says where the user cannot get on or back.
            </p>
          </header>
          <Edges edges={laid.edges} zoom={view.z} dim={(e) => (!!kindFilter && !matches(graph, e, kindFilter)) || (!!focusId && e.from !== focusId && e.to !== focusId)} />
          {graph.nodes.map((n) => {
            const b = laid.boxes[n.id]
            const faded = (!!kindFilter && n.kind !== kindFilter) || (!!focusId && !near.has(n.id))
            return (
              <div
                key={`${n.id}-${vpId}-${fixes}`}
                className={cn("absolute transition-opacity", faded && "opacity-25")}
                style={{ left: b.x, top: b.y, width: b.w }}
                onPointerDown={(e) => startDrag(e, view.z, moves.offsets[n.id], (o) => moves.set(n.id, o), moves.commit)}
                onPointerEnter={() => setHovered(n.id)}
                onPointerLeave={() => setHovered((h) => (h === n.id ? null : h))}
              >
                {n.terminal ? (
                  <EndNode node={n} box={b} zoom={view.z} selected={selected === n.id} overlap={overlapping.get(n.id)?.map(titleOf)} onSelect={() => select(n.id)} />
                ) : (
                  <ScreenFrame
                    {...{ project, vp, theme, zoom: view.z, showA11y, fixes, entries, open }}
                    frameKey={n.id}
                    title={n.title}
                    label={`Map: ${n.title}`}
                    base={n.base}
                    drive={n.drive}
                    component={n.component}
                    chips={<><KindChip node={n} />{showPriority && <PriorityChip p={priorities[n.id]} />}{checks.logic && <LogicChip findings={logic.byNode[n.id]} />}</>}
                    canMount={view.z >= LIVE_ZOOM}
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

      <MovedBar moved={Object.keys(moves.offsets).length} overlapping={overlapping.size} onReset={moves.reset} left={sidebarOpen ? 284 : 12} />
      <AnimatePresence>{sidebarOpen && <Sidebar key="sidebar" current={manifest.id} canvas="map" setCanvas={setCanvas} {...repo} />}</AnimatePresence>

      <div ref={toolbar} className="pointer-events-none absolute top-3 right-3 z-10 flex flex-wrap items-start justify-between gap-2 transition-[left] duration-200" style={{ left: sidebarOpen ? 284 : 12 }}>
        <div className="bg-background/90 pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur">
          <SidebarToggle open={sidebarOpen} onToggle={() => (localStorage.setItem("motioncn:sidebar", String(!sidebarOpen)), setSidebarOpen(!sidebarOpen))} />
          <CanvasSwitch project={project} current="map" set={setCanvas} />
          <span className="bg-border mx-1 h-6 w-px" />
          <Coverage graph={graph} projectId={manifest.id} onGo={go} />
          <LogicMenu logic={logic} graph={graph} onGo={go} hint="Screens are checked once they load: zoom in, or move around the map, to check more." />
          {kinds.length > 1 && (
            <select aria-label="Show a kind of screen" value={kindFilter} onChange={(e) => setKindFilter(e.target.value as ScreenKind | "")} className="hover:bg-accent h-8 max-w-44 min-w-0 rounded-md bg-transparent px-1.5 text-sm font-medium outline-none">
              <option value="">Show: all screens</option>
              {kinds.map((k) => (
                <option key={k} value={k}>{SCREEN_KIND_LABEL[k]} · {screens.filter((n) => n.kind === k).length}</option>
              ))}
            </select>
          )}
        </div>
        <div className="bg-background/90 pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur">
          <label className="flex items-center gap-1.5 pl-1.5 text-sm">
            <span className="text-muted-foreground text-xs">Theme</span>
            <select value={theme.id} onChange={(e) => (localStorage.setItem(`${key}:theme`, JSON.stringify(e.target.value)), setThemeId(e.target.value))} className="hover:bg-accent h-8 rounded-md bg-transparent px-1.5 text-sm font-medium outline-none">
              {manifest.themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <span className="bg-border mx-0.5 h-5 w-px" />
          {([["phone", Smartphone], ["tablet", Tablet], ["desktop", Monitor]] as const).map(([id, Icon]) => (
            <TB key={id} label={`${id} width`} active={vpId === id} onClick={() => setVpId(id)}><Icon /></TB>
          ))}
          <span className="bg-border mx-0.5 h-5 w-px" />
          {!!approved.length && (
            <button onClick={() => setWithFixes(!withFixes)} aria-pressed={withFixes} title={withFixes ? "Screens show the fixes you approved. Click to see the app as the repo has it." : "Screens show the app as the repo has it. Click to show your approved fixes."} className={cn("flex h-8 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium whitespace-nowrap", withFixes ? "bg-violet-600 text-white" : "text-muted-foreground hover:bg-accent")}>
              <Wand2 className="size-3.5" /> {withFixes ? `With ${approved.length} approved fix${approved.length > 1 ? "es" : ""}` : "As in the repo"}
            </button>
          )}
          <ChecksSwitch shown={checks} set={setChecks} />
          <button aria-pressed={showPriority} onClick={() => setShowPriority(!showPriority)} title="Show each screen's highest open issue (from the Audit)" className={cn("flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors [&_svg]:size-4", showPriority ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
            <Flag /> Priorities
          </button>
        </div>
      </div>
      <ZoomWidget
        zoom={view.z}
        zoomOut={() => setView((v) => zoomAt(v, 1 / 1.2, innerWidth / 2, innerHeight / 2))}
        zoomIn={() => setView((v) => zoomAt(v, 1.2, innerWidth / 2, innerHeight / 2))}
        fit={() => fit()}
        fitLabel="Fit the map (F)"
        left={sidebarOpen ? 284 : 12}
        extra={selected && <button aria-label="Centre the selected screen (C)" title="Centre the selected screen (C)" onClick={() => centre(selected)} className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-8 items-center justify-center rounded-md [&_svg]:size-4"><LocateFixed /></button>}
      />
      {view.z < LIVE_ZOOM && (
        <p className="bg-background/90 text-muted-foreground pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border px-3 py-1.5 text-[12px] shadow-sm backdrop-blur">Zoom in to see the live screens</p>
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
    </div>
  )
}

const matches = (g: ScreenGraph, e: MapEdge, kind: ScreenKind) => [e.from, e.to].some((id) => g.nodes.find((n) => n.id === id)?.kind === kind)

function TB({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} aria-pressed={active} onClick={onClick} className={cn("flex size-8 items-center justify-center rounded-md transition-colors [&_svg]:size-4", active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
      {children}
    </button>
  )
}

function KindChip({ node }: { node: MapNode }) {
  if (node.kind === "page" && node.kindGuessed) return null
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-semibold", node.kindGuessed ? "border border-dashed border-zinc-400 text-zinc-600" : "bg-zinc-800 text-white")} title={node.kindGuessed ? "Guessed from the state change that opens it. Set kind on the flow screen if it is wrong." : "Set on the flow screen"}>
      {SCREEN_KIND_LABEL[node.kind]}
    </span>
  )
}

/* ───────────────────────── arrows ───────────────────────── */

function Edges({ edges, zoom, dim }: { edges: ReturnType<typeof layout>["edges"]; zoom: number; dim: (e: MapEdge) => boolean }) {
  const k = labelScale(zoom)
  const focusing = edges.some((l) => dim(l.edge))
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height="100%" aria-hidden>
        <defs>
          {(["ok", "changed"] as const).map((m) => (
            <marker key={m} id={`map-arrow-${m}`} viewBox="0 0 12 12" refX="10" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
              <path d="M1 1 L10 6 L1 11" fill="none" stroke={m === "changed" ? "#ef4444" : "#a1a1aa"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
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
              stroke={changed ? "#ef4444" : "#a1a1aa"}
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
          className={cn("pointer-events-none absolute w-max -translate-x-1/2 -translate-y-1/2 rounded-md border bg-white/95 px-2 py-1 text-center text-[13px] leading-tight shadow-sm", l.edge.state === "changed" && "border-red-300 text-red-700", dim(l.edge) && "opacity-20")}
          style={{ left: l.label.x, top: l.label.y, maxWidth: (GAP_X - 60) / k, transform: `scale(${k})` }}
          title={l.edge.vias.map((v) => `${v.call} · ${v.file}`).join("\n")}
        >
          <span className="font-medium">{l.edge.action || "Next"}</span>
          {l.edge.state === "changed" && <span className="block text-[12px] font-semibold">Changed in the repo: trace again</span>}
        </div>
      ))}
    </>
  )
}

/** Somewhere a flow leads that the canvas cannot show. */
function EndNode({ node, box, zoom, selected, overlap, onSelect }: { node: MapNode; box: Box; zoom: number; selected: boolean; overlap?: string[]; onSelect: () => void }) {
  return (
    <div data-frame={node.id} onPointerDown={onSelect} className="text-muted-foreground grid place-items-center p-6 text-center" style={{ height: box.h, ...frameOutline(selected, overlap?.length ? "overlap" : "idle"), outlineStyle: overlap?.length ? "solid" : "dashed", outlineWidth: overlap?.length ? 3 : 2 }} title={overlap?.length ? `On top of ${overlap.join(", ")}: move it apart` : undefined}>
      <div style={{ transform: `scale(${Math.min(labelScale(zoom) / 1.6, 1.8)})` }}>
        <div className="text-[22px] leading-snug font-semibold text-zinc-700">{node.title}</div>
        <div className="mt-1 text-[15px]">Not on the canvas</div>
      </div>
    </div>
  )
}

/* ───────────────────────── coverage and gaps ───────────────────────── */

function Coverage({ graph, projectId, onGo }: { graph: ScreenGraph; projectId: string; onGo: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open])
  const { traced, total } = graph.coverage
  const pct = total ? traced / total : 1
  const node = (id?: string) => graph.nodes.find((n) => n.id === id)
  const copy = async (g: Gap) => {
    await navigator.clipboard.writeText(gapStub(g, graph))
    setCopied(`${g.file}:${g.call}`)
    setTimeout(() => setCopied(null), 1600)
  }
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="hover:bg-accent flex h-8 items-center gap-2 rounded-md px-2 text-sm font-medium" title="How much of the app's navigation the flows cover">
        <Route className="size-4" />
        {/* nothing to trace is not "all traced": no bar for it */}
        <span className="tabular-nums">{total ? `${traced} of ${total} transitions traced` : "No transitions found to trace"}</span>
        {total > 0 && (
          <span className="bg-muted h-1.5 w-14 overflow-hidden rounded-full" aria-hidden>
            <span className={cn("block h-full rounded-full", pct === 1 ? "bg-emerald-500" : pct >= 0.6 ? "bg-amber-500" : "bg-red-500")} style={{ width: `${pct * 100}%` }} />
          </span>
        )}
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full left-0 z-20 mt-2 flex max-h-[70vh] w-[min(34rem,calc(100vw-24px))] whitespace-normal flex-col rounded-xl border shadow-lg">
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
                    <span className="block truncate font-mono text-[12.5px] font-semibold">{g.call}</span>
                    <span className="text-muted-foreground block truncate font-mono text-[12px]">
                      {g.file}:{g.lines.join(", ")}
                      {g.inside && ` · in ${g.inside}`}
                    </span>
                    {near && (
                      <button onClick={() => (setOpen(false), onGo(near.id))} className="mt-0.5 text-[12px] font-medium text-sky-700 hover:underline">
                        On {near.title}
                      </button>
                    )}
                  </span>
                  <button onClick={() => void copy(g)} className="hover:bg-background flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[12px] font-medium" title="Copy a flow for this transition, to paste into flows.ts">
                    {copied === k ? <Check className="size-3.5" /> : <ClipboardCopy className="size-3.5" />} {copied === k ? "Copied" : "Copy as flow"}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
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
  const h = "mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase"
  const Step = ({ e, other }: { e: MapEdge; other: string }) => (
    <li className="flex items-start gap-2 text-[13px] leading-snug">
      <span className="min-w-0 flex-1">
        <span className={cn(e.state === "changed" && "text-red-700")}>{e.action || "Next"}</span> <span className="text-muted-foreground">·</span>{" "}
        <button onClick={() => onGo(other)} className="font-medium text-sky-700 hover:underline">{title(other)}</button>
        {e.vias.map((v) => (
          <span key={`${v.file}${v.call}`} className={cn("block font-mono text-[12px]", e.state === "changed" ? "text-red-600" : "text-muted-foreground")}>
            {v.call} · {v.file.split("/").pop()}
            {e.state === "changed" && " · no longer in the repo"}
          </span>
        ))}
      </span>
    </li>
  )
  return (
    <motion.aside initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }} transition={{ duration: 0.2 }} style={{ top: "var(--canvas-top, 64px)", width: PANEL }} className="bg-background absolute right-3 bottom-3 z-10 flex flex-col overflow-hidden rounded-xl border shadow-lg max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-[45dvh]! max-sm:w-auto! max-sm:rounded-b-none" aria-label={`${node.title} details`}>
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
        <button onClick={onClose} aria-label="Close details" className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
          <X className="size-4" />
        </button>
      </header>
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section>
          <h3 className={h}>{node.terminal ? "Reached from" : "In these flows"}</h3>
          <ul className="space-y-1.5">
            {node.at.map((a) => (
              <li key={`${a.flow}/${a.screen}`} className="flex items-center gap-2 text-[13px]">
                <Workflow className="text-muted-foreground size-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">
                  {flowTitle(a.flow)} <span className="text-muted-foreground">· {a.title}</span>
                </span>
                {!node.terminal && (
                  <button onClick={() => openScreen(`${a.flow}/${a.screen}`)} className="flex shrink-0 items-center gap-0.5 text-[12px] font-medium text-sky-700 hover:underline">
                    Open in Flows <ArrowUpRight className="size-3.5" />
                  </button>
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
                <li key={n} className="flex items-center gap-2 text-[13px]">
                  <span className="min-w-0 flex-1 truncate font-medium">{n}</span>
                  <span className="text-muted-foreground shrink-0 text-[12px]">{n === node.component ? "this screen" : `${uses(n)} use${uses(n) === 1 ? "" : "s"}`}</span>
                  <button onClick={() => onOpen(entries[n])} className="flex shrink-0 items-center gap-0.5 text-[12px] font-medium text-sky-700 hover:underline">
                    Open component <ArrowUpRight className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            {parts.length > 16 && <p className="text-muted-foreground mt-1 text-[12px]">and {parts.length - 16} more</p>}
          </section>
        )}
        {!node.terminal && !!node.drive.length && (
          <section>
            <h3 className={h}>Presses from the start</h3>
            <p className="text-muted-foreground font-mono text-[12px] leading-relaxed break-words">{node.base} › {node.drive.join(" › ")}</p>
          </section>
        )}
      </div>
    </motion.aside>
  )
}
