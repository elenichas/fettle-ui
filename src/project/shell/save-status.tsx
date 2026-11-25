/**
 * Whether review changes reached the project: a quiet "Saving…" while they travel, and a clear bar when one did not,
 * with Retry (and Discard, to go back to what is saved). Also used when saved state could not be read.
 */
import { useEffect, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AlertTriangle, LoaderCircle, RotateCcw } from "lucide-react"
import { useStoreStatus } from "../model/store"
import { Button } from "@/components/ui/button"

/**
 * Everything the canvas tells you at the bottom of the screen goes in one stack, so notices never cover each other:
 * news from main, then background checks, then saving, then a failed save (nearest the edge, hardest to miss).
 * The stack sits above the zoom widget's row (bottom-left of every canvas), so a notice never covers its buttons.
 */
const HOST = "canvas-notices"
export function Notice({ order, children }: { order: number; children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => setHost(document.getElementById(HOST)), [])
  return host ? createPortal(<div className="pointer-events-auto flex max-w-full justify-center" style={{ order }}>{children}</div>, host) : null
}

export function SaveStatus() {
  const { saving, problems } = useStoreStatus()
  return (
    // above the canvas's dock (Wonky Watch, the Editor's toolbar) while it is open: it says its height
    <div id={HOST} className="pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-3" style={{ bottom: "calc(3.875rem + var(--canvas-dock-h, 0px))" }}>
      {problems.map((p) => (
        <div key={`${p.id}/${p.kind}`} role="alert" className="order-40 pointer-events-auto flex max-w-xl items-start gap-2 rounded-lg border border-danger/40 bg-danger/5 p-2.5 text-ui text-danger shadow-md">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1 leading-snug">{p.error}</span>
          <Button variant="outline" size="xs" onClick={p.retry}>
            <RotateCcw className="size-3.5" /> {p.kind === "load" ? "Try again" : "Retry"}
          </Button>
          {p.discard && (
            <Button variant="danger-ghost" size="xs" onClick={p.discard}>
              Discard
            </Button>
          )}
        </div>
      ))}
      {!!saving && !problems.length && (
        <div role="status" className="order-30 bg-background/95 text-muted-foreground flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs shadow-sm">
          <LoaderCircle className="size-3 animate-spin" /> Saving…
        </div>
      )}
    </div>
  )
}
