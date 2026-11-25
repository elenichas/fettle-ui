/**
 * Wonky Watch (the spacing check), on or off for you (kept in this browser): on the selected component or screen, the
 * blueprint drawn as you point at things, and what is off, in red, with its fixes to press right there on the canvas.
 */
import { useSyncExternalStore } from "react"

const KEY = "fettle:spacing-check"
const read = () => {
  try {
    return localStorage.getItem(KEY) === "1"
  } catch {
    return false
  }
}
let on = read()
const subs = new Set<() => void>()

export const spacingCheck = {
  get: () => on,
  set(next: boolean) {
    on = next
    try {
      localStorage.setItem(KEY, next ? "1" : "0")
    } catch {
      /* not kept: it still applies now */
    }
    for (const f of subs) f()
  },
  subscribe(f: () => void) {
    subs.add(f)
    return () => void subs.delete(f)
  },
}

export const useSpacingCheck = () => useSyncExternalStore(spacingCheck.subscribe, spacingCheck.get)

/**
 * A frame's findings reach Wonky Watch's widget, and its fixes and selections go back to the frame, as these window
 * events. `frame` names one frame of the component (one per width): the widget follows the first that reports, and
 * its fixes go to that frame alone (a fix measured at one width is not right at another).
 */
export type SpacingScope = { selector: string; name: string; path: Array<{ selector: string; name: string }> }
export type SpacingReport = { entry: string; frame: string; problems: import("../../preview/measure").ProblemView[]; scope: SpacingScope | null }
export type SpacingFix = { entry: string; frame?: string; id: string | null; value?: number }
export const fixSpacing = (d: SpacingFix) => dispatchEvent(new CustomEvent<SpacingFix>("fettle:spacing-fix", { detail: d }))
/** Select an element in the frame (from the widget's path or its list of findings). */
export type SpacingPick = { entry: string; frame?: string; selector: string }
export const pickSpacing = (d: SpacingPick) => dispatchEvent(new CustomEvent<SpacingPick>("fettle:spacing-pick", { detail: d }))
/** Mark an element in the frame while its finding is pointed at in the widget (null: none). */
export const markSpacing = (entry: string, selector: string | null) => dispatchEvent(new CustomEvent("fettle:mark", { detail: { entry, selector } }))
