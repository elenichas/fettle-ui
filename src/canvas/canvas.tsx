import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { Hand, Mouse } from "lucide-react"
import { cn } from "@/lib/utils"
import { PresenceBar, PresenceLayer } from "./presence"
import { Notices } from "./notice"
import { storageKey } from "@/lib/storage"

export type View = { x: number; y: number; z: number }
export const MIN_Z = 0.06
export const MAX_Z = 3
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z))

/**
 * Where a canvas is looking, kept outside React state. Panning and zooming change it on every wheel and pointer event:
 * as state of the canvas's page, each of those rendered the whole page again (every frame's card, the toolbar, the
 * sidebar, the panel), tens of milliseconds a step. The canvas now moves its world itself, and only what shows a value
 * of the view (the zoom level, a label's size) reads it, with useViewValue.
 */
export type ViewStore = { get: () => View; set: (fn: (v: View) => View) => void; subscribe: (l: () => void) => () => void }
export function createViewStore(initial: View): ViewStore {
  let view = initial
  const listeners = new Set<() => void>()
  return {
    get: () => view,
    set(fn) {
      const next = fn(view)
      if (next === view || (next.x === view.x && next.y === view.y && next.z === view.z)) return
      view = next
      listeners.forEach((l) => l())
    },
    subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
  }
}
/** A canvas's view, for as long as the canvas is mounted. */
export const useViewStore = (initial: View) => useState(() => createViewStore(initial))[0]
/** A value worked out from the view (a number, a string, a boolean): the component renders again only when it changes. */
export function useViewValue<T extends number | string | boolean>(store: ViewStore, pick: (v: View) => T): T {
  return useSyncExternalStore(store.subscribe, () => pick(store.get()))
}
/**
 * The size of a label that stays readable when the canvas is zoomed out, in CSS: 1 / zoom, up to `max`. The canvas
 * keeps its zoom in --canvas-zoom on the world, so labels follow it without rendering again.
 */
export const labelScaleCss = (max: number) => `min(calc(1 / var(--canvas-zoom, 1)), ${max})`

/** Zoom by a factor around a screen point (keeps that point fixed). */
export function zoomAt(v: View, factor: number, cx: number, cy: number): View {
  const z = clampZ(v.z * factor)
  const k = z / v.z
  return { z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
}

/** Fit every [data-frame] in the world layer into the viewport. */
export function fitView(world: HTMLElement | null, vw: number, vh: number, ids?: string[]): View | null {
  if (!world) return null
  const els = [...world.querySelectorAll<HTMLElement>("[data-frame]")].filter((el) => !ids || ids.includes(el.dataset.frame!))
  if (!els.length) return null
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const el of els) {
    x0 = Math.min(x0, el.offsetLeft)
    y0 = Math.min(y0, el.offsetTop - 28)
    x1 = Math.max(x1, el.offsetLeft + el.offsetWidth)
    y1 = Math.max(y1, el.offsetTop + el.offsetHeight)
  }
  const pad = 80
  const z = clampZ(Math.min((vw - pad * 2) / (x1 - x0), (vh - pad * 2 - 60) / (y1 - y0), 1.2))
  return { z, x: (vw - (x1 - x0) * z) / 2 - x0 * z, y: (vh - (y1 - y0) * z) / 2 - y0 * z + 24 }
}

/**
 * What scrolling does on the canvases: zoom at the cursor (the default, for a mouse wheel) or pan (for a trackpad).
 * Browsers cannot reliably tell a mouse wheel from a trackpad (macOS sends both as small, accelerated steps), so it
 * is a setting, kept for this browser. Pinch or Ctrl/⌘ + scroll always zooms; dragging always pans.
 */
export type WheelMode = "zoom" | "pan"
const WHEEL_KEY = storageKey("wheel")
const wheelListeners = new Set<() => void>()
let wheelMode: WheelMode = (() => {
  try {
    return localStorage.getItem(WHEEL_KEY) === "pan" ? "pan" : "zoom"
  } catch {
    return "zoom"
  }
})()
export function setWheelMode(m: WheelMode) {
  wheelMode = m
  try {
    localStorage.setItem(WHEEL_KEY, m)
  } catch {
    // storage blocked: it holds for this visit
  }
  wheelListeners.forEach((l) => l())
}
const subscribeWheel = (l: () => void) => (wheelListeners.add(l), () => void wheelListeners.delete(l))
export const useWheelMode = () => useSyncExternalStore(subscribeWheel, () => wheelMode)

/** The zoom bar's switch between scrolling to zoom and scrolling to pan. */
export function WheelModeButton() {
  const mode = useWheelMode()
  const label = mode === "zoom" ? "Scrolling zooms (for a mouse wheel). Press to pan with scrolling instead (for a trackpad)." : "Scrolling pans (for a trackpad). Press to zoom with scrolling instead (for a mouse wheel)."
  return (
    <button
      aria-label={mode === "zoom" ? "Scroll to zoom" : "Scroll to pan"}
      title={label}
      onClick={() => setWheelMode(mode === "zoom" ? "pan" : "zoom")}
      className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-8 items-center justify-center rounded-md transition-colors [&_svg]:size-4"
    >
      {mode === "zoom" ? <Mouse /> : <Hand />}
    </button>
  )
}

/** How much one wheel event zooms: a notch of any size is capped, so a 100px notch and a 4px step both feel right. */
export const wheelFactor = (deltaY: number, deltaMode: number) => Math.exp(-Math.max(-60, Math.min(60, deltaMode === 1 ? deltaY * 20 : deltaY)) * 0.004)

type Props = {
  view: ViewStore
  onBackgroundClick?: () => void
  worldRef: React.RefObject<HTMLDivElement | null>
  children: ReactNode
}

/**
 * Figma-style infinite canvas.
 * - Drag empty space / middle mouse / Space+drag → pan
 * - Scroll → zoom at the cursor, or pan (WheelMode); Shift + scroll and sideways scroll → pan sideways
 * - Ctrl/⌘ + scroll or trackpad pinch → zoom at the cursor
 * Interactions inside frames ([data-frame-body]) are left to the components.
 */
export function Canvas({ view, onBackgroundClick, worldRef, children }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const setView = view.set
  // The world moves without React: its place and size are written to the elements as the view changes.
  useLayoutEffect(() => {
    const apply = () => {
      const root = rootRef.current
      const world = worldRef.current
      if (!root || !world) return
      const v = view.get()
      world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`
      world.style.setProperty("--canvas-zoom", String(v.z))
      const g = 24 * v.z
      root.style.backgroundSize = `${g}px ${g}px`
      root.style.backgroundPosition = `${v.x}px ${v.y}px`
    }
    apply()
    return view.subscribe(apply)
  }, [view, worldRef])
  const [space, setSpace] = useState(false)
  const [panning, setPanning] = useState(false)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  // two-finger pinch / pan on touch screens (works over frames too)
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ dist: number; mx: number; my: number } | null>(null)
  const pinchState = () => {
    const [a, b] = [...touches.current.values()]
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }
  }
  const onTouchDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch") return
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.current.size === 2) {
      pinch.current = pinchState()
      drag.current = null
      setPanning(false)
    }
  }
  const onTouchMove = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch" || !touches.current.has(e.pointerId)) return
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const prev = pinch.current
    if (!prev || touches.current.size !== 2) return
    e.stopPropagation()
    const next = pinchState()
    const r = rootRef.current!.getBoundingClientRect()
    setView((v) => {
      const z = zoomAt(v, next.dist / prev.dist, next.mx - r.left, next.my - r.top)
      return { ...z, x: z.x + (next.mx - prev.mx), y: z.y + (next.my - prev.my) }
    })
    pinch.current = next
  }
  const onTouchUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId)
    if (touches.current.size < 2) pinch.current = null
  }

  useEffect(() => {
    const el = rootRef.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const lines = e.deltaMode === 1 ? 20 : 1
      if (e.ctrlKey || e.metaKey) {
        // trackpad pinch (sent as Ctrl + wheel) and Ctrl/⌘ + wheel
        const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0085))
        setView((v) => zoomAt(v, factor, e.clientX - r.left, e.clientY - r.top))
      } else if (e.shiftKey) {
        // Shift + wheel pans sideways (some systems already turn it into deltaX)
        const d = (e.deltaX || e.deltaY) * lines
        setView((v) => ({ ...v, x: v.x - d }))
      } else if (wheelMode === "zoom" && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        setView((v) => zoomAt(v, wheelFactor(e.deltaY, e.deltaMode), e.clientX - r.left, e.clientY - r.top))
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX * lines, y: v.y - (wheelMode === "zoom" ? 0 : e.deltaY * lines) }))
      }
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [setView])

  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA"].includes(t.tagName))
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing(e.target)) {
        if (e.target instanceof HTMLButtonElement) e.preventDefault()
        setSpace(true)
      }
    }
    const up = (e: KeyboardEvent) => e.code === "Space" && setSpace(false)
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
    }
  }, [])

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      const t = e.target as HTMLElement
      const inFrame = !!t.closest("[data-frame]")
      const forcePan = space || e.button === 1
      if ((inFrame && !forcePan) || (e.button !== 0 && e.button !== 1)) return
      e.preventDefault()
      drag.current = { x: e.clientX, y: e.clientY, moved: false }
      setPanning(true)
      ;try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* synthetic pointer */ }
    },
    [space],
  )
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || pinch.current) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true
    d.x = e.clientX
    d.y = e.clientY
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
  }
  const onPointerUp = () => {
    if (drag.current && !drag.current.moved) onBackgroundClick?.()
    drag.current = null
    setPanning(false)
  }

  return (
    <div
      ref={rootRef}
      className={cn("bg-muted relative h-full w-full touch-none overflow-hidden select-none", space && "cursor-grab", panning && "cursor-grabbing")}
      // (its size and position follow the view: set above, not here)
      style={{ backgroundImage: "radial-gradient(color-mix(in oklab, var(--muted-foreground) 35%, transparent) 1px, transparent 1px)" }}
      // The canvas pans, it never scrolls: content inside a frame calling scrollIntoView or focus() scrolls its
      // ancestors too, which would shift everything away from where the view state says it is.
      onScroll={(e) => {
        const el = e.currentTarget
        if (el.scrollTop || el.scrollLeft) el.scrollTo(0, 0)
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerDownCapture={onTouchDown}
      onPointerMoveCapture={onTouchMove}
      onPointerUpCapture={onTouchUp}
      onPointerCancelCapture={onTouchUp}
    >
      <div
        ref={worldRef}
        className={cn("absolute top-0 left-0 origin-top-left", space && "pointer-events-none")}
      >
        {children}
      </div>
      {/* other people on this page: their pointers and selections; and who is on the project */}
      <PresenceLayer view={view} rootRef={rootRef} />
      <PresenceBar />
      <Notices />
    </div>
  )
}
