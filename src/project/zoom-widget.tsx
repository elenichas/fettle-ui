/**
 * Zoom on the canvas itself, not in the toolbar: a small widget in the bottom-left corner (next to the sidebar when it
 * is open), with what the wheel does, zoom out, the zoom level, zoom in, and fit. The same on every canvas.
 */
import type { ReactNode } from "react"
import { Maximize, Minus, Plus } from "lucide-react"
import { WheelModeButton } from "@/canvas/canvas"

const btn = "text-muted-foreground hover:bg-accent hover:text-foreground flex size-8 items-center justify-center rounded-md [&_svg]:size-4"

export function ZoomWidget({ zoom, zoomIn, zoomOut, fit, fitLabel = "Fit (Shift+1)", left, extra }: { zoom: number; zoomIn: () => void; zoomOut: () => void; fit: () => void; fitLabel?: string; left: number; extra?: ReactNode }) {
  return (
    <div role="group" aria-label="Zoom" className="bg-background/90 absolute bottom-3 z-10 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur transition-[left] duration-200" style={{ left }}>
      <WheelModeButton />
      <button aria-label="Zoom out" title="Zoom out" onClick={zoomOut} className={btn}>
        <Minus />
      </button>
      <span className="text-muted-foreground w-11 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
      <button aria-label="Zoom in" title="Zoom in" onClick={zoomIn} className={btn}>
        <Plus />
      </button>
      {extra}
      <button aria-label={fitLabel} title={fitLabel} onClick={fit} className={btn}>
        <Maximize />
      </button>
    </div>
  )
}
