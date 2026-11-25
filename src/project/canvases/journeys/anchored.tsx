/**
 * A card held next to a screen on the canvas, not docked at the side: it follows the screen as you pan and zoom,
 * sits on whichever side has room, stays on screen, and a dashed line ties it to the screen it is about.
 */
import { useEffect, useState, type RefObject } from "react"
import { createPortal } from "react-dom"
import { useViewValue, type ViewStore } from "@/canvas/canvas"
import type { Box } from "../map/map-layout"

const GAP = 28
const EDGE = 12

export type Anchor = { left: number; top: number; width: number; maxHeight: number; tether: { x1: number; y1: number; x2: number; y2: number } | null }

/**
 * `prefer`: "below" puts it under the screen when there is room (a caption to the flow's first step); "left" beside it
 * on the left when there is room (while Play walks a flow, over the steps already played, not the next ones); else
 * the side with more room.
 */
export function useAnchor(view: ViewStore, world: RefObject<HTMLElement | null>, box: Box | undefined, width: number, minLeft: number, minTop: number, prefer: "below" | "left" | "auto" = "auto"): Anchor | null {
  // a string, so the card renders again only when where it goes changes
  const key = useViewValue(view, (v) => `${v.x}|${v.y}|${v.z}`)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener("resize", on)
    return () => window.removeEventListener("resize", on)
  }, [])
  const el = world.current
  if (!box || !el) return null
  void key
  const z = view.get().z
  const o = el.getBoundingClientRect()
  const sx = o.left + box.x * z
  const sy = o.top + box.y * z
  const sw = box.w * z
  const sh = box.h * z
  if (prefer === "below" && size.h - (sy + sh + GAP) >= 280 && sy + sh > minTop) {
    const top = sy + sh + GAP
    const left = Math.min(Math.max(sx, minLeft), size.w - width - EDGE)
    const x = Math.min(Math.max(sx + sw / 2, left + 24), left + width - 24)
    return { left, top, width, maxHeight: size.h - top - EDGE, tether: { x1: x, y1: sy + sh, x2: x, y2: top } }
  }
  const roomRight = size.w - (sx + sw) - GAP - EDGE
  const roomLeft = sx - GAP - minLeft
  const right = prefer === "left" && roomLeft >= width ? false : roomRight >= width || roomRight >= roomLeft
  let left = right ? sx + sw + GAP : sx - GAP - width
  left = Math.min(Math.max(left, minLeft), size.w - width - EDGE)
  const top = Math.min(Math.max(sy, minTop), size.h - 240)
  const maxHeight = size.h - top - EDGE
  // the tie: from the card's near edge to the screen's, at the screen's top third (when the screen is in sight)
  const ty = Math.min(Math.max(sy + Math.min(sh * 0.3, 160), top + 20), top + 120)
  const inSight = sx + sw > 0 && sx < size.w && sy + sh > 0 && sy < size.h
  const cardEdge = right ? left : left + width
  const boxEdge = right ? sx + sw : sx
  const tether = inSight && Math.abs(cardEdge - boxEdge) > 6 ? { x1: boxEdge, y1: Math.min(Math.max(ty, sy), sy + sh), x2: cardEdge, y2: ty } : null
  return { left, top, width, maxHeight, tether }
}

/** The dashed tie between a card and its screen. */
export function Tether({ anchor }: { anchor: Anchor | null }) {
  if (!anchor?.tether) return null
  const t = anchor.tether
  const mx = (t.x1 + t.x2) / 2
  return createPortal(
    <svg className="text-selection pointer-events-none fixed inset-0 z-10 size-full" aria-hidden>
      <path d={`M${t.x1},${t.y1} C${mx},${t.y1} ${mx},${t.y2} ${t.x2},${t.y2}`} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
      <circle cx={t.x1} cy={t.y1} r="4" fill="currentColor" />
    </svg>,
    document.body,
  )
}
