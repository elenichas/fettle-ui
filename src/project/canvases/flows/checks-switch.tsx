/**
 * Which check results the screens of the Journeys canvas show: component checks (each screen's
 * accessibility chip and its notes), logic checks (can the user get on and back), both, or neither. Neither at
 * first, so the screens read as the app; the choice is remembered per canvas.
 */
import { useState } from "react"
import { Accessibility, Route } from "lucide-react"
import { storageKey } from "@/lib/storage"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export type ChecksShown = { components: boolean; logic: boolean }

const KEY = (canvas: string) => storageKey(canvas, "checks")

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

export function useChecksShown(canvas: "journeys"): [ChecksShown, (s: ChecksShown) => void] {
  const [shown, setShown] = useState<ChecksShown>(() => {
    try {
      // (what the Map remembered, before it became Journeys)
      return parseShown(localStorage.getItem(KEY(canvas)) ?? localStorage.getItem(KEY("map")))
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
  const value = [shown.components && "components", shown.logic && "logic"].filter((x): x is string => !!x)
  return (
    <div className="flex h-8 items-center gap-2 px-1">
      <span className="text-muted-foreground px-1 text-sm font-medium">Checks</span>
      <ToggleGroup
        type="multiple"
        size="sm"
        value={value}
        onValueChange={(v) => set({ components: v.includes("components"), logic: v.includes("logic") })}
        aria-label="Checks shown on the screens"
      >
        <ToggleGroupItem
          value="components"
          title={shown.components ? "Hide the component checks on the screens" : "Show the component checks on each screen: accessibility issues and what to look at by eye"}
        >
          <Accessibility aria-hidden="true" /> Components
        </ToggleGroupItem>
        <ToggleGroupItem
          value="logic"
          title={shown.logic ? "Hide the logic checks on the screens" : "Show the logic checks on each screen: no way back, dead ends, buttons that do nothing"}
        >
          <Route aria-hidden="true" /> Logic
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}
