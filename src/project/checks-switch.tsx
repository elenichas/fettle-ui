/**
 * Which check results the screens of the User flows and Map canvases show: component checks (each screen's
 * accessibility chip and its notes), logic checks (can the user get on and back), both, or neither. Neither at
 * first, so the screens read as the app; the choice is remembered per canvas.
 */
import { useState } from "react"
import { Accessibility, Route } from "lucide-react"
import { cn } from "@/lib/utils"

export type ChecksShown = { components: boolean; logic: boolean }

const KEY = (canvas: string) => `motioncn:${canvas}:checks`

/** Stored as "components,logic"; the old switch stored "1" (both on) or "0" (both off). */
export function parseShown(raw: string | null): ChecksShown {
  if (raw === "1") return { components: true, logic: true }
  const parts = (raw ?? "").split(",")
  return { components: parts.includes("components"), logic: parts.includes("logic") }
}

export const serializeShown = (s: ChecksShown) => [s.components && "components", s.logic && "logic"].filter(Boolean).join(",")

/**
 * What the selected screen's panel shows. It follows the toolbar, but with both off it shows both: selecting a
 * screen is asking about it.
 */
export const panelShows = (s: ChecksShown): ChecksShown => (s.components || s.logic ? s : { components: true, logic: true })

export function useChecksShown(canvas: "flows" | "map"): [ChecksShown, (s: ChecksShown) => void] {
  const [shown, setShown] = useState<ChecksShown>(() => {
    try {
      return parseShown(localStorage.getItem(KEY(canvas)))
    } catch {
      return { components: false, logic: false }
    }
  })
  const set = (s: ChecksShown) => {
    setShown(s)
    try {
      localStorage.setItem(KEY(canvas), serializeShown(s))
    } catch {
      // not remembered; it still switches
    }
  }
  return [shown, set]
}

export function ChecksSwitch({ shown, set }: { shown: ChecksShown; set: (s: ChecksShown) => void }) {
  const pill = (on: boolean) =>
    cn("flex h-6 items-center gap-1 rounded px-2 text-[12px] font-medium transition-colors [&_svg]:size-3.5", on ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground")
  return (
    <div role="group" aria-label="Checks shown on the screens" className="flex h-8 items-center gap-1 rounded-md px-1">
      <span className="text-muted-foreground px-1 text-sm font-medium">Checks</span>
      <button
        aria-pressed={shown.components}
        onClick={() => set({ ...shown, components: !shown.components })}
        title={shown.components ? "Hide the component checks on the screens" : "Show the component checks on each screen: accessibility issues and what to look at by eye"}
        className={pill(shown.components)}
      >
        <Accessibility aria-hidden="true" /> Components
      </button>
      <button
        aria-pressed={shown.logic}
        onClick={() => set({ ...shown, logic: !shown.logic })}
        title={shown.logic ? "Hide the logic checks on the screens" : "Show the logic checks on each screen: no way back, dead ends, buttons that do nothing"}
        className={pill(shown.logic)}
      >
        <Route aria-hidden="true" /> Logic
      </button>
    </div>
  )
}
