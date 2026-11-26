/**
 * Play's trip from one step to the next, as one path the view glides along: from where the view is looking, over the
 * screen the user is on, along the journey's own arrow (its strand), into the next screen. A blocked step's trip ends
 * on its arrow, halfway, where the blocker stands.
 *
 * Pure: points and lengths only. The canvas moves the view along it, and the travel layer draws the arrow filling in
 * behind a dot, from the same progress, in the same frame.
 */
import type { Box, Point } from "../map/map-layout"

type Curve = { from: Point; c1: Point; c2: Point; to: Point }
export type Route = {
  pts: Point[]
  /** Length along the route at each point. */
  len: number[]
  total: number
  /** Where the arrow is along the route (by length), when the trip takes one. */
  arrow?: { start: number; end: number }
}

const SAMPLES = 48

const centreOf = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

/** A point on a cubic Bézier curve, at t in [0, 1]. */
export function bezierAt(c: Curve, t: number): Point {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const d = 3 * u * t * t
  const e = t * t * t
  return {
    x: a * c.from.x + b * c.c1.x + d * c.c2.x + e * c.to.x,
    y: a * c.from.y + b * c.c1.y + d * c.c2.y + e * c.to.y,
  }
}

/**
 * The trip: `start` (the middle of the view now) → the screen the user is on → its arrow → the next screen. Without
 * an arrow (the map has none for the step, or it is the first step) it goes straight. `blocked`: the trip stops halfway
 * along the arrow (or halfway to the next screen).
 */
export function tripRoute(start: Point, from: Box | null, arrow: Curve | null, to: Box, blocked = false): Route {
  const pts: Point[] = [start]
  if (from) pts.push(centreOf(from))
  let arrowAt: number | undefined
  if (arrow) {
    arrowAt = pts.length
    const n = blocked ? SAMPLES / 2 : SAMPLES
    for (let i = 0; i <= n; i++) pts.push(bezierAt(arrow, i / SAMPLES))
  }
  if (!blocked) pts.push(centreOf(to))
  else if (!arrow) {
    const a = pts[pts.length - 1]
    const b = centreOf(to)
    pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  }
  const len = [0]
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const total = len[len.length - 1]
  const route: Route = { pts, len, total }
  if (arrowAt !== undefined)
    route.arrow = {
      start: len[arrowAt],
      end: len[Math.min(len.length - 1, arrowAt + (blocked ? SAMPLES / 2 : SAMPLES))],
    }
  return route
}

/** The point `s` along the route. */
export function pointAt(r: Route, s: number): Point {
  if (s <= 0 || r.pts.length < 2) return r.pts[0]
  if (s >= r.total) return r.pts[r.pts.length - 1]
  let lo = 0
  let hi = r.len.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (r.len[mid] <= s) lo = mid
    else hi = mid
  }
  const k = (s - r.len[lo]) / (r.len[hi] - r.len[lo] || 1)
  return {
    x: r.pts[lo].x + (r.pts[hi].x - r.pts[lo].x) * k,
    y: r.pts[lo].y + (r.pts[hi].y - r.pts[lo].y) * k,
  }
}

/** How far along the arrow (0 to 1 of the whole arrow) the trip is at `s`: what the arrow has filled in behind the dot. */
export function arrowShare(r: Route, s: number, blocked = false): number {
  if (!r.arrow) return 0
  const whole = (r.arrow.end - r.arrow.start) * (blocked ? 2 : 1)
  return whole > 0 ? Math.min(1, Math.max(0, (s - r.arrow.start) / whole)) : 0
}

/** Ease in and out: the view sets off gently, flows, and settles. */
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** How long a trip takes, and how long Play stays on a screen after it, by speed (ms). */
export const TRIP_MS: Record<string, number> = {
  "0.5": 1800,
  "1": 1050,
  "2": 560,
}
export const DWELL_MS: Record<string, number> = {
  "0.5": 1500,
  "1": 550,
  "2": 120,
}
