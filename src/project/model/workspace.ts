/**
 * The canvas workspace, on the canvas's side (server/workspace.ts is the server's): the fixes made on the canvas and
 * not yet sent to the repo. Autofix adds to it and the canvas renders with it at once; Send to repo lists it,
 * undoes it, and sends it with everything else on one branch when the reviewer says so.
 */
import { useEffect, useSyncExternalStore } from "react"
import type { Workspace } from "../../../server/workspace"
import type { AddTokenOp, SwapOp } from "../fixes/theme-align"
import type { Op } from "../../../server/ops"

/** A hand-written button replaced by a library component (server/ops.ts › replaceButton). */
export type ReplaceButtonOp = Extract<Op, { op: "replace-button" }>

export type { Workspace, WorkspaceChange } from "../../../server/workspace"

const EMPTY: Workspace = { changes: [], files: [] }
const state = new Map<string, Workspace>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

async function call(method: string, project: string, query = "", body?: unknown): Promise<Workspace> {
  const r = await fetch(`/__canvas/workspace?project=${encodeURIComponent(project)}${query}`, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined })
  const out = (await r.json()) as Workspace & { error?: string }
  if (!r.ok) throw new Error(out.error ?? `The workspace answered ${r.status}`)
  state.set(project, out)
  emit()
  return out
}

export const workspaceApi = {
  load: (project: string) => call("GET", project).catch(() => EMPTY),
  /** A fix made on the canvas: its class swaps, on top of the changes before (the same check again replaces its own). */
  change: (project: string, change: { title: string; check?: string; ops: Array<SwapOp | AddTokenOp | ReplaceButtonOp> }) => call("POST", project, "", change),
  /** Undo one change, or all of them. */
  undo: (project: string, change?: string) => call("DELETE", project, change ? `&change=${encodeURIComponent(change)}` : ""),
}

/** The workspace as last read (for code that is not a component: what the canvas shows as fixed). */
export const workspaceOf = (project: string): Workspace => state.get(project) ?? EMPTY

/** The values the workspace has swapped for the theme's, by theme check ("theme-colours" → bg-[#fff], …). */
export function fixedValues(project: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const c of workspaceOf(project).changes) {
    const check = c.check?.split(":")[0]
    if (!check) continue
    const set = out.get(check) ?? new Set<string>()
    for (const o of c.ops) if (o.op === "swap-classes") for (const w of o.swaps) set.add(w.from)
    out.set(check, set)
  }
  return out
}

/** The workspace, kept up to date: read once, then again whenever a change is made (here or in another tab). */
export function useWorkspace(project: string): Workspace {
  useEffect(() => {
    if (!state.has(project)) void workspaceApi.load(project)
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === project && void workspaceApi.load(project)
    hot?.on("canvas:workspace", on)
    return () => hot?.off("canvas:workspace", on)
  }, [project])
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state.get(project) ?? EMPTY,
  )
}
