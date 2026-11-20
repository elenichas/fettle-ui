/**
 * Draft fix for GuestCounter.
 * Copied from src/components/guest-counter.tsx:7. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import { useState } from "react"

export function GuestCounter() {
  const [n, setN] = useState(2)
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm font-medium text-foreground">Guests</span>
      <div className="flex items-center gap-3">
        <button type="button" aria-label="Fewer guests" onClick={() => setN(Math.max(1, n - 1))} className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-foreground">
          −
        </button>
        <span className="w-4 text-center text-sm text-foreground">{n}</span>
        <button aria-label="plus-button" type="button" onClick={() => setN(n + 1)} className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-foreground">
          <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true"><path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.5" /></svg>
        </button>
      </div>
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { GuestCounter }
