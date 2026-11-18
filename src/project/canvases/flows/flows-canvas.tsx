/**
 * The User flows canvas: every flow as a row of live screens joined by arrows, one flow under the other.
 * Select a screen and point at anything in it to see which component it is; click to pin the trail,
 * double-click to open that component on the Components canvas.
 */
import { setUrlParams } from "../../shell/url-state"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Wand2, ArrowUpRight, CornerDownRight, Flag, FileCode2, Monitor, Smartphone, Tablet, X } from "lucide-react"
import { Canvas, useViewStore, zoomAt } from "@/canvas/canvas"
import { MovedBar, startDrag, useOffsets, useOverlaps, type Offset } from "@/canvas/move"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { VIEWPORTS, type Entry, type Located, type Page, type ProjectTheme, type Viewport } from "../../model/types"
import { entriesByComponent, screenKey, untraced, viaState, type Flow, type FlowScreen } from "./flows"
import { ChecksSwitch, panelShows, useChecksShown, type ChecksShown } from "./checks-switch"
import { ZoomWidget } from "../../shell/zoom-widget"
import { type CanvasId } from "../../shell/canvas-switch"
import { ScreenChecks, ScreenFrame, useApprovedFixes, useScreenStates, type Pinned, type ScreenState } from "../../frames/screen-frame"
import { canvasTop, useToolbarHeight } from "../../shell/project-toolbar"
import { useAudit } from "../audit/audit-data"
import { nodePriorities, type Priority } from "../audit/audit"
import { screenGraph } from "../map/map"
import { PriorityChip } from "../audit/audit-canvas"
import { LogicChip, LogicMenu, LogicSection, useFlowLogic, type FlowLogic } from "./logic-panel"
import type { LogicFinding } from "./flow-logic"
import type { ScreenControls } from "../../model/types"
import { storageKey } from "@/lib/storage"
import { CanvasShell, CanvasNav, ToolbarRow, ToolbarGroup, ToolbarDivider, ToolbarToggle, ViewportSwitch, useSidebarOpen } from "../../shell/chrome"
import { CHROME_GAP, SIDEBAR_WIDTH } from "../../shell/layout"
import { sparks } from "@/canvas/sparks"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toSelect, fromSelect } from "@/lib/select"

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
  const key = storageKey("project", manifest.id)
  const worldRef = useRef<HTMLDivElement>(null)
  // where the canvas is looking is not state of this page: panning and zooming must not render it again (canvas.tsx)
  const view = useViewStore({ x: 320, y: 120, z: 0.3 })
  const setView = view.set
  const setViewState = view.set
  const [themeId, setThemeId] = useState(() => localStorage.getItem(`${key}:theme`)?.replace(/"/g, "") ?? manifest.themes[0].id)
  const theme = manifest.themes.find((t) => t.id === themeId) ?? manifest.themes[0]
  const [vpId, setVpId] = useState<Viewport["id"]>("phone")
  const vp = VIEWPORTS.find((v) => v.id === vpId)!
  // screens moved by hand, and which end up on top of another
  const moves = useOffsets(`${project.manifest.id}:flows`)
  const overlapping = useOverlaps(worldRef, `${JSON.stringify(moves.offsets)}|${vpId}`)
  const drag = (k: string) => (e: React.PointerEvent) => startDrag(e, view.get().z, moves.offsets[k], (o) => moves.set(k, o), moves.commit)
  const titleOfKey = (k: string) => {
    const [fid, sid] = k.split("/")
    const f = project.flows.find((x) => x.id === fid)
    const sc = f?.screens.find((x) => x.id === sid)
    return sc ? `${sc.title} (${f!.title})` : k
  }
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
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
  const toolbar = useToolbarHeight()
  // Fixes made on the Components canvas (draft code) are swapped into every screen here.
  const { approved, withFixes, setWithFixes, fixes, loaded: fixesLoaded } = useApprovedFixes(project, pages)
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
        const left = sidebarOpen ? SIDEBAR_WIDTH + CHROME_GAP : 0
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
  const goNode = (id: string) => {
    const at = graph.nodes.find((n) => n.id === id)?.at[0]
    if (at) goScreen(screenKey(at.flow, at.screen))
  }
  const selNow = selected ? flows.flatMap((f) => f.screens.map((s) => ({ k: screenKey(f.id, s.id), title: s.title }))).find((x) => x.k === selected) : undefined
  const openEntry = (id: string, tab?: "checks" | "actions") => openOnComponents(id, tab, selNow ? { key: selNow.k, title: selNow.title } : undefined)
  const sel = selected ? flows.flatMap((f) => f.screens.map((s) => ({ f, s }))).find((x) => screenKey(x.f.id, x.s.id) === selected) : undefined
  const total = flows.reduce((n, f) => n + f.screens.length, 0)

  return (
    <CanvasShell project={project} canvas="flows" setCanvas={setCanvas} sidebarOpen={sidebarOpen}>
      <Canvas view={view} worldRef={worldRef} onBackgroundClick={() => setSelected(null)}>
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
              fixesLoaded={fixesLoaded}
              index={i + 1}
              flow={f}
              {...{ project, vp, theme, selected, showA11y, showLogic: checks.logic, offsets: moves.offsets, drag, overlapOf: (k: string) => overlapping.get(k)?.map(titleOfKey), states: shownStates, report, pinned, entries, open, priorities, logicOf }}
              onSelect={(k: string | null) => (k && k !== selected && sparks(), setSelected(k))}
              onFocus={(k) => fit([k])}
              onLocated={(k, d) => (d.open && d.chain[0] && entries[d.chain[0].name] ? open(d.chain[0].name) : setPinned({ key: k, chain: d.chain, label: d.label }))}
              goScreen={goScreen}
            />
          ))}
          {!!notMapped.length && (
            <section className="max-w-5xl">
              <h2 className="text-5xl font-semibold tracking-tight">Not mapped yet · {notMapped.length}</h2>
              <p className="text-muted-foreground mt-3 text-3xl">Places where the code moves the user that no flow above cites. Some are other ways into a mapped screen; some are flows still to trace.</p>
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

      <MovedBar moved={Object.keys(moves.offsets).length} overlapping={overlapping.size} onReset={moves.reset} />
      <ToolbarRow ref={toolbar}>
        <ToolbarGroup>
          <CanvasNav project={project} current="flows" setCanvas={setCanvas} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
          <ToolbarDivider />
          <Select value="" onValueChange={(v) => (setSelected(null), fit([`flow:${fromSelect(v)}`]))}>
            <SelectTrigger variant="ghost" size="sm" aria-label="Jump to a flow" className="max-w-56 min-w-0 text-sm">
              <SelectValue placeholder="Jump to a flow…" />
            </SelectTrigger>
            <SelectContent>
              
              {flows.map((f, i) => (
                <SelectItem key={f.id} value={String(f.id)}>{i + 1}. {f.title}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <LogicMenu logic={logic} graph={graph} onGo={goNode} hint="Screens are checked once they load: scroll along the flows to check more." />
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
      <ZoomWidget view={view} fit={() => fit()} fitLabel="Fit all flows (Shift+1)" />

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
    </CanvasShell>
  )
}


/* ───────────────────────── one flow ───────────────────────── */

type RowProps = {
  /** Comma-separated draft keys swapped into the screens. */
  fixes: string
  /** The fixes have been listed: screens load only then. */
  fixesLoaded: boolean
  project: Project
  flow: Flow
  index: number
  vp: Viewport
  theme: ProjectTheme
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

function FlowRow({ fixes, fixesLoaded, project, flow, index, vp, theme, selected, showA11y, showLogic, offsets, drag, overlapOf, states, report, pinned, entries, open, onSelect, onFocus, onLocated, goScreen, priorities, logicOf }: RowProps) {
  return (
    <section data-fit={`flow:${flow.id}`}>
      <div className="mb-56">
        <div className="text-muted-foreground flex items-center gap-4 text-3xl font-medium tabular-nums">
          Flow {index} · {flow.screens.length} screens
          {project.setup?.flowsBy && (
            <span className={cn("rounded-xl px-3 py-1 text-2xl font-semibold", project.setup.flowsBy === "ai" ? "bg-primary/10 text-primary" : "bg-muted/70 text-foreground")} title={project.setup.flowsBy === "ai" ? "Traced by AI (Claude) during onboarding, then driven and checked by the canvas" : "Read from the links in the code (no AI), then driven and checked by the canvas"}>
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
                  <span className={cn("mb-3 text-center text-2xl leading-tight font-medium", stale && "text-danger")}>{s.action}</span>
                  <svg width={ARROW - 24} height="24" viewBox={`0 0 ${ARROW - 24} 24`} aria-hidden>
                    <path d={`M2 12 H${ARROW - 34}`} stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" className={stale ? "text-danger" : "text-muted-foreground"} strokeDasharray={stale ? "8 8" : undefined} />
                    <path d={`M${ARROW - 46} 3 L${ARROW - 30} 12 L${ARROW - 46} 21`} stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" className={stale ? "text-danger" : "text-muted-foreground"} />
                  </svg>
                  {s.via && <span className="text-muted-foreground mt-3 text-center font-mono text-md leading-tight break-all">{s.via.call}</span>}
                  {stale && <span className="mt-2 rounded-full bg-danger/10 px-2.5 py-1 text-center text-md font-semibold text-danger">Changed in the repo: trace again</span>}
                </div>
              )}
              <div>
                <ScreenFrame
                  {...{ project, vp, theme, showA11y, fixes }}
                  canMount={fixesLoaded}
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
                      <li key={x.label} className="flex items-start gap-2 text-xl leading-snug">
                        <CornerDownRight className="text-muted-foreground mt-1 size-5 shrink-0" />
                        <span>
                          <span className="font-medium">{x.label}</span> <span className="text-muted-foreground">→</span>{" "}
                          {x.toScreen ? (
                            <Button variant="link" size="inline" onPointerDown={(e) => e.stopPropagation()} onClick={() => goScreen(x.toScreen!)}>
                              {x.to}
                            </Button>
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
  const h = "mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase"
  return (
    <motion.aside initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }} transition={{ duration: 0.2 }} className="top-canvas bg-background absolute right-3 bottom-3 z-10 flex w-100 max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-[45dvh]! max-sm:w-auto max-sm:rounded-b-none flex-col overflow-hidden rounded-xl border shadow-lg" aria-label={`${screen.title} details`}>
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
        <Button variant="quiet" size="icon-sm" onClick={onClose} aria-label="Close details">
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        {pinned && !!pinned.chain.length && (
          <section>
            <h3 className={h}>You clicked</h3>
            <p className="text-ui">{pinned.label}</p>
            <ol className="mt-2 space-y-1">
              {pinned.chain.map((c, i) => (
                <li key={`${c.name}${i}`} className="flex items-center gap-2 text-ui" style={{ paddingLeft: Math.min(i, 5) * 10 }}>
                  <span className="text-muted-foreground text-xs">{i === 0 ? "is" : "in"}</span>
                  <span className="font-medium">{c.name}</span>
                  <span className="text-muted-foreground text-xs">{c.library ? "library" : c.file.split("/").pop()}</span>
                  {entries[c.name] && (
                    <Button variant="link" size="inline" onClick={() => onOpen(entries[c.name])} className="ml-auto gap-0.5 text-xs">
                      Open <ArrowUpRight className="size-3.5" />
                    </Button>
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
      </div>
    </motion.aside>
  )
}
