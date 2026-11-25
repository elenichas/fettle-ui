/**
 * What Journeys draws on the canvas between and around the screens:
 *   - JourneyLines: every arrow as one coloured strand per flow that takes it (journey-graphics.ts), the strands of the
 *     journey in focus running (dashes moving the way the user goes) and a dot travelling the followed flow's route;
 *   - JourneyMarkers: where each journey starts and where it reaches its goal, and each screen's two signals (the way
 *     back on its left, the way on on its right: red, amber, green, or grey when not checked yet);
 *   - JourneyKey: the key on the canvas, every journey in its colour (hover lights it up, click follows it), and what
 *     the signals mean.
 */
import { useMemo, useState } from "react"
import { Check, ChevronDown, Flag, GitFork, Play, X } from "lucide-react"
import { labelScaleCss, useViewValue, type ViewStore } from "@/canvas/canvas"
import { cn } from "@/lib/utils"
import type { Flow } from "../flows/flows"
import type { MapEdge } from "../map/map"
import type { Box, Layout } from "../map/map-layout"
import { labelScale } from "../../frames/screen-frame"
import { flowColour, strands, type Signal, type SignalTone, type Signals } from "./journey-graphics"

/** How a strand is drawn: in focus (running), as usual, or faded behind what is in focus. */
export type Emphasis = "lit" | "normal" | "dim"

const RUN_CSS = `
@keyframes journey-run { to { stroke-dashoffset: var(--run) } }
@keyframes journey-ping { 0% { transform: scale(1); opacity: .7 } 100% { transform: scale(2.2); opacity: 0 } }
.journey-run { animation: journey-run 0.9s linear infinite }
.journey-ping { animation: journey-ping 1.4s ease-out infinite; transform-origin: center; transform-box: fill-box }
@media (prefers-reduced-motion: reduce) { .journey-run, .journey-ping { animation: none } .journey-traveller { display: none } }
`

type LinesProps = {
  edges: Layout["edges"]
  view: ViewStore
  flows: Flow[]
  emphasis: (e: MapEdge, flow: string) => Emphasis
  /** The followed flow's route (flowRoute), for the travelling dot, and its colour. */
  route?: { d: string; colour: string; steps: number } | null
  /** Arrows into a screen the canvas could not press its way to: drawn red and running, like a pointer at an issue. */
  broken?: (e: MapEdge) => boolean
  gapX: number
}

export function JourneyLines({ edges, view, flows, emphasis, route, broken, gapX }: LinesProps) {
  // the lines' weight follows the zoom: they read it themselves, so zooming draws the lines again and nothing else
  const zoom = useViewValue(view, (v) => v.z)
  const k = labelScale(zoom)
  const w = Math.max(3, 2.6 / zoom)
  const gap = w * 1.7
  const order = useMemo(() => flows.map((f) => f.id), [flows])
  const colourOf = (id: string) => flowColour(Math.max(0, order.indexOf(id)))
  const laid = useMemo(() => edges.map((l) => ({ l, strands: strands(l, order, gap) })), [edges, order, gap])
  const dash = w * 1.4
  const space = w * 2.6
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height="100%" aria-hidden>
        <style>{RUN_CSS}</style>
        <defs>
          {[...flows.map((_, i) => flowColour(i)), "var(--danger)"].map((c, i) => (
            <marker key={i} id={`journey-arrow-${i}`} viewBox="0 0 12 12" refX="9" refY="6" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
              <path d="M1.5 1.5 L10 6 L1.5 10.5 Z" fill={c} stroke={c} strokeWidth="1.5" strokeLinejoin="round" />
            </marker>
          ))}
        </defs>
        {/* a halo under every strand first, so where lines cross the one on top reads as on top */}
        {laid.map(({ l, strands: ss }) =>
          ss.map((s) => (emphasis(l.edge, s.flow) === "dim" ? null : <path key={`h:${l.edge.id}:${s.flow}`} d={s.d} fill="none" stroke="var(--canvas)" strokeWidth={w + gap * 0.8} strokeLinecap="round" />)),
        )}
        {laid.map(({ l, strands: ss }) =>
          ss.map((s) => {
            const e = emphasis(l.edge, s.flow)
            const cut = !!broken?.(l.edge)
            const changed = l.edge.state === "changed" || cut
            const i = order.indexOf(s.flow)
            const colour = changed ? "var(--danger)" : colourOf(s.flow)
            return (
              <g key={`${l.edge.id}:${s.flow}`} opacity={e === "dim" ? 0.13 : 1} className="transition-opacity duration-300">
                <path
                  d={s.d}
                  fill="none"
                  stroke={colour}
                  strokeWidth={e === "lit" ? w * 1.35 : w}
                  strokeLinecap="round"
                  strokeDasharray={changed ? `${w * 3} ${w * 2.5}` : undefined}
                  markerEnd={`url(#journey-arrow-${changed ? flows.length : Math.max(0, i)})`}
                />
                {cut && (
                  <path d={s.d} className="journey-run" fill="none" stroke="var(--danger)" strokeWidth={w * 1.2} strokeLinecap="round" strokeDasharray={`${w * 0.4} ${w * 2.2}`} style={{ ["--run" as string]: `${-w * 2.6}px` }} />
                )}
                {e === "lit" && !changed && (
                  <path
                    d={s.d}
                    className="journey-run"
                    fill="none"
                    stroke="var(--canvas)"
                    strokeOpacity="0.85"
                    strokeWidth={w * 0.55}
                    strokeLinecap="round"
                    strokeDasharray={`${dash} ${space}`}
                    style={{ ["--run" as string]: `${-(dash + space)}px` }}
                  />
                )}
              </g>
            )
          }),
        )}
        {route && (
          <g className="journey-traveller">
            <circle r={w * 2.6} fill={route.colour} opacity="0.25">
              <animateMotion dur={`${Math.max(4, route.steps * 1.4)}s`} repeatCount="indefinite" path={route.d} />
            </circle>
            <circle r={w * 1.3} fill={route.colour} stroke="var(--canvas)" strokeWidth={w * 0.5}>
              <animateMotion dur={`${Math.max(4, route.steps * 1.4)}s`} repeatCount="indefinite" path={route.d} />
            </circle>
          </g>
        )}
      </svg>
      {/* zoomed out, the labels are unreadable and tangle: only the arrows in focus keep theirs */}
      {laid
        .filter(({ l }) => zoom >= 0.3 || l.edge.flows.some((f) => emphasis(l.edge, f) === "lit"))
        .map(({ l }) => {
          const all = l.edge.flows.map((f) => emphasis(l.edge, f))
          const dim = all.every((e) => e === "dim")
          const cut = !!broken?.(l.edge)
          return (
            <div
              key={l.edge.id}
              className={cn("pointer-events-none absolute flex w-max -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border bg-card/95 py-1 pr-2.5 pl-1.5 text-ui leading-tight shadow-sm transition-opacity", (l.edge.state === "changed" || cut) && "border-danger/40 text-danger", dim && "opacity-20")}
              style={{ left: l.label.x, top: l.label.y, maxWidth: (gapX - 60) / k, transform: `scale(${k})` }}
              title={l.edge.vias.map((v) => `${v.call} · ${v.file}`).join("\n")}
            >
              <span className="flex shrink-0 -space-x-1" aria-hidden>
                {[...l.edge.flows].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((f) => (
                  <span key={f} className="ring-card size-2.5 rounded-full ring-2" style={{ background: colourOf(f) }} />
                ))}
              </span>
              <span className="font-medium">{l.edge.action || "Next"}</span>
              {l.edge.state === "changed" && <span className="text-xs font-semibold">· changed in the repo: trace again</span>}
              {cut && l.edge.state !== "changed" && <span className="text-xs font-semibold">· the canvas could not get through here</span>}
            </div>
          )
        })}
    </>
  )
}

/* ───────────────────────── starts, goals and signals ───────────────────────── */

const LABEL = labelScaleCss(2.4)

const TONE_CLASS: Record<SignalTone, string> = {
  issue: "bg-danger text-on-status border-danger",
  warn: "bg-warning text-on-status border-warning",
  ok: "bg-success text-on-status border-success",
  goal: "bg-success text-on-status border-success",
  unchecked: "bg-card text-muted-foreground border-muted-foreground/50 border-dashed",
}

/** One light: a round signal, half outside the screen's edge. Red ones ping. */
function Light({ s, x, y, side, ways, onPick }: { s: Signal; x: number; y: number; side: "back" | "on"; ways?: number; onPick: () => void }) {
  const Icon = s.tone === "issue" ? X : s.tone === "warn" ? null : s.tone === "goal" ? Flag : s.tone === "ok" ? Check : null
  const what = side === "back" ? "Way back" : "Way on"
  return (
    <button
      type="button"
      data-no-drag
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => (e.stopPropagation(), onPick())}
      className="absolute z-[2]"
      style={{ left: x, top: y, transform: `translate(-50%, -50%) scale(${LABEL})` }}
      title={`${what}: ${s.label}`}
      aria-label={`${what}: ${s.label}`}
    >
      <span className="relative grid size-7 place-items-center">
        {s.tone === "issue" && <span className="journey-ping bg-danger absolute inset-0 rounded-full" aria-hidden />}
        <span className={cn("relative grid size-7 place-items-center rounded-full border-2 text-xs font-bold shadow-sm", TONE_CLASS[s.tone])}>
          {ways && ways > 1 && s.tone === "ok" ? <span className="tabular-nums">{ways}</span> : Icon ? <Icon className="size-3.5" strokeWidth={3} /> : s.tone === "warn" ? "!" : null}
        </span>
      </span>
    </button>
  )
}

type MarkersProps = {
  boxes: Record<string, Box>
  flows: Flow[]
  /** Box key → the flows that start there, and that end there. */
  starts: Map<string, string[]>
  goals: Map<string, string[]>
  signalsOf: (key: string) => Signals
  waysOn: (key: string) => number
  /** The flow in focus, if any: other journeys' markers fade. */
  focus: string | null
  onFollow: (flow: string) => void
  onHoverFlow: (flow: string | null) => void
  onPick: (key: string) => void
}

export function JourneyMarkers({ boxes, flows, starts, goals, signalsOf, waysOn, focus, onFollow, onHoverFlow, onPick }: MarkersProps) {
  const idx = (id: string) => flows.findIndex((f) => f.id === id)
  const title = (id: string) => flows.find((f) => f.id === id)?.title ?? id
  const Pill = ({ flow, kind }: { flow: string; kind: "start" | "goal" }) => (
    <button
      type="button"
      data-no-drag
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => (e.stopPropagation(), onFollow(flow))}
      onPointerEnter={() => onHoverFlow(flow)}
      onPointerLeave={() => onHoverFlow(null)}
      className={cn("text-on-status flex max-w-80 items-center gap-1.5 rounded-full py-1 pr-3 pl-2 text-left text-xs font-semibold shadow-md transition-opacity", focus && focus !== flow && "opacity-25")}
      style={{ background: flowColour(idx(flow)) }}
      title={kind === "start" ? `Where “${title(flow)}” starts. Click to follow it.` : `Where “${title(flow)}” reaches its goal. Click to follow it.`}
    >
      {kind === "start" ? <Play className="size-3 shrink-0 fill-current" /> : <Flag className="size-3 shrink-0" />}
      <span className="truncate">
        <span className="opacity-80">{kind === "start" ? "Start" : "Goal"} · </span>
        {title(flow)}
      </span>
    </button>
  )
  return (
    <>
      {[...starts].map(([key, fs]) => {
        const b = boxes[key]
        if (!b) return null
        return (
          <div key={`start:${key}`} className="absolute flex flex-col items-end gap-1" style={{ left: b.x - 24, top: b.y + b.h * 0.5, transform: `translate(-100%, -50%) scale(${LABEL})`, transformOrigin: "right center" }}>
            {fs.map((f) => <Pill key={f} flow={f} kind="start" />)}
          </div>
        )
      })}
      {[...goals].map(([key, fs]) => {
        const b = boxes[key]
        if (!b) return null
        return (
          <div key={`goal:${key}`} className="absolute flex flex-col items-start gap-1" style={{ left: b.x + b.w + 30, top: b.y + b.h * 0.5, transform: `translate(0, -50%) scale(${LABEL})`, transformOrigin: "left center" }}>
            {fs.map((f) => <Pill key={f} flow={f} kind="goal" />)}
          </div>
        )
      })}
      {Object.entries(boxes).map(([key, b]) => {
        const s = signalsOf(key)
        return (
          <span key={`sig:${key}`}>
            {s.back && <Light s={s.back} side="back" x={b.x} y={b.y + b.h * 0.14} onPick={() => onPick(key)} />}
            {s.on && <Light s={s.on} side="on" x={b.x + b.w} y={b.y + b.h * 0.14} ways={waysOn(key)} onPick={() => onPick(key)} />}
          </span>
        )
      })}
    </>
  )
}

/* ───────────────────────── the key ───────────────────────── */

type KeyProps = {
  flows: Flow[]
  /** Issues and warnings on each flow's screens. */
  troubles: (flow: string) => { issues: number; warns: number }
  followed: string | null
  hovered: string | null
  onHover: (flow: string | null) => void
  onFollow: (flow: string | null) => void
  forks: number
}

export function JourneyKey({ flows, troubles, followed, hovered, onHover, onFollow, forks }: KeyProps) {
  const [open, setOpen] = useState(true)
  return (
    <div className="bg-background/95 left-chrome absolute bottom-16 z-10 w-72 rounded-xl border shadow-sm backdrop-blur transition-[left] duration-200 max-sm:hidden" aria-label="Journeys key">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
        <span className="text-2xs text-muted-foreground flex-1 font-semibold tracking-wider uppercase">Journeys · {flows.length}</span>
        <ChevronDown className={cn("text-muted-foreground size-3.5 transition-transform", !open && "-rotate-90")} />
      </button>
      {open && (
        <>
          <ul className="max-h-64 overflow-y-auto px-1.5 pb-1">
            {flows.map((f, i) => {
              const t = troubles(f.id)
              const on = followed === f.id
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => onFollow(on ? null : f.id)}
                    onPointerEnter={() => onHover(f.id)}
                    onPointerLeave={() => onHover(null)}
                    className={cn("hover:bg-accent flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left", on && "bg-accent", (followed || hovered) && !on && hovered !== f.id && "opacity-50")}
                    title={on ? "Back to every journey" : `Follow “${f.title}”: its line lights up and runs, a dot travels it`}
                  >
                    <svg width="26" height="10" className="shrink-0" aria-hidden>
                      <line x1="1" y1="5" x2="25" y2="5" stroke={flowColour(i)} strokeWidth="4" strokeLinecap="round" />
                    </svg>
                    <span className="min-w-0 flex-1 truncate text-ui">{f.title}</span>
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{f.screens.length}</span>
                    {t.issues > 0 ? <span className="bg-danger size-2 shrink-0 rounded-full" title={`${t.issues} issue${t.issues > 1 ? "s" : ""} on its screens`} /> : t.warns > 0 ? <span className="bg-warning size-2 shrink-0 rounded-full" title={`${t.warns} warning${t.warns > 1 ? "s" : ""} on its screens`} /> : <span className="size-2 shrink-0" />}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="text-muted-foreground grid grid-cols-2 gap-x-2 gap-y-1 border-t px-3 py-2 text-xs">
            <span className="col-span-2 text-2xs font-semibold tracking-wider uppercase">Signals · left: way back · right: way on</span>
            <KeyDot className="bg-success border-success" icon={<Check className="size-2.5" strokeWidth={3} />} label="Fine" />
            <KeyDot className="bg-danger border-danger" icon={<X className="size-2.5" strokeWidth={3} />} label="Stuck" />
            <KeyDot className="bg-warning border-warning" icon={<span className="text-2xs font-bold">!</span>} label="Needs a look" />
            <KeyDot className="bg-card border-muted-foreground/50 border-dashed" label="Not checked yet" />
            <KeyDot className="bg-success border-success" icon={<span className="text-2xs font-bold">2</span>} label="Splits two ways" />
            <KeyDot className="bg-success border-success" icon={<Flag className="size-2.5" />} label="Journey's goal" />
            {forks > 0 && (
              <span className="col-span-2 mt-0.5 flex items-center gap-1.5">
                <GitFork className="size-3" /> {forks} screen{forks > 1 ? "s" : ""} where the journey splits
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function KeyDot({ className, icon, label }: { className: string; icon?: React.ReactNode; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("text-on-status grid size-4 shrink-0 place-items-center rounded-full border-2", className)}>{icon}</span>
      {label}
    </span>
  )
}
