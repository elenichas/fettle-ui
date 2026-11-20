/**
 * The code of every fix made on the canvas and not yet sent (a project's drafts), on the canvas's side. What a fix no
 * longer has is not open any more, wherever it is counted: on the component, and on the Theme, which counts every place
 * in the app (pages.ts). Read once, then again whenever a fix is made, changed or taken back.
 */
import { useEffect, useSyncExternalStore } from "react"

type Codes = Record<string, string>
const EMPTY: Codes = {}
const state = new Map<string, Codes>()
const listeners = new Set<() => void>()

export const draftCodes = {
  load: (project: string) =>
    fetch(`/__canvas/draft-codes?project=${encodeURIComponent(project)}`)
      .then((r) => (r.ok ? (r.json() as Promise<Codes>) : EMPTY), () => EMPTY)
      .then((codes) => {
        state.set(project, codes)
        listeners.forEach((l) => l())
      }),
}

/** The fixes' code as last read, by draft key (for code that is not a component). */
export const draftCodesOf = (project: string): Codes => state.get(project) ?? EMPTY

export function useDraftCodes(project: string): Codes {
  useEffect(() => {
    if (!state.has(project)) void draftCodes.load(project)
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === project && void draftCodes.load(project)
    hot?.on("canvas:history", on)
    hot?.on("canvas:autofix", on)
    return () => {
      hot?.off("canvas:history", on)
      hot?.off("canvas:autofix", on)
    }
  }, [project])
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => draftCodesOf(project),
  )
}

/** A line of the code has every one of these classes. */
export const lineHas = (code: string, classes: string[]) =>
  code.split("\n").some((line) =>
    // a whole class, between spaces, quotes or braces: one with brackets in it (shadow-[0_0_rgba(0,0,0,0.1)]) included
    classes.every((c) => new RegExp(`(?:^|[\\s"'\`{}])${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[\\s"'\`{}])`).test(line)),
  )
