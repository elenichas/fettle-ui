/**
 * What Play draws while it travels, and where it stopped:
 *   - TravelLayer: the step's arrow filling in, in the journey's colour, behind a dot, as the view glides along it
 *     (travel.ts). It moves itself, frame by frame, from the trip's progress: nothing renders again while it runs. It
 *     is the only thing on the canvas that moves; the arrows hold still the rest of the time.
 *   - Blocker: a stop sign on the arrow Play could not get through, saying why, the way a closed road would.
 */
import { useImperativeHandle, useRef, type Ref } from "react"
import { motion } from "motion/react"
import { OctagonX } from "lucide-react"
import type { Point } from "../map/map-layout"
import { arrowShare, ease, pointAt, type Route } from "./travel"
import { ON_SCREEN } from "./journey-lines"
import { useViewValue, type ViewStore } from "@/canvas/canvas"

type Trip = {
  route: Route
  /** The arrow's strand (an SVG path), filled in as the trip goes along it. */
  strand?: string
  colour: string
  ms: number
  blocked?: boolean
  /** Each frame: where the trip is (the canvas centres the view on it). */
  onPoint: (p: Point, t: number) => void
}
export type TravelHandle = { go: (t: Trip) => Promise<void>; stop: () => void }

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

export function TravelLayer({ handle, view }: { handle: Ref<TravelHandle>; view: ViewStore }) {
  // as thick as the journey lines at this zoom
  const w = Math.max(3, 2.6 / useViewValue(view, (v) => v.z))
  const svg = useRef<SVGSVGElement>(null)
  const trail = useRef<SVGPathElement>(null)
  const dot = useRef<SVGGElement>(null)
  const running = useRef<{ raf: number; done: () => void } | null>(null)
  const fade = useRef(0)

  const stop = () => {
    const r = running.current
    if (r) (cancelAnimationFrame(r.raf), (running.current = null), r.done())
  }
  const hide = () => {
    clearTimeout(fade.current)
    if (svg.current) ((svg.current.style.transition = "none"), (svg.current.style.opacity = "0"))
  }
  useImperativeHandle(handle, () => ({
    stop: () => (stop(), hide()),
    go: (trip) =>
      new Promise<void>((resolve) => {
        stop()
        hide()
        const { route, ms, blocked } = trip
        const end = pointAt(route, route.total)
        if (ms <= 0 || route.total < 1 || reduced()) return (trip.onPoint(end, 1), resolve())
        const el = svg.current
        const path = trail.current
        const strand = trip.strand && route.arrow ? trip.strand : null
        if (el && path && strand) {
          // the layer is the size of the arrow: only it repaints as the arrow fills in
          const arrowPts = route.pts.filter((_, i) => route.len[i] >= route.arrow!.start - 0.5 && route.len[i] <= route.arrow!.end + 0.5)
          const pad = w * 4
          const xs = arrowPts.map((p) => p.x)
          const ys = arrowPts.map((p) => p.y)
          const x0 = Math.min(...xs) - pad
          const y0 = Math.min(...ys) - pad
          const vw = Math.max(...xs) + pad - x0
          const vh = Math.max(...ys) + pad - y0
          Object.assign(el.style, {
            left: `${x0}px`,
            top: `${y0}px`,
            width: `${vw}px`,
            height: `${vh}px`,
            opacity: "1",
          })
          el.setAttribute("viewBox", `${x0} ${y0} ${vw} ${vh}`)
          path.setAttribute("d", strand)
          path.setAttribute("stroke", trip.colour)
          path.style.strokeDashoffset = "1"
          dot.current?.setAttribute("opacity", "0")
          dot.current?.querySelectorAll("circle").forEach((c) => c.setAttribute("fill", trip.colour))
        }
        // the clock starts on the first frame drawn, not before: a render on the way would make the trip jump ahead
        let t0 = -1
        const frame = (now: number) => {
          if (t0 < 0) t0 = now
          const t = Math.min(1, (now - t0) / ms)
          const s = ease(t) * route.total
          trip.onPoint(pointAt(route, s), t)
          if (strand && route.arrow && path && dot.current) {
            const share = arrowShare(route, s, blocked)
            path.style.strokeDashoffset = String(1 - share)
            const on = s >= route.arrow.start && s <= route.arrow.end + 1 && t < 1
            const p = pointAt(route, Math.min(s, route.arrow.end))
            dot.current.setAttribute("opacity", on ? "1" : "0")
            dot.current.setAttribute("transform", `translate(${p.x} ${p.y})`)
          }
          if (t < 1) return void (running.current!.raf = requestAnimationFrame(frame))
          running.current = null
          // the filled arrow fades into the journey's own line (ticked by now), or stays red under the blocker
          if (el && !blocked) fade.current = window.setTimeout(() => ((el.style.transition = "opacity 500ms ease-out"), (el.style.opacity = "0")), 250)
          resolve()
        }
        running.current = { raf: requestAnimationFrame(frame), done: resolve }
      }),
  }))
  return (
    <svg ref={svg} className="pointer-events-none absolute overflow-visible" style={{ opacity: 0, willChange: "transform" }} aria-hidden>
      <path ref={trail} fill="none" strokeWidth={w * 1.6} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" />
      <g ref={dot} opacity="0">
        <circle r={w * 3.2} opacity="0.22" />
        <circle r={w * 1.5} stroke="var(--canvas)" strokeWidth={w * 0.6} />
      </g>
    </svg>
  )
}

/** Where Play could not get through: a stop sign on the arrow, with why, and where to look. */
export function Blocker({ at, step, title, message, code }: { at: Point; step: number; title: string; message?: string; code?: string }) {
  return (
    <div
      className="pointer-events-none absolute z-[6]"
      style={{
        left: at.x,
        top: at.y,
        transformOrigin: "0 0",
        transform: `${ON_SCREEN(1)} translate(-50%, -22px)`,
      }}
      role="status"
    >
      <motion.div
        className="flex flex-col items-center gap-2"
        initial={{ scale: 0.3, opacity: 0, y: -16 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 18 }}
      >
        <span className="relative grid size-11 place-items-center">
          <span className="journey-ping bg-danger absolute inset-0 rounded-full" aria-hidden />
          <span className="bg-danger text-on-status relative grid size-11 place-items-center rounded-full shadow-lg ring-4 ring-[var(--canvas)]">
            <OctagonX className="size-6" strokeWidth={2.5} aria-hidden />
          </span>
        </span>
        <motion.div
          className="bg-card border-danger/50 w-72 rounded-xl border-2 px-3 py-2 text-xs leading-snug shadow-lg"
          initial={{ x: 0 }}
          animate={{ x: [0, -7, 6, -4, 2, 0] }}
          transition={{ delay: 0.25, duration: 0.45 }}
        >
          <p className="text-danger font-semibold">
            Blocked at step {step}, {title}
          </p>
          {message && <p className="text-foreground mt-0.5">{message}</p>}
          {code && <p className="text-muted-foreground mt-1 font-mono text-2xs break-all">{code}</p>}
        </motion.div>
      </motion.div>
    </div>
  )
}
