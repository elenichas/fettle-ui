/**
 * Zoom on the canvas itself, not in the toolbar: a small widget in the bottom-left corner (next to the sidebar when it
 * is open), with what the wheel does, zoom out, the zoom level, zoom in, and fit. The same on every canvas.
 */
import type { ReactNode } from "react"
import { Maximize, Minus, Plus } from "lucide-react"
import { WheelModeButton, useViewValue, zoomAt, type ViewStore } from "@/canvas/canvas"
import { Button } from "@/components/ui/button"


export function ZoomWidget({ view, fit, fitLabel = "Fit (Shift+1)", extra }: { view: ViewStore; fit: () => void; fitLabel?: string; extra?: ReactNode }) {
  // only the number shown: the widget renders again when the percentage changes, not on every step of a pan
  const percent = useViewValue(view, (v) => Math.round(v.z * 100))
  const zoomBy = (factor: number) => view.set((v) => zoomAt(v, factor, window.innerWidth / 2, window.innerHeight / 2))
  const zoomIn = () => zoomBy(1.2)
  const zoomOut = () => zoomBy(1 / 1.2)
  return (
    <div role="group" aria-label="Zoom" className="bg-background/90 left-chrome absolute bottom-3 z-10 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur transition-[left] duration-200">
      <WheelModeButton />
      <Button variant="ghost" size="icon-sm" aria-label="Zoom out" tooltip="Zoom out" onClick={zoomOut} className="text-muted-foreground">
        <Minus />
      </Button>
      <span className="text-muted-foreground w-11 text-center text-xs tabular-nums">{percent}%</span>
      <Button variant="ghost" size="icon-sm" aria-label="Zoom in" tooltip="Zoom in" onClick={zoomIn} className="text-muted-foreground">
        <Plus />
      </Button>
      {extra}
      <Button variant="ghost" size="icon-sm" aria-label={fitLabel} tooltip={fitLabel} onClick={fit} className="text-muted-foreground">
        <Maximize />
      </Button>
    </div>
  )
}
