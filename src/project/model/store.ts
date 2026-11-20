/**
 * Review state shared by everyone on the project (and by every canvas): saved by the dev server in
 * src/projects/<id>/review/<key>.json, so it lives in git next to the drafts and placements, not in one browser.
 * Every canvas tab gets a change as soon as it is saved.
 *
 * A change is sent as per-record operations, applied by the server to what it has now (two people changing different
 * records both keep theirs), and acknowledged: until the server says it is saved, it is "saving"; if it fails, the
 * change stays on screen marked unsaved, with Retry (SaveStatus shows it). State that could not be read is never
 * written over.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { diffOps, problemsOf, type StoreOp } from "./store-schema"
import { storageKey } from "@/lib/storage"

const tab = Math.random().toString(36).slice(2)
/** Last known values, so plain functions (the export, the brief) can read them synchronously. */
const cache = new Map<string, unknown>()
export const readStored = <T,>(project: string, key: string, empty: T): T => (cache.get(`${project}/${key}`) as T | undefined) ?? empty
/**
 * Every hook on the same value in this tab (the panel that settles a finding, the card that counts it): a change made
 * in one shows in all of them at once. (Other tabs hear of it from the server.)
 */
type Peer = (v: unknown, confirmed: boolean) => void
const peers = new Map<string, Set<Peer>>()
const tell = (id: string, self: Peer, v: unknown, confirmed: boolean) => peers.get(id)?.forEach((p) => p !== self && p(v, confirmed))

/* ─── save status, for the whole page ─── */

export type StoreProblem = { id: string; key: string; kind: "save" | "load"; error: string; retry: () => void; discard?: () => void }
type Status = { saving: number; problems: StoreProblem[] }
let status: Status = { saving: 0, problems: [] }
const listeners = new Set<() => void>()
const emit = (next: Status) => ((status = next), listeners.forEach((l) => l()))
const problem = (p: StoreProblem | null, id: string, kind: StoreProblem["kind"]) => emit({ ...status, problems: [...status.problems.filter((x) => !(x.id === id && x.kind === kind)), ...(p ? [p] : [])] })
export const useStoreStatus = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => status)

/** What each kind of review state is called, in messages. */
const LABEL: Record<string, string> = { dispositions: "settled findings", decisions: "decisions", triage: "filed issues", policies: "fix policies", consolidation: "consolidation plan", merges: "merges", "logic-settled": "settled logic findings" }
const labelOf = (key: string) => LABEL[key] ?? key
const url = (project: string, key: string) => `/__canvas/store?project=${encodeURIComponent(project)}&key=${encodeURIComponent(key)}`
async function load(project: string, key: string): Promise<unknown> {
  const r = await fetch(url(project, key))
  const body = await r.json().catch(() => ({ error: `the server answered ${r.status}` }))
  if (!r.ok) throw new Error(body.error ?? `the server answered ${r.status}`)
  const bad = problemsOf(key, body.value)
  if (bad.length) throw new Error(`it is not in the expected shape: ${bad.slice(0, 3).join("; ")}`)
  return body.value
}
async function patch(project: string, key: string, ops: StoreOp[]): Promise<unknown> {
  const r = await fetch(url(project, key), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ops, from: tab }) })
  const body = await r.json().catch(() => ({ error: `the server answered ${r.status}` }))
  if (!r.ok) throw new Error(body.error ?? `the server answered ${r.status}`)
  return body.value
}

// leaving with a change that is not saved loses it: ask first
if (typeof window !== "undefined")
  window.addEventListener("beforeunload", (e) => {
    if (status.saving || status.problems.some((p) => p.kind === "save")) e.preventDefault()
  })

/**
 * A value of the project's review state. `legacy` is the localStorage key it used to live in: its contents move to
 * the project the first time (and the old copy is removed only once the server has them).
 * Returns [value, set, loaded].
 */
export function useStored<T>(project: string, key: string, empty: T, legacy?: string) {
  const id = `${project}/${key}`
  const [value, setValue] = useState<T>(() => (cache.get(id) as T | undefined) ?? empty)
  const [loaded, setLoaded] = useState(cache.has(id))
  const latest = useRef(value)
  latest.current = value
  /** What the server last confirmed: a failed change is measured from here, so Retry sends all of it. */
  const confirmed = useRef<unknown>(cache.get(id) ?? empty)
  const readable = useRef(cache.has(id))
  const seq = useRef(0)

  // another hook on this value changed it, or heard the server confirm it
  const peer = useRef<Peer>(() => {})
  peer.current = (v, isConfirmed) => {
    if (isConfirmed) confirmed.current = v
    latest.current = v as T
    setValue(v as T)
  }
  const me = useRef<Peer>((v, c) => peer.current(v, c)).current
  useEffect(() => {
    const set = peers.get(id) ?? new Set<Peer>()
    peers.set(id, set.add(me))
    return () => void set.delete(me)
  }, [id, me])
  const apply = (v: unknown) => {
    cache.set(id, v)
    confirmed.current = v
    setValue(v as T)
    tell(id, me, v, true)
  }

  const pull = useCallback(async () => {
    try {
      let v = await load(project, key)
      if (v === null && legacy) {
        try {
          const old = localStorage.getItem(legacy)
          if (old) {
            const moved = JSON.parse(old)
            v = await patch(project, key, [{ path: [], value: moved }])
            localStorage.removeItem(legacy)
          }
        } catch {
          /* nothing to move, or the move failed: the local copy stays for next time */
        }
      }
      readable.current = true
      problem(null, id, "load")
      apply(v ?? empty)
      setLoaded(true)
    } catch (e) {
      readable.current = false
      setLoaded(true)
      problem({ id, key, kind: "load", error: `The project's ${labelOf(key)} could not be read: ${(e as Error).message}. Nothing is saved to them until they can be read.`, retry: () => void pull() }, id, "load")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, key, legacy, id])

  useEffect(() => {
    void pull()
    const hot = import.meta.hot
    const on = (d: { project: string; key: string; from?: string }) => d.project === project && d.key === key && d.from !== tab && void pull()
    hot?.on("canvas:store", on)
    return () => hot?.off("canvas:store", on)
  }, [project, key, pull])

  const send = useCallback(
    async (next: unknown) => {
      const n = ++seq.current
      const ops = diffOps(confirmed.current, next)
      if (!ops.length) return problem(null, id, "save")
      emit({ ...status, saving: status.saving + 1 })
      try {
        const saved = await patch(project, key, ops)
        // the server's value includes other people's changes; a newer local change wins on screen until it is saved too
        confirmed.current = saved
        if (n === seq.current) apply(saved)
        problem(null, id, "save")
      } catch (e) {
        problem(
          {
            id,
            key,
            kind: "save",
            error: `Your change to the ${labelOf(key)} is not saved: ${(e as Error).message}`,
            retry: () => void send(latest.current),
            discard: () => (problem(null, id, "save"), void pull()),
          },
          id,
          "save",
        )
      } finally {
        emit({ ...status, saving: Math.max(0, status.saving - 1) })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, key, id, pull],
  )

  const set = useCallback(
    (fn: T | ((prev: T) => T)) => {
      const next = typeof fn === "function" ? (fn as (p: T) => T)(latest.current) : fn
      if (!readable.current) {
        // the saved state could not be read: writing now would replace it
        problem({ id, key, kind: "save", error: `Not saved: the project's ${labelOf(key)} could not be read, and saving now would replace them.`, retry: () => void pull() }, id, "save")
        return
      }
      latest.current = next
      cache.set(id, next)
      setValue(next)
      tell(id, me, next, false)
      void send(next)
    },
    [id, key, send, pull, me],
  )
  return [value, set, loaded] as const
}

/**
 * Whether the canvases sidebar starts open: as the person left it, except on a narrow window (a phone), where it would
 * leave the canvas too little room, so it starts closed there.
 */
export function sidebarStartsOpen() {
  if (typeof window === "undefined") return true
  if (window.innerWidth < 900) return false
  try {
    return localStorage.getItem(storageKey("sidebar")) !== "false"
  } catch {
    return true
  }
}
