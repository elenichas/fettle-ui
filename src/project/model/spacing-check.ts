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

/** A frame's spacing findings reach the Editor, and its fixes go back to the frame, as these window events. */
export type SpacingReport = { entry: string; problems: import("../../preview/measure").ProblemView[] }
export type SpacingFix = { entry: string; id: string | null; value?: number }
export const fixSpacing = (d: SpacingFix) => dispatchEvent(new CustomEvent<SpacingFix>("fettle:spacing-fix", { detail: d }))
