/**
 * Work still running for a project, and which canvases it will change, so each canvas's tab (toolbar and sidebar) can
 * say it is not final yet: the background checks (components → Components and the Audit), onboarding's later steps.
 * Whoever runs the work reports it here and clears it when done.
 */
import { useSyncExternalStore } from "react"
import type { CanvasId } from "./canvas-switch"

export type PendingWork = { /** who reports it, so it can update or clear its own */ key: string; canvases: CanvasId[]; /** what is happening, in a few words */ label: string }

let all: Record<string, PendingWork[]> = {}
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())

/** Report work for a project (replacing that key's earlier report), or clear it with null. */
export function setPending(project: string, key: string, work: Omit<PendingWork, "key"> | null) {
  const rest = (all[project] ?? []).filter((w) => w.key !== key)
  all = { ...all, [project]: work ? [...rest, { key, ...work }] : rest }
  emit()
}

const none: PendingWork[] = []
export function usePending(project: string): PendingWork[] {
  return useSyncExternalStore(
    (f) => (listeners.add(f), () => void listeners.delete(f)),
    () => all[project] ?? none,
  )
}

/** Labels of the work that will change a canvas. */
export const pendingFor = (work: PendingWork[], canvas: CanvasId) => work.filter((w) => w.canvases.includes(canvas)).map((w) => w.label)
