/**
 * A card held next to a screen on the canvas, not docked at the side: it follows the screen as you pan and zoom,
 * sits where there is room, stays in the window, and a dashed line ties it to the screen while the screen is in sight.
 *
 * It moves itself: the card and its tie are placed from the view store directly (as the canvas moves its world), so
 * panning renders nothing again. Focus goes to the card's heading when it opens, and back to what opened it when it
 * closes.
 *
 * A `draggable` card moves by its handle (an element marked data-drag-handle): it is then pinned to that place on the
 * canvas (it pans and zooms with it, still tied to its screen), until it closes. A double-click on the handle puts it
 * back.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"
import type { ViewStore } from "@/canvas/canvas"
import type { Box } from "../map/map-layout"

const GAP = 28
const EDGE = 12
/** Kept clear at the bottom of the window: the zoom bar, the tray and the folded key. */
const BOTTOM = 112

type Screen = { x: number; y: number; w: number; h: number }
type Area = { w: number; h: number; minLeft: number; minTop: number }
type Prefer = "below" | "left" | "auto"
type Placement = { left: number; top: number; maxHeight: number; tether: { x1: number; y1: number; x2: number; y2: number } | null }

/**
 * Where a card `width` wide goes for a screen at `s` (window pixels). "below": under the screen when there is room;
 * "left": on its left when there is room (while Play walks a flow, over the steps already played); else the side with
 * more room. The tie is drawn only while the screen is in the canvas's free area.
 */
export function placeCard(s: Screen, width: number, a: Area, prefer: Prefer): Placement {
  const inSight = s.x + s.w > a.minLeft && s.x < a.w && s.y + s.h > a.minTop && s.y < a.h
  const bottom = a.h - BOTTOM
  if (prefer === "below" && bottom - (s.y + s.h + GAP) >= 240 && s.y + s.h > a.minTop) {
    const top = s.y + s.h + GAP
    const left = clamp(s.x, a.minLeft, a.w - width - EDGE)
    const x = clamp(s.x + s.w / 2, left + 24, left + width - 24)
    return { left, top, maxHeight: bottom - top, tether: inSight ? { x1: x, y1: s.y + s.h, x2: x, y2: top } : null }
  }
  const roomRight = a.w - (s.x + s.w) - GAP - EDGE
  const roomLeft = s.x - GAP - a.minLeft
  const right = prefer === "left" && roomLeft >= width ? false : roomRight >= width || roomRight >= roomLeft
  const left = clamp(right ? s.x + s.w + GAP : s.x - GAP - width, a.minLeft, a.w - width - EDGE)
  const top = clamp(s.y, a.minTop, bottom - 240)
  const ty = clamp(s.y + Math.min(s.h * 0.3, 160), top + 20, top + 120)
  const cardEdge = right ? left : left + width
  const boxEdge = right ? s.x + s.w : s.x
  const tether = inSight && (right ? cardEdge > boxEdge + 6 : cardEdge < boxEdge - 6) ? { x1: boxEdge, y1: clamp(ty, s.y, s.y + s.h), x2: cardEdge, y2: ty } : null
  return { left, top, maxHeight: bottom - top, tether }
}
/**
 * A card the user put at `at` (window pixels, its top-left): kept in the window, tied to the screen from the side it
 * is on while the screen is in sight.
 */
export function placeAt(s: Screen, at: { x: number; y: number }, width: number, a: Area): Placement {
  const inSight = s.x + s.w > a.minLeft && s.x < a.w && s.y + s.h > a.minTop && s.y < a.h
  const bottom = a.h - BOTTOM
  const left = clamp(at.x, a.minLeft, a.w - width - EDGE)
  const top = clamp(at.y, a.minTop, bottom - 240)
  const ty = clamp(top + 40, s.y, s.y + s.h)
  let tether: Placement["tether"] = null
  if (inSight && left + width < s.x - 6) tether = { x1: s.x, y1: ty, x2: left + width, y2: ty }
  else if (inSight && left > s.x + s.w + 6) tether = { x1: s.x + s.w, y1: ty, x2: left, y2: ty }
  else if (inSight && top > s.y + s.h + 6) {
    const x = clamp(s.x + s.w / 2, left + 24, left + width - 24)
    tether = { x1: x, y1: s.y + s.h, x2: x, y2: top }
  }
  return { left, top, maxHeight: bottom - top, tether }
}
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

type Props = {
  view: ViewStore
  world: RefObject<HTMLElement | null>
  box: Box
  width: number
  minLeft: number
  minTop: number
  prefer?: Prefer
  /** Moved by its handle ([data-drag-handle]); then pinned where it was put, on the canvas. */
  draggable?: boolean
  children: ReactNode
}

export function Anchored({ view, world, box, width, minLeft, minTop, prefer = "auto", draggable, children }: Props) {
  const card = useRef<HTMLDivElement>(null)
  /** Where the user put it, in canvas units (its top-left): it moves with the canvas from there. */
  const pinned = useRef<{ x: number; y: number } | null>(null)
  const placeRef = useRef<() => void>(() => {})
  const tie = useRef<SVGPathElement>(null)
  const dot = useRef<SVGCircleElement>(null)
  useLayoutEffect(() => {
    const place = () => {
      const el = card.current
      const w = world.current
      if (!el || !w) return
      const z = view.get().z
      const o = w.getBoundingClientRect()
      const s = { x: o.left + box.x * z, y: o.top + box.y * z, w: box.w * z, h: box.h * z }
      const a = { w: window.innerWidth, h: window.innerHeight, minLeft, minTop }
      const at = pinned.current
      const p = at ? placeAt(s, { x: o.left + at.x * z, y: o.top + at.y * z }, width, a) : placeCard(s, width, a, prefer)
      el.style.left = `${p.left}px`
      el.style.top = `${p.top}px`
      el.style.maxHeight = `${p.maxHeight}px`
      const t = p.tether
      if (tie.current && dot.current) {
        tie.current.style.display = dot.current.style.display = t ? "" : "none"
        if (t) {
          const mx = (t.x1 + t.x2) / 2
          tie.current.setAttribute("d", t.x1 === t.x2 ? `M${t.x1},${t.y1} L${t.x2},${t.y2}` : `M${t.x1},${t.y1} C${mx},${t.y1} ${mx},${t.y2} ${t.x2},${t.y2}`)
          dot.current.setAttribute("cx", String(t.x1))
          dot.current.setAttribute("cy", String(t.y1))
        }
      }
    }
    placeRef.current = place
    place()
    // the world moves itself: read where it went once it has, once per frame however many steps the view took
    let raf = 0
    const later = () => (cancelAnimationFrame(raf), (raf = requestAnimationFrame(place)))
    const off = view.subscribe(later)
    window.addEventListener("resize", later)
    return () => (off(), window.removeEventListener("resize", later), cancelAnimationFrame(raf))
  }, [view, world, box.x, box.y, box.w, box.h, width, minLeft, minTop, prefer])

  // focus: into the card when it opens (its heading), back to what opened it when it closes
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    const h = card.current?.querySelector<HTMLElement>("h2")
    if (h) {
      h.tabIndex = -1
      h.focus({ preventScroll: true })
    }
    const el = card.current
    return () => {
      const now = document.activeElement
      if (opener?.isConnected && (!now || now === document.body || el?.contains(now))) opener.focus({ preventScroll: true })
    }
  }, [])

  // dragging by the handle: the card follows the pointer, and stays put on the canvas where it is let go
  const onPointerDown = (e: React.PointerEvent) => {
    // a card is not the canvas: pressing in it never pans
    e.stopPropagation()
    const t = e.target as HTMLElement
    if (!draggable || e.button !== 0 || !t.closest("[data-drag-handle]") || t.closest("button, a, input, select, textarea")) return
    const el = card.current
    const w = world.current
    if (!el || !w) return
    e.preventDefault()
    const r = el.getBoundingClientRect()
    const grab = { x: e.clientX - r.left, y: e.clientY - r.top }
    const move = (m: PointerEvent) => {
      const o = w.getBoundingClientRect()
      const z = view.get().z
      pinned.current = { x: (m.clientX - grab.x - o.left) / z, y: (m.clientY - grab.y - o.top) / z }
      placeRef.current()
    }
    const up = () => (window.removeEventListener("pointermove", move), window.removeEventListener("pointerup", up), el.removeAttribute("data-dragging"))
    el.setAttribute("data-dragging", "")
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }
  const onDoubleClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement
    if (!draggable || !t.closest("[data-drag-handle]") || t.closest("button")) return
    pinned.current = null
    placeRef.current()
  }

  return (
    <>
      <div ref={card} className="fixed z-20 flex flex-col data-dragging:select-none" style={{ width }} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick}>
        {children}
      </div>
      {createPortal(
        <svg className="text-selection pointer-events-none fixed inset-0 z-10 size-full" aria-hidden>
          <path ref={tie} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
          <circle ref={dot} r="4" fill="currentColor" />
        </svg>,
        document.body,
      )}
    </>
  )
}
