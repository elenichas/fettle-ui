/**
 * The bottom of the canvas: one row for the small bars that float there, laid out together so none hides another.
 * In the middle, who is on the project and what joins it (frames moved or overlapping, a hint); at the right end, the
 * badge legend. Clear of the zoom controls on the left, and of the details panel on the right while it is open.
 * Each joins it with <InTray> (or <InTray end>).
 */
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"

const MIDDLE = "canvas-tray"
const END = "canvas-tray-end"

export function CanvasTray({ children }: { children?: React.ReactNode }) {
  return (
    <div className="left-chrome pointer-events-none absolute right-3 bottom-3 z-10 flex items-end gap-2 transition-[left,right] duration-200 [body:has([data-detail-panel])_&]:right-panel">
      {/* the zoom controls' place (zoom-widget.tsx, drawn by the toolbar) */}
      <div className="w-52 shrink-0 max-sm:hidden" aria-hidden="true" />
      <div id={MIDDLE} className="flex min-w-0 flex-1 flex-wrap-reverse items-end justify-center gap-2">
        {children}
      </div>
      <div id={END} className="flex shrink-0 items-end justify-end empty:hidden" />
    </div>
  )
}

/** Drawn in the canvas's bottom row (once the canvas has drawn it): in the middle, or with `end` at the right end. */
export function InTray({ children, end }: { children: React.ReactNode; end?: boolean }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    let raf = 0
    const find = () => {
      const el = document.getElementById(end ? END : MIDDLE)
      if (el) setHost(el)
      else raf = requestAnimationFrame(find)
    }
    find()
    return () => cancelAnimationFrame(raf)
  }, [end])
  return host ? createPortal(children, host) : null
}
