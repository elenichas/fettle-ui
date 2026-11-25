/**
 * What Journeys draws on the canvas between and around the screens:
 *   - JourneyLines: every arrow as one coloured strand per journey that takes it (journey-graphics.ts). The journey in
 *     focus runs (dashes moving the way the user goes) and a dot travels the followed journey. The running part is a
 *     small layer of its own, sized to it, so it repaints only itself (not the screens), and it holds still while the
 *     view moves;
 *   - JourneyMarkers: where each journey starts and reaches its goal, and each screen's two lights (the way back on its
 *     left, the way on on its right), a fixed size on screen whatever the zoom;
 *   - JourneyKey: every journey in its colour and number (hover lights one up, click follows it), and what the lights
 *     mean.
 * Every journey carries its number next to its colour, so colour is never the only cue.
 */
import { useEffect, useMemo, useRef } from "react"
import { Check, ChevronDown, Flag, GitFork, Play, X } from "lucide-react"
import { useViewValue, type ViewStore } from "@/canvas/canvas"
import { cn } from "@/lib/utils"
import type { Flow } from "../flows/flows"
import type { MapEdge } from "../map/map"
import type { Box, Layout } from "../map/map-layout"
import { labelScale } from "../../frames/screen-frame"
import { flowColour, strands, type Signal, type SignalTone, type Signals, type Strand } from "./journey-graphics"
import { useHoverValue, type Hover, type HoverStore } from "./hover"

/** How a strand is drawn: in focus (running), as usual, or faded behind what is in focus. */
export type Emphasis = "lit" | "normal" | "dim"

const RUN_CSS = `
@keyframes journey-run { to { stroke-dashoffset: var(--run) } }
@keyframes journey-ping { 0% { transform: scale(1); opacity: .7 } 100% { transform: scale(2.2); opacity: 0 } }
.journey-run { animation: journey-run 0.9s steps(18) infinite }
.journey-still .journey-run { animation-play-state: paused }
.journey-ping { animation: journey-ping 1.4s ease-out infinite; transform-origin: center; transform-box: fill-box }
@media (prefers-reduced-motion: reduce) { .journey-run, .journey-ping { animation: none } .journey-traveller { display: none } }
`
const FOCUS_RING = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"

/** A journey's number in a ring of its colour: the second cue beside the colour. */
function JourneyBadge({ n, colour, className }: { n: number; colour: string; className?: string }) {
  return (
    <span className={cn("bg-card text-foreground grid size-4.5 shrink-0 place-items-center rounded-full border-2 text-2xs leading-none font-bold tabular-nums", className)} style={{ borderColor: colour }} aria-hidden>
      {n}
    </span>
  )
}

type LinesProps = {
  edges: Layout["edges"]
  view: ViewStore
  flows: Flow[]
  hover: HoverStore
  /** How each strand is drawn, given what the pointer is over. */
  emphasisOf: (h: Hover) => (e: MapEdge, flow: string) => Emphasis
  /** The followed journey's route (flowRoute), for the travelling dot, and its colour. */
  route?: { d: string; colour: string; steps: number } | null
  /** Arrows into a screen the canvas could not press its way to: drawn red and running, like a pointer at an issue. */
  broken?: (e: MapEdge) => boolean
  /** What Play proved, by laid arrow id: pressed through (a tick), or stopped at (red, running). */
  played?: Record<string, "played" | "stopped">
  gapX: number
}

export function JourneyLines({ edges, view, flows, hover, emphasisOf, route, broken: unreached, played = {}, gapX }: LinesProps) {
  const broken = (e: MapEdge) => !!unreached?.(e) || played[e.id] === "stopped"
  // the lines' weight follows the zoom: they read it themselves, so zooming draws the lines again and nothing else
  const zoom = useViewValue(view, (v) => v.z)
  const h = useHoverValue(hover, (x) => x)
  const emphasis = emphasisOf(h)
  const k = labelScale(zoom)
  const w = Math.max(3, 2.6 / zoom)
  const gap = w * 1.7
  const order = useMemo(() => flows.map((f) => f.id), [flows])
  const colourOf = (id: string) => flowColour(Math.max(0, order.indexOf(id)))
  const laid = useMemo(() => edges.map((l) => ({ l, strands: strands(l, order, gap) })), [edges, order, gap])
  // what runs: the strands in focus, and arrows into a screen that could not be reached
  const running: Array<{ s: Strand; cut: boolean }> = []
  for (const { l, strands: ss } of laid) {
    const cut = broken(l.edge)
    for (const s of ss) if (cut || (emphasis(l.edge, s.flow) === "lit" && l.edge.state !== "changed")) running.push({ s, cut })
  }
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height="100%" aria-hidden>
        <style>{RUN_CSS}</style>
        <Arrowheads flows={flows} />
        {/* a halo under every strand first, so where lines cross the one on top reads as on top */}
        {laid.map(({ l, strands: ss }) =>
          ss.map((s) => (emphasis(l.edge, s.flow) === "dim" ? null : <path key={`h:${l.edge.id}:${s.flow}`} d={s.d} fill="none" stroke="var(--canvas)" strokeWidth={w + gap * 0.8} strokeLinecap="round" />)),
        )}
        {laid.map(({ l, strands: ss }) =>
          ss.map((s) => {
            const e = emphasis(l.edge, s.flow)
            const changed = l.edge.state === "changed" || broken(l.edge)
            const i = order.indexOf(s.flow)
            return (
              <path
                key={`${l.edge.id}:${s.flow}`}
                d={s.d}
                fill="none"
                stroke={changed ? "var(--danger)" : colourOf(s.flow)}
                strokeWidth={e === "lit" ? w * 1.35 : w}
                strokeLinecap="round"
                strokeDasharray={changed ? `${w * 3} ${w * 2.5}` : undefined}
                markerEnd={`url(#journey-arrow-${changed ? flows.length : Math.max(0, i)})`}
                opacity={e === "dim" ? 0.13 : 1}
              />
            )
          }),
        )}
      </svg>
      <RunLayer running={running} route={route} view={view} w={w} />
      {/* zoomed out, the labels are unreadable and tangle: only the arrows in focus keep theirs */}
      {laid
        .filter(({ l }) => zoom >= 0.3 || !!played[l.edge.id] || l.edge.flows.some((f) => emphasis(l.edge, f) === "lit"))
        .map(({ l }) => {
          const dim = l.edge.flows.every((f) => emphasis(l.edge, f) === "dim")
          const proof = played[l.edge.id]
          const cut = !!unreached?.(l.edge)
          return (
            <div
              key={l.edge.id}
              className={cn("pointer-events-none absolute flex w-max -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border bg-card/95 py-1 pr-2.5 pl-1 text-ui leading-tight shadow-sm", (l.edge.state === "changed" || cut || proof === "stopped") && "border-danger/40 text-danger", dim && "opacity-20")}
              style={{ left: l.label.x, top: l.label.y, maxWidth: (gapX - 60) / k, transform: `scale(${k})` }}
              title={l.edge.vias.map((v) => `${v.call} · ${v.file}`).join("\n")}
            >
              <span className="flex shrink-0 -space-x-1">
                {[...l.edge.flows].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((f) => (
                  <JourneyBadge key={f} n={order.indexOf(f) + 1} colour={colourOf(f)} />
                ))}
              </span>
              <span className="font-medium">{l.edge.action || "Next"}</span>
              {proof === "played" && (
                <span className="bg-success text-on-status grid size-4.5 shrink-0 place-items-center rounded-full" title="Play pressed through here" aria-label="played">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              )}
              {proof === "stopped" && <span className="bg-danger text-on-status rounded-full px-1.5 text-xs font-semibold">Play stopped here</span>}
              {l.edge.state === "changed" && <span className="text-xs font-semibold">· changed in the repo: trace again</span>}
              {cut && l.edge.state !== "changed" && <span className="text-xs font-semibold">· the canvas could not get through here</span>}
            </div>
          )
        })}
    </>
  )
}

function Arrowheads({ flows }: { flows: Flow[] }) {
  return (
    <defs>
      {[...flows.map((_, i) => flowColour(i)), "var(--danger)"].map((c, i) => (
        <marker key={i} id={`journey-arrow-${i}`} viewBox="0 0 12 12" refX="9" refY="6" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
          <path d="M1.5 1.5 L10 6 L1.5 10.5 Z" fill={c} stroke={c} strokeWidth="1.5" strokeLinejoin="round" />
        </marker>
      ))}
    </defs>
  )
}

/**
 * The moving part, in a layer of its own the size of what moves: a dash animation repaints its whole layer every
 * frame, and on the lines' layer that was the whole canvas, the live screens included. It holds still while the view
 * pans or zooms (the canvas is busy then), and the dashes step at about 20 frames a second.
 */
function RunLayer({ running, route, view, w }: { running: Array<{ s: Strand; cut: boolean }>; route?: LinesProps["route"]; view: ViewStore; w: number }) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    let t = 0
    const off = view.subscribe(() => {
      const el = ref.current
      if (!el) return
      if (!el.classList.contains("journey-still")) (el.classList.add("journey-still"), el.pauseAnimations())
      clearTimeout(t)
      t = window.setTimeout(() => (el.classList.remove("journey-still"), el.unpauseAnimations()), 180)
    })
    return () => (off(), clearTimeout(t))
  }, [view])
  if (!running.length && !route) return null
  const pts = running.flatMap(({ s }) => [s.from, s.to, s.c1, s.c2])
  // the route's own points, for the dot (it follows the strands; a margin covers its glow)
  if (route) for (const m of route.d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)) pts.push({ x: +m[1], y: +m[2] })
  const pad = w * 4
  const x0 = Math.min(...pts.map((p) => p.x)) - pad
  const y0 = Math.min(...pts.map((p) => p.y)) - pad
  const x1 = Math.max(...pts.map((p) => p.x)) + pad
  const y1 = Math.max(...pts.map((p) => p.y)) + pad
  const dash = w * 1.4
  const space = w * 2.6
  const dur = route ? `${Math.max(4, route.steps * 1.4)}s` : "0s"
  return (
    <svg ref={ref} className="pointer-events-none absolute overflow-visible" style={{ left: x0, top: y0, width: x1 - x0, height: y1 - y0, willChange: "transform" }} viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} aria-hidden>
      {running.map(({ s, cut }, i) =>
        cut ? (
          <path key={i} d={s.d} className="journey-run" fill="none" stroke="var(--danger)" strokeWidth={w * 1.2} strokeLinecap="round" strokeDasharray={`${w * 0.4} ${w * 2.2}`} style={{ ["--run" as string]: `${-w * 2.6}px` }} />
        ) : (
          <path key={i} d={s.d} className="journey-run" fill="none" stroke="var(--canvas)" strokeOpacity="0.85" strokeWidth={w * 0.55} strokeLinecap="round" strokeDasharray={`${dash} ${space}`} style={{ ["--run" as string]: `${-(dash + space)}px` }} />
        ),
      )}
      {route && (
        <g className="journey-traveller">
          <circle r={w * 2.6} fill={route.colour} opacity="0.25">
            <animateMotion dur={dur} repeatCount="indefinite" path={route.d} />
          </circle>
          <circle r={w * 1.3} fill={route.colour} stroke="var(--canvas)" strokeWidth={w * 0.5}>
            <animateMotion dur={dur} repeatCount="indefinite" path={route.d} />
          </circle>
        </g>
      )}
    </svg>
  )
}

/* ───────────────────────── starts, goals and lights ───────────────────────── */

/** Lights and markers keep one size on screen, whatever the zoom: readable and big enough to press. */
const ON_SCREEN = (px: number) => `scale(calc(${px} / var(--canvas-zoom, 1)))`

const TONE_CLASS: Record<SignalTone, string> = {
  issue: "bg-danger text-on-status border-danger",
  warn: "bg-warning text-on-status border-warning",
  ok: "bg-success text-on-status border-success",
  unchecked: "bg-card text-muted-foreground border-muted-foreground border-dashed",
}

/** One light: round, just outside the screen's top corner. Red ones ping. A screen that splits says how many ways. */
function Light({ s, x, y, side, ways, onPick }: { s: Signal; x: number; y: number; side: "back" | "on"; ways: number; onPick: () => void }) {
  const Icon = s.tone === "issue" ? X : s.tone === "ok" ? Check : null
  const what = side === "back" ? "Way back" : "Way on"
  const split = side === "on" && ways > 1
  const label = `${what}: ${s.label}${split && !/splits/.test(s.label) ? `; splits ${ways} ways` : ""}`
  return (
    <div
      className={cn("absolute z-[2] flex items-center gap-1", side === "back" && "flex-row-reverse")}
      style={{ left: x, top: y, transformOrigin: "0 0", transform: `${ON_SCREEN(1)} translate(${side === "back" ? "calc(-100% - 4px)" : "4px"}, -50%)` }}
    >
      <button type="button" data-no-drag onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), onPick())} className={cn("relative grid size-6 place-items-center rounded-full", FOCUS_RING)} title={label} aria-label={label}>
        {s.tone === "issue" && <span className="journey-ping bg-danger absolute inset-0 rounded-full" aria-hidden />}
        <span className={cn("relative grid size-6 place-items-center rounded-full border-2 text-xs font-bold shadow-sm", TONE_CLASS[s.tone])} aria-hidden>
          {Icon ? <Icon className="size-3.5" strokeWidth={3} /> : s.tone === "warn" ? "!" : null}
        </span>
      </button>
      {split && (
        <span className="bg-card text-foreground flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-2xs font-semibold shadow-sm" aria-hidden title={`Splits ${ways} ways`}>
          <GitFork className="size-3" /> {ways}
        </span>
      )}
    </div>
  )
}

type MarkersProps = {
  view: ViewStore
  boxes: Record<string, Box>
  flows: Flow[]
  /** Box key → the journeys that start there, and that end there. */
  starts: Map<string, string[]>
  goals: Map<string, string[]>
  signalsOf: (key: string) => Signals
  hover: HoverStore
  followed: string | null
  onFollow: (flow: string) => void
  onPick: (key: string, s: Signal, side: "back" | "on") => void
}

export function JourneyMarkers({ view, boxes, flows, starts, goals, signalsOf, hover, followed, onFollow, onPick }: MarkersProps) {
  const hovered = useHoverValue(hover, (h) => h.flow)
  // zoomed far out a marker is its icon and number: the title would cover the screens around it
  const compact = useViewValue(view, (v) => v.z < 0.25)
  const focus = hovered ?? followed
  const pill = (flow: string, kind: "start" | "goal") => {
    const i = flows.findIndex((f) => f.id === flow)
    return <Pill key={flow} n={i + 1} title={flows[i]?.title ?? flow} kind={kind} compact={compact} faded={!!focus && focus !== flow} onFollow={() => onFollow(flow)} onHover={(on) => hover.set({ flow: on ? flow : null })} />
  }
  return (
    <>
      {[...starts].map(([key, fs]) => {
        const b = boxes[key]
        if (!b) return null
        return (
          <div key={`start:${key}`} className="absolute flex flex-col items-end gap-1" style={{ left: b.x, top: b.y + b.h * 0.5, transformOrigin: "0 0", transform: `${ON_SCREEN(1)} translate(calc(-100% - 20px), -50%)` }}>
            {fs.map((f) => pill(f, "start"))}
          </div>
        )
      })}
      {[...goals].map(([key, fs]) => {
        const b = boxes[key]
        if (!b) return null
        return (
          <div key={`goal:${key}`} className="absolute flex flex-col items-start gap-1" style={{ left: b.x + b.w, top: b.y + b.h * 0.5, transformOrigin: "0 0", transform: `${ON_SCREEN(1)} translate(20px, -50%)` }}>
            {fs.map((f) => pill(f, "goal"))}
          </div>
        )
      })}
      {Object.entries(boxes).map(([key, b]) => {
        const s = signalsOf(key)
        const y = b.y + Math.min(b.h * 0.12, 120)
        // zoomed far out, only what needs a look keeps its light: green and grey pairs in every gap were noise
        const shows = (l: Signal | null) => !!l && (!compact || l.tone === "issue" || l.tone === "warn")
        return (
          <span key={`sig:${key}`}>
            {shows(s.back) && <Light s={s.back!} side="back" x={b.x} y={y} ways={0} onPick={() => onPick(key, s.back!, "back")} />}
            {shows(s.on) && <Light s={s.on!} side="on" x={b.x + b.w} y={y} ways={compact ? 0 : s.ways} onPick={() => onPick(key, s.on!, "on")} />}
          </span>
        )
      })}
    </>
  )
}

/** Where a journey starts or reaches its goal: its number, colour and title. Pressing it follows the journey. */
function Pill({ n, title, kind, compact, faded, onFollow, onHover }: { n: number; title: string; kind: "start" | "goal"; compact: boolean; faded: boolean; onFollow: () => void; onHover: (on: boolean) => void }) {
  const c = flowColour(n - 1)
  const name = `${kind === "start" ? "Start" : "Goal"} of journey ${n}, ${title}`
  return (
    <button
      type="button"
      data-no-drag
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => (e.stopPropagation(), onFollow())}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      className={cn("bg-card text-foreground flex max-w-72 items-center gap-1.5 rounded-full border-2 py-0.5 pr-2.5 pl-1 text-left text-xs font-semibold shadow-md transition-opacity", compact && "pr-1", faded && "opacity-40", FOCUS_RING)}
      style={{ borderColor: c }}
      title={`${name}. Press to follow it.`}
      aria-label={`${name}. Follow it`}
    >
      <JourneyBadge n={n} colour={c} />
      {kind === "start" ? <Play className="size-3 shrink-0 fill-current" style={{ color: c }} /> : <Flag className="size-3 shrink-0" style={{ color: c }} />}
      {!compact && (
        <span className="truncate">
          <span className="text-muted-foreground">{kind === "start" ? "Start" : "Goal"} · </span>
          {title}
        </span>
      )}
    </button>
  )
}

/* ───────────────────────── the key ───────────────────────── */

type KeyProps = {
  flows: Flow[]
  /** Issues and warnings on each journey's screens. */
  troubles: Record<string, { issues: number; warns: number }>
  followed: string | null
  hover: HoverStore
  onFollow: (flow: string | null) => void
  open: boolean
  setOpen: (open: boolean) => void
  forks: number
}

export function JourneyKey({ flows, troubles, followed, hover, onFollow, open, setOpen, forks }: KeyProps) {
  const hovered = useHoverValue(hover, (h) => h.flow)
  return (
    <section className="bg-background/95 left-chrome absolute bottom-16 z-10 w-72 rounded-xl border shadow-sm backdrop-blur transition-[left] duration-200 max-sm:right-3 max-sm:left-3! max-sm:max-h-[60dvh] max-sm:w-auto max-sm:overflow-y-auto" aria-label="Journeys key">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left", FOCUS_RING)}>
        <span className="text-2xs text-muted-foreground flex-1 font-semibold tracking-wider uppercase">Journeys · {flows.length}</span>
        <ChevronDown className={cn("text-muted-foreground size-3.5 transition-transform", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && (
        <>
          <ul className="max-h-64 overflow-y-auto px-1.5 pb-1">
            {flows.map((f, i) => {
              const t = troubles[f.id] ?? { issues: 0, warns: 0 }
              const on = followed === f.id
              const faded = (followed || hovered) && !on && hovered !== f.id
              const state = t.issues ? ", issues on its screens" : t.warns ? ", warnings on its screens" : ""
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => onFollow(on ? null : f.id)}
                    onPointerEnter={() => hover.set({ flow: f.id })}
                    onPointerLeave={() => hover.set({ flow: null })}
                    onFocus={() => hover.set({ flow: f.id })}
                    onBlur={() => hover.set({ flow: null })}
                    aria-pressed={on}
                    className={cn("hover:bg-accent flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left", on && "bg-accent", FOCUS_RING)}
                    title={on ? "Back to every journey" : "Follow this journey"}
                  >
                    <span className={cn("flex shrink-0 items-center gap-1 transition-opacity", faded && "opacity-30")} aria-hidden>
                      <JourneyBadge n={i + 1} colour={flowColour(i)} />
                      <svg width="20" height="10">
                        <line x1="1" y1="5" x2="19" y2="5" stroke={flowColour(i)} strokeWidth="4" strokeLinecap="round" />
                      </svg>
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ui">
                      {f.title}
                      <span className="sr-only">, journey {i + 1}, {f.screens.length} steps{state}</span>
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums" aria-hidden>{f.screens.length} steps</span>
                    {t.issues > 0 ? <X className="text-danger size-3.5 shrink-0" aria-hidden /> : t.warns > 0 ? <span className="text-warning w-3.5 shrink-0 text-center text-xs font-bold" aria-hidden>!</span> : <span className="w-3.5 shrink-0" />}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="text-muted-foreground grid grid-cols-2 gap-x-2 gap-y-1 border-t px-3 py-2 text-xs">
            <span className="text-2xs col-span-2 font-semibold tracking-wider uppercase">Lights: left way back, right way on</span>
            <KeyDot className="bg-success border-success" icon={<Check className="size-2.5" strokeWidth={3} />} label="Fine" />
            <KeyDot className="bg-danger border-danger" icon={<X className="size-2.5" strokeWidth={3} />} label="Stuck" />
            <KeyDot className="bg-warning border-warning" icon={<span className="text-2xs font-bold">!</span>} label="Needs a look" />
            <KeyDot className="bg-card border-muted-foreground border-dashed" label="Not checked yet" />
            <span className="flex items-center gap-1.5">
              <span className="bg-card text-foreground flex items-center gap-0.5 rounded-full border px-1 text-2xs font-semibold">
                <GitFork className="size-2.5" />2
              </span>
              Splits
            </span>
            <span className="flex items-center gap-1.5">
              <Flag className="size-3" /> Goal
            </span>
            {forks > 0 && (
              <span className="col-span-2 mt-0.5">
                {forks} screen{forks > 1 ? "s" : ""} where a journey splits
              </span>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function KeyDot({ className, icon, label }: { className: string; icon?: React.ReactNode; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("text-on-status grid size-4 shrink-0 place-items-center rounded-full border-2", className)} aria-hidden>
        {icon}
      </span>
      {label}
    </span>
  )
}
