/**
 * Moving frames by hand on the canvases (Components, User flows, Map), and telling when two end up on top of each
 * other. A moved frame keeps an offset from where the canvas laid it out, remembered per canvas in this browser;
 * "Put back" forgets them. Overlaps are measured from the frames as drawn, so a frame that grows as it loads counts.
 */
import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react"
import { RotateCcw, TriangleAlert } from "lucide-react"
import { storageKey } from "@/lib/storage"
import { Button } from "@/components/ui/button"

export type Offset = { x: number; y: number }
export type Offsets = Record<string, Offset>
export type Rect = { id: string; x: number; y: number; w: number; h: number }

/** Which frames overlap another, and which: two frames that touch, or overlap by less than `tol`, do not. */
export function overlaps(rects: Rect[], tol = 4): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const add = (a: string, b: string) => out.set(a, [...(out.get(a) ?? []), b])
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]
      const b = rects[j]
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      if (w > tol && h > tol) (add(a.id, b.id), add(b.id, a.id))
    }
  return out
}

/** The offsets of the frames moved on one canvas, kept in this browser. */
export function useOffsets(key: string) {
  const storage = storageKey(key, "moved")
  const read = (): Offsets => {
    try {
      return JSON.parse(localStorage.getItem(storage) ?? "{}") as Offsets
    } catch {
      return {}
    }
  }
  const [offsets, setOffsets] = useState<Offsets>(read)
  // another project or canvas: its own offsets
  useEffect(() => setOffsets(read()), [storage]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = useCallback(
    (next: Offsets) => {
      try {
        localStorage.setItem(storage, JSON.stringify(next))
      } catch {
        // not remembered; the frames still move
      }
    },
    [storage],
  )
  const set = useCallback((id: string, o: Offset) => setOffsets((m) => ({ ...m, [id]: o })), [])
  /** Saves once a drag ends (not on every move). */
  const commit = useCallback(() => setOffsets((m) => (save(m), m)), [save])
  const reset = useCallback(() => (setOffsets({}), save({})), [save])
  return { offsets, set, commit, reset }
}

const INTERACTIVE = "button, a, input, textarea, select, [contenteditable='true'], [data-no-drag]"

/**
 * Starts moving a frame from a pointer press on it, once the pointer has moved a few pixels (a press that does not
 * move is still a click, which selects). Not from a control on the frame, and not inside the live preview (an
 * iframe gets its own pointer events). Distances are divided by the zoom, so the frame stays under the pointer.
 */
export function startDrag(e: React.PointerEvent, zoom: number, from: Offset | undefined, move: (o: Offset) => void, end: () => void) {
  if (e.button !== 0 || e.altKey) return
  const t = e.target as HTMLElement
  if (t.closest(INTERACTIVE) && !t.closest("[data-drag-handle]")) return
  const el = e.currentTarget as HTMLElement
  const id = e.pointerId
  const sx = e.clientX
  const sy = e.clientY
  const base = from ?? { x: 0, y: 0 }
  let on = false
  // held from the press: selecting the frame hands its live preview the pointer, which would swallow the moves
  try {
    el.setPointerCapture(id)
  } catch {
    // a synthetic pointer: it still moves while over the canvas
  }
  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    if (!on) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return
      on = true
      document.body.style.cursor = "grabbing"
      document.body.style.userSelect = "none"
    }
    move({ x: Math.round(base.x + (ev.clientX - sx) / zoom), y: Math.round(base.y + (ev.clientY - sy) / zoom) })
  }
  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerup", onUp)
    window.removeEventListener("pointercancel", onUp)
    document.body.style.cursor = ""
    document.body.style.userSelect = ""
    if (on) end()
  }
  window.addEventListener("pointermove", onMove)
  window.addEventListener("pointerup", onUp)
  window.addEventListener("pointercancel", onUp)
}

/**
 * The frames ([data-frame]) in the world layer that overlap another, measured as drawn. Measured again when `key`
 * changes (a move, another page) and when a frame changes size (a preview that loads taller).
 */
export function useOverlaps(world: RefObject<HTMLElement | null>, key: unknown): Map<string, string[]> {
  const [found, setFound] = useState<Map<string, string[]>>(new Map())
  const [tick, setTick] = useState(0)
  useLayoutEffect(() => {
    const el = world.current
    if (!el) return
    const frames = [...el.querySelectorAll<HTMLElement>("[data-frame]")]
    const rects = frames.map((f) => {
      const r = f.getBoundingClientRect()
      return { id: f.dataset.frame!, x: r.left, y: r.top, w: r.width, h: r.height }
    })
    const next = overlaps(rects.filter((r) => r.w > 0 && r.h > 0))
    setFound((prev) => (same(prev, next) ? prev : next))
  }, [world, key, tick])
  useEffect(() => {
    const el = world.current
    if (!el || typeof ResizeObserver === "undefined") return
    let raf = 0
    const ro = new ResizeObserver(() => (cancelAnimationFrame(raf), (raf = requestAnimationFrame(() => setTick((t) => t + 1)))))
    for (const f of el.querySelectorAll("[data-frame]")) ro.observe(f)
    return () => (ro.disconnect(), cancelAnimationFrame(raf))
  }, [world, key])
  return found
}

const same = (a: Map<string, string[]>, b: Map<string, string[]>) => a.size === b.size && [...a].every(([k, v]) => b.get(k)?.join() === v.join())

/** Says how many frames were moved and how many overlap, with a way to put them all back. Clear of the sidebar (left-chrome). */
export function MovedBar({ moved, overlapping, onReset }: { moved: number; overlapping: number; onReset: () => void }) {
  if (!moved && !overlapping) return null
  return (
    <div className="left-chrome pointer-events-none right-3 absolute bottom-4 flex justify-center transition-[left] duration-200">
      <div className="bg-background/95 pointer-events-auto flex items-center gap-2 rounded-xl border p-1 pl-3 text-ui shadow-sm backdrop-blur">
        {!!overlapping && (
          <span className="text-danger flex items-center gap-1.5 font-semibold">
            <TriangleAlert className="size-4" aria-hidden="true" /> {overlapping} frames overlap
          </span>
        )}
        {!!moved && !!overlapping && <span className="bg-border h-4 w-px" />}
        {!!moved && <span className="text-muted-foreground">{moved} moved</span>}
        {!!moved && (
          <Button variant="ghost" size="compact" onClick={onReset} title="Put every frame back where the canvas laid it out">
            <RotateCcw aria-hidden="true" /> Put back
          </Button>
        )}
      </div>
    </div>
  )
}
