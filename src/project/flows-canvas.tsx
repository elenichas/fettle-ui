/**
 * The User flows canvas: every flow as a row of live screens joined by arrows, one flow under the other.
 * Select a screen and point at anything in it to see which component it is; click to pin the trail,
 * double-click to open that component on the Components canvas.
 */
import { setUrlParams } from "./url-state"
import { sidebarStartsOpen } from "./store"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Wand2, ArrowUpRight, CornerDownRight, Flag, FileCode2, Monitor, Smartphone, Tablet, X } from "lucide-react"
import { Canvas, zoomAt, type View } from "@/canvas/canvas"
import { MovedBar, startDrag, useOffsets, useOverlaps, type Offset } from "@/canvas/move"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { VIEWPORTS, type Entry, type Located, type Page, type ProjectTheme, type Viewport } from "./types"
import { entriesByComponent, screenKey, untraced, viaState, type Flow, type FlowScreen } from "./flows"
import { Sidebar, SidebarToggle } from "./sidebar"
import { useRepoStatus } from "./repo-status"
import { ChecksSwitch, panelShows, useChecksShown, type ChecksShown } from "./checks-switch"
import { ZoomWidget } from "./zoom-widget"
import { CanvasSwitch, type CanvasId } from "./canvas-switch"
import { ScreenChecks, ScreenFrame, useApprovedFixes, useScreenStates, type Pinned, type ScreenState } from "./screen-frame"
import { canvasTop, useToolbarHeight } from "./project-toolbar"
import { useAudit } from "./audit-data"
import { nodePriorities, type Priority } from "./audit"
import { screenGraph } from "./map"
import { PriorityChip } from "./audit-canvas"
import { LogicChip, LogicMenu, LogicSection, useFlowLogic, type FlowLogic } from "./logic-panel"
import type { LogicFinding } from "./flow-logic"
import type { ScreenControls } from "./types"

const SIDEBAR = 272
const ARROW = 260
const clampZ = (z: number) => Math.min(3, Math.max(0.06, z))

type Props = {
  project: Project
  pages: Page[]
  /** "<flow>/<screen>" to select and zoom to when the canvas opens. */
  focusScreen?: string
  openEntry: (id: string, tab?: "checks" | "actions", from?: { key: string; title: string }) => void
  setCanvas: (c: CanvasId) => void
}

export function FlowsCanvas({ project, pages, focusScreen, openEntry: openOnComponents, setCanvas }: Props) {
  const { manifest, flows } = project
  const key = `motioncn:project:${manifest.id}`
  const worldRef = useRef<HTMLDivElement>(null)
  const [view, setViewState] = useState<View>({ x: 320, y: 120, z: 0.3 })
  const setView = useCallback((fn: (v: View) => View) => setViewState(fn), [])
  const [themeId, setThemeId] = useState(() => localStorage.getItem(`${key}:theme`)?.replace(/"/g, "") ?? manifest.themes[0].id)
  const theme = manifest.themes.find((t) => t.id === themeId) ?? manifest.themes[0]
  const [vpId, setVpId] = useState<Viewport["id"]>("phone")
  const vp = VIEWPORTS.find((v) => v.id === vpId)!
  // screens moved by hand, and which end up on top of another
  const moves = useOffsets(`${project.manifest.id}:flows`)
  const overlapping = useOverlaps(worldRef, `${JSON.stringify(moves.offsets)}|${vpId}`)
  const drag = (k: string) => (e: React.PointerEvent) => startDrag(e, view.z, moves.offsets[k], (o) => moves.set(k, o), moves.commit)
  const titleOfKey = (k: string) => {
    const [fid, sid] = k.split("/")
    const f = project.flows.find((x) => x.id === fid)
    const sc = f?.screens.find((x) => x.id === sid)
    return sc ? `${sc.title} (${f!.title})` : k
  }
  const [sidebarOpen, setSidebarOpen] = useState(sidebarStartsOpen)
  const [checks, setChecks] = useChecksShown("flows")
  const showA11y = checks.components
  // priorities on screens: each screen's highest open issue (from the audit)
  const [showPriority, setShowPriority] = useState(false)
  const audit = useAudit(project)
  const graph = useMemo(() => screenGraph(project), [project])
  // an issue lists each screen once (as on the Map); every flow screen that is that screen shows it
  const priorities = useMemo(() => {
    if (!showPriority) return {}
    const byNode = nodePriorities(audit.issues, graph)
    return Object.fromEntries(Object.entries(graph.byScreen).flatMap(([k, n]) => (byNode[n] ? [[k, byNode[n]]] : [])))
  }, [audit.issues, showPriority, graph])
  const [selected, setSelected] = useState<string | null>(focusScreen ?? null)
  // the selected screen is in the address, so a link (or a reload) opens it again
  useEffect(() => setUrlParams({ s: selected }), [selected])
  const [pinned, setPinned] = useState<Pinned | null>(null)
  const repo = useRepoStatus()
  const toolbar = useToolbarHeight()
  // Fixes approved on the Components canvas (with draft code) are swapped into every screen here.
  const { approved, withFixes, setWithFixes, fixes } = useApprovedFixes(project, pages)
  const entries = useMemo(() => entriesByComponent(project, pages), [project, pages])
  const notMapped = useMemo(() => untraced(project), [project])
  const uses = useCallback((name: string) => project.scan.usage.filter((u) => u.name === name).length, [project])
  const { report, shown: shownStates, dispositions } = useScreenStates(manifest.id)
  useEffect(() => setPinned(null), [selected, vpId])
  // logic checks: the same as the Map's (one finding per screen, whichever flows pass through it)
  const liveControls = useMemo(() => {
    const out: Record<string, ScreenControls> = {}
    for (const [k, st] of Object.entries(shownStates)) if (st.controls && graph.byScreen[k]) out[graph.byScreen[k]] = st.controls
    return out
  }, [shownStates, graph])
  const logic = useFlowLogic(project, graph, liveControls)
  const logicOf = useCallback((k: string) => logic.byNode[graph.byScreen[k]], [logic.byNode, graph])
  const goNode = (id: string) => {
    const at = graph.nodes.find((n) => n.id === id)?.at[0]
    if (at) goScreen(screenKey(at.flow, at.screen))
  }

  const fit = useCallback(
    (keys?: string[]) => {
      const world = worldRef.current
      if (!world) return
      const els = [...world.querySelectorAll<HTMLElement>("[data-fit]")].filter((el) => !keys || keys.includes(el.dataset.fit!))
      if (!els.length) return
      // Measure against the world element as it is on screen, not the view state: with fits in quick succession
      // the state can be ahead of what has rendered, and mixing the two puts the frame far off screen.
      const wr = world.getBoundingClientRect()
      const scale = wr.width / (world.offsetWidth || 1) || 1
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const el of els) {
        const r = el.getBoundingClientRect()
        x0 = Math.min(x0, (r.left - wr.left) / scale)
        y0 = Math.min(y0, (r.top - wr.top) / scale - 80)
        x1 = Math.max(x1, (r.right - wr.left) / scale)
        y1 = Math.max(y1, (r.bottom - wr.top) / scale)
      }
      setViewState(() => {
        const left = sidebarOpen ? SIDEBAR : 0
        const vw = window.innerWidth - left - (keys && !keys[0].startsWith("flow:") ? 400 : 0)
        const vh = window.innerHeight
        const flowRow = keys?.length === 1 && keys[0].startsWith("flow:")
        // A whole flow rarely fits at a readable size: show its start, and let the user pan along it.
        const z = clampZ(Math.max(Math.min((vw - 120) / (x1 - x0), (vh - 190) / (y1 - y0), keys ? 0.9 : 0.6), flowRow ? 0.26 : 0))
        const wide = (x1 - x0) * z > vw - 80
        const top = canvasTop() + 30
        return { z, x: wide ? left + 60 - x0 * z : left + (vw - (x1 - x0) * z) / 2 - x0 * z, y: top + Math.max(0, (vh - top - (y1 - y0) * z) / 2) - y0 * z }
      })
    },
    [sidebarOpen],
  )
  // Open on the first flow at a readable size (or on the screen another canvas asked for).
  useEffect(() => {
    const t = setTimeout(() => (focusScreen ? fit([focusScreen]) : fit([`flow:${flows[0]?.id}`])), 120)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vpId])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName)) return
      const c = [window.innerWidth / 2, window.innerHeight / 2] as const
      if (e.shiftKey && e.code === "Digit1") fit()
      else if (e.key === "Escape") setSelected(null)
      else if (e.key === "=" || e.key === "+") setView((v) => zoomAt(v, 1.2, ...c))
      else if (e.key === "-") setView((v) => zoomAt(v, 1 / 1.2, ...c))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [fit, setView])

  const open = (name: string) => entries[name] && openEntry(entries[name].id)
  const goScreen = (k: string) => (setSelected(k), setTimeout(() => fit([k]), 30))
  const selNow = selected ? flows.flatMap((f) => f.screens.map((s) => ({ k: screenKey(f.id, s.id), title: s.title }))).find((x) => x.k === selected) : undefined
  const openEntry = (id: string, tab?: "checks" | "actions") => openOnComponents(id, tab, selNow ? { key: selNow.k, title: selNow.title } : undefined)
  const sel = selected ? flows.flatMap((f) => f.screens.map((s) => ({ f, s }))).find((x) => screenKey(x.f.id, x.s.id) === selected) : undefined
  const total = flows.reduce((n, f) => n + f.screens.length, 0)

  return (
    <div className="relative h-full w-full">
      <Canvas view={view} setView={setView} worldRef={worldRef} onBackgroundClick={() => setSelected(null)}>
        <div className="flex flex-col gap-72 p-10" style={{ width: "max-content" }}>
          <header data-fit="__header" className="max-w-6xl">
            <div className="text-muted-foreground text-3xl font-medium">{manifest.name}</div>
            <h1 className="mt-2 text-8xl font-semibold tracking-tight">User flows</h1>
            <p className="text-muted-foreground mt-5 text-4xl">
              {flows.length} flows, {total} screens. Each screen is the real app, reached by pressing the controls on the arrows. Select a screen and click anything in it to find its component.
            </p>
          </header>
          {flows.map((f, i) => (
            <FlowRow
              key={`${f.id}-${vpId}-${fixes}`}
              fixes={fixes}
              index={i + 1}
              flow={f}
              {...{ project, vp, theme, zoom: view.z, selected, showA11y, showLogic: checks.logic, offsets: moves.offsets, drag, overlapOf: (k: string) => overlapping.get(k)?.map(titleOfKey), states: shownStates, report, pinned, entries, open, priorities, logicOf }}
              onSelect={setSelected}
              onFocus={(k) => fit([k])}
              onLocated={(k, d) => (d.open && d.chain[0] && entries[d.chain[0].name] ? open(d.chain[0].name) : setPinned({ key: k, chain: d.chain, label: d.label }))}
              goScreen={goScreen}
            />
          ))}
          {!!notMapped.length && (
            <section className="max-w-5xl">
              <h2 className="text-5xl font-semibold tracking-tight">Not mapped yet · {notMapped.length}</h2>
              <p className="text-zinc-600 dark:text-zinc-300 mt-3 text-3xl">Places where the code moves the user that no flow above cites. Some are other ways into a mapped screen; some are flows still to trace.</p>
              <ul className="mt-8 grid grid-cols-2 gap-x-12 gap-y-3 font-mono text-2xl">
                {notMapped.map((n, i) => (
                  // one line can move the user more than one way (two links on line 56)
                  <li key={`${n.file}:${n.line}:${n.call}:${i}`}>
                    <span className="font-semibold">{n.call}</span> <span className="text-muted-foreground">in {n.inside ?? "?"} · {n.file.split("/").pop()}:{n.line}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </Canvas>

      <MovedBar moved={Object.keys(moves.offsets).length} overlapping={overlapping.size} onReset={moves.reset} left={sidebarOpen ? 284 : 12} />
      <AnimatePresence>{sidebarOpen && <Sidebar key="sidebar" current={manifest.id} canvas="flows" setCanvas={setCanvas} {...repo} />}</AnimatePresence>

      <div ref={toolbar} className="pointer-events-none absolute top-3 right-3 z-10 flex flex-wrap items-start justify-between gap-2 transition-[left] duration-200" style={{ left: sidebarOpen ? 284 : 12 }}>
        <div className="bg-background/90 pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur">
          <SidebarToggle open={sidebarOpen} onToggle={() => (localStorage.setItem("motioncn:sidebar", String(!sidebarOpen)), setSidebarOpen(!sidebarOpen))} />
          <CanvasSwitch project={project} current="flows" set={setCanvas} />
          <span className="bg-border mx-1 h-6 w-px" />
          <select aria-label="Jump to a flow" value="" onChange={(e) => (setSelected(null), fit([`flow:${e.target.value}`]))} className="hover:bg-accent h-8 max-w-56 min-w-0 rounded-md bg-transparent px-1.5 text-sm font-medium outline-none">
            <option value="" disabled>Jump to a flow…</option>
            {flows.map((f, i) => (
              <option key={f.id} value={f.id}>{i + 1}. {f.title}</option>
            ))}
          </select>
          <LogicMenu logic={logic} graph={graph} onGo={goNode} hint="Screens are checked once they load: scroll along the flows to check more." />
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
      <ZoomWidget zoom={view.z} zoomOut={() => setView((v) => zoomAt(v, 1 / 1.2, innerWidth / 2, innerHeight / 2))} zoomIn={() => setView((v) => zoomAt(v, 1.2, innerWidth / 2, innerHeight / 2))} fit={() => fit()} fitLabel="Fit all flows (Shift+1)" left={sidebarOpen ? 284 : 12} />

      <AnimatePresence>
        {sel && (
          <ScreenPanel
            key="panel"
            shows={panelShows(checks)}
            project={project}
            flow={sel.f}
            screen={sel.s}
            state={shownStates[selected!] ?? {}}
            pinned={pinned?.key === selected ? pinned : null}
            logic={logic}
            logicFindings={logicOf(selected!)}
            entries={entries}
            uses={uses}
            onOpen={(e, tab) => openEntry(e.id, tab)}
            onClose={() => setSelected(null)}
            settle={(text, owner) => dispositions.set(selected!, text, { state: "checked", note: `Looked at on ${sel.s.title} (${vp.label})` }, owner)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function TB({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} aria-pressed={active} onClick={onClick} className={cn("flex size-8 items-center justify-center rounded-md transition-colors [&_svg]:size-4", active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
      {children}
    </button>
  )
}

/* ───────────────────────── one flow ───────────────────────── */

type RowProps = {
  /** Comma-separated draft keys swapped into the screens. */
  fixes: string
  project: Project
  flow: Flow
  index: number
  vp: Viewport
  theme: ProjectTheme
  zoom: number
  selected: string | null
  showA11y: boolean
  showLogic: boolean
  offsets: Record<string, Offset>
  drag: (k: string) => (e: React.PointerEvent) => void
  overlapOf: (k: string) => string[] | undefined
  states: Record<string, ScreenState>
  report: (k: string, s: ScreenState) => void
  pinned: Pinned | null
  entries: Record<string, Entry>
  open: (name: string) => void
  onSelect: (k: string) => void
  onFocus: (k: string) => void
  onLocated: (k: string, d: { chain: Located[]; label: string; open: boolean }) => void
  goScreen: (k: string) => void
  priorities: Record<string, { level: Priority; count: number }>
  logicOf: (k: string) => LogicFinding[] | undefined
}

function FlowRow({ fixes, project, flow, index, vp, theme, zoom, selected, showA11y, showLogic, offsets, drag, overlapOf, states, report, pinned, entries, open, onSelect, onFocus, onLocated, goScreen, priorities, logicOf }: RowProps) {
  return (
    <section data-fit={`flow:${flow.id}`}>
      <div className="mb-56">
        <div className="text-muted-foreground flex items-center gap-4 text-3xl font-medium tabular-nums">
          Flow {index} · {flow.screens.length} screens
          {project.setup?.flowsBy && (
            <span className={cn("rounded-xl px-3 py-1 text-2xl font-semibold", project.setup.flowsBy === "ai" ? "bg-fuchsia-500/10 text-fuchsia-700" : "bg-zinc-200/70 text-zinc-700")} title={project.setup.flowsBy === "ai" ? "Traced by AI (Claude) during onboarding, then driven and checked by the canvas" : "Read from the links in the code (no AI), then driven and checked by the canvas"}>
              {project.setup.flowsBy === "ai" ? "Traced by AI" : "From the code"}
            </span>
          )}
        </div>
        <h2 className="mt-1 text-7xl font-semibold tracking-tight">{flow.title}</h2>
        <p className="text-muted-foreground mt-3 max-w-5xl text-3xl">{flow.goal}</p>
      </div>
      <div className="flex items-start">
        {flow.screens.map((s, i) => {
          const k = screenKey(flow.id, s.id)
          const exits = (flow.exits ?? []).filter((x) => x.from === s.id)
          const stale = viaState(project, s.via) === "changed"
          return (
            <div key={s.id} className="flex items-start">
              {i > 0 && (
                <div className="flex shrink-0 flex-col items-center px-3" style={{ width: ARROW, marginTop: Math.min(vp.h * 0.36, 300) }}>
                  <span className={cn("mb-3 text-center text-[22px] leading-tight font-medium", stale && "text-red-600")}>{s.action}</span>
                  <svg width={ARROW - 24} height="24" viewBox={`0 0 ${ARROW - 24} 24`} aria-hidden>
                    <path d={`M2 12 H${ARROW - 34}`} stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" className={stale ? "text-red-500" : "text-zinc-400"} strokeDasharray={stale ? "8 8" : undefined} />
                    <path d={`M${ARROW - 46} 3 L${ARROW - 30} 12 L${ARROW - 46} 21`} stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" className={stale ? "text-red-500" : "text-zinc-400"} />
                  </svg>
                  {s.via && <span className="text-muted-foreground mt-3 text-center font-mono text-[15px] leading-tight break-all">{s.via.call}</span>}
                  {stale && <span className="mt-2 rounded-full bg-red-500/15 px-2.5 py-1 text-center text-[15px] font-semibold text-red-700">Changed in the repo: trace again</span>}
                </div>
              )}
              <div>
                <ScreenFrame
                  {...{ project, vp, theme, zoom, showA11y, fixes }}
                  frameKey={k}
                  title={s.title}
                  label={`${flow.title}: ${s.title}`}
                  base={s.base}
                  drive={s.drive}
                  component={s.component}
                  step={i + 1}
                  chips={<><PriorityChip p={priorities[k]} />{showLogic && <LogicChip findings={logicOf(k)} />}</>}
                  selected={selected === k}
                  offset={offsets[k]}
                  onDrag={drag(k)}
                  overlap={overlapOf(k)}
                  state={states[k] ?? {}}
                  report={(st) => report(k, st)}
                  pinned={pinned?.key === k ? pinned : null}
                  entries={entries}
                  open={open}
                  onSelect={() => onSelect(k)}
                  onFocus={() => onFocus(k)}
                  onLocated={(d) => onLocated(k, d)}
                />
                {!!exits.length && (
                  <ul className="mt-5 space-y-2" style={{ width: vp.w }}>
                    {exits.map((x) => (
                      <li key={x.label} className="flex items-start gap-2 text-[19px] leading-snug">
                        <CornerDownRight className="text-muted-foreground mt-1 size-5 shrink-0" />
                        <span>
                          <span className="font-medium">{x.label}</span> <span className="text-muted-foreground">→</span>{" "}
                          {x.toScreen ? (
                            <button onPointerDown={(e) => e.stopPropagation()} onClick={() => goScreen(x.toScreen!)} className="text-sky-700 underline underline-offset-4">
                              {x.to}
                            </button>
                          ) : (
                            <span className="text-muted-foreground">{x.to}</span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/* ───────────────────────── panel for the selected screen ───────────────────────── */

function ScreenPanel({ shows, project, flow, screen, state, pinned, logic, logicFindings, entries, uses, onOpen, onClose, settle }: { shows: ChecksShown; project: Project; flow: Flow; screen: FlowScreen; state: ScreenState; pinned: Pinned | null; logic: FlowLogic; logicFindings?: LogicFinding[]; entries: Record<string, Entry>; uses: (n: string) => number; onOpen: (e: Entry, tab?: "checks" | "actions") => void; onClose: () => void; settle: (findingText: string, owner?: string) => void }) {
  const comp = project.scan.components.find((c) => c.name === screen.component)
  const path = flow.screens.slice(0, flow.screens.findIndex((s) => s.id === screen.id) + 1)
  const h = "mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase"
  return (
    <motion.aside initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }} transition={{ duration: 0.2 }} style={{ top: "var(--canvas-top, 64px)" }} className="bg-background absolute right-3 bottom-3 z-10 flex w-[400px] max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-[45dvh]! max-sm:w-auto max-sm:rounded-b-none flex-col overflow-hidden rounded-xl border shadow-lg" aria-label={`${screen.title} details`}>
      <header className="flex items-start gap-2 border-b p-4">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">{flow.title}</p>
          <h2 className="text-base font-semibold">{screen.title}</h2>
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
        {pinned && !!pinned.chain.length && (
          <section>
            <h3 className={h}>You clicked</h3>
            <p className="text-[13px]">{pinned.label}</p>
            <ol className="mt-2 space-y-1">
              {pinned.chain.map((c, i) => (
                <li key={`${c.name}${i}`} className="flex items-center gap-2 text-[13px]" style={{ paddingLeft: Math.min(i, 5) * 10 }}>
                  <span className="text-muted-foreground text-[12px]">{i === 0 ? "is" : "in"}</span>
                  <span className="font-medium">{c.name}</span>
                  <span className="text-muted-foreground text-[12px]">{c.library ? "library" : c.file.split("/").pop()}</span>
                  {entries[c.name] && (
                    <button onClick={() => onOpen(entries[c.name])} className="ml-auto flex items-center gap-0.5 text-[12px] font-medium text-sky-700 hover:underline">
                      Open <ArrowUpRight className="size-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
        {shows.logic && <LogicSection findings={logicFindings} logic={logic} live={!!state.controls} />}
        {shows.components && <ScreenChecks state={state} component={screen.component} entries={entries} uses={uses} onOpen={onOpen} settle={settle} />}
        <section>
          <h3 className={h}>How the user gets here</h3>
          <ol className="space-y-2">
            {path.map((s, i) => (
              <li key={s.id} className="flex gap-2 text-[13px] leading-snug">
                <span className="text-muted-foreground w-4 shrink-0 tabular-nums">{i + 1}</span>
                <span>
                  {i === 0 ? <>Starts on <span className="font-medium">{s.title}</span></> : <>{s.action} → <span className="font-medium">{s.title}</span></>}
                  {s.via && (
                    <span className={cn("block font-mono text-[12px]", viaState(project, s.via) === "changed" ? "text-red-600" : "text-muted-foreground")}>
                      {s.via.call} · {s.via.file.split("/").pop()}
                      {viaState(project, s.via) === "changed" && " · no longer in the repo"}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
          {state.driven && !state.driven.ok && <p className="mt-2 text-[12.5px] text-red-600">The canvas pressed {state.driven.done} of {screen.drive.length} controls, then found no “{state.driven.wanted}”. The app probably changed: trace this flow again.</p>}
          {screen.note && <p className="text-muted-foreground mt-2 text-[12px] leading-snug">{screen.note}</p>}
        </section>
      </div>
    </motion.aside>
  )
}
