/**
 * Review state shared by everyone on the project (and by both canvases): saved by the dev server in
 * src/projects/<id>/review/<key>.json, so it lives in git next to the drafts and placements, not in one browser.
 * Every canvas tab gets a change as soon as it is saved.
 */
import { useCallback, useEffect, useRef, useState } from "react"

const tab = Math.random().toString(36).slice(2)
/** Last known values, so plain functions (the export, the brief) can read them synchronously. */
const cache = new Map<string, unknown>()
export const readStored = <T,>(project: string, key: string, empty: T): T => (cache.get(`${project}/${key}`) as T | undefined) ?? empty

async function load(project: string, key: string): Promise<unknown> {
  const r = await fetch(`/__canvas/store?project=${encodeURIComponent(project)}&key=${encodeURIComponent(key)}`)
  if (!r.ok) throw new Error(`could not load ${key}`)
  return (await r.json()).value
}
function save(project: string, key: string, value: unknown) {
  return fetch(`/__canvas/store?project=${encodeURIComponent(project)}&key=${encodeURIComponent(key)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value, from: tab }),
  })
}

/**
 * A value of the project's review state. `legacy` is the localStorage key it used to live in: its contents move to
 * the project the first time, so nothing decided before is lost.
 */
export function useStored<T>(project: string, key: string, empty: T, legacy?: string) {
  const id = `${project}/${key}`
  const [value, setValue] = useState<T>(() => (cache.get(id) as T | undefined) ?? empty)
  const [loaded, setLoaded] = useState(cache.has(id))
  const latest = useRef(value)
  latest.current = value

  useEffect(() => {
    let alive = true
    const pull = () =>
      load(project, key).then(
        (v) => {
          if (!alive) return
          if (v === null && legacy) {
            try {
              const old = localStorage.getItem(legacy)
              if (old) {
                v = JSON.parse(old)
                void save(project, key, v)
                localStorage.removeItem(legacy)
              }
            } catch {
              /* nothing to move */
            }
          }
          const next = (v ?? empty) as T
          cache.set(id, next)
          setValue(next)
          setLoaded(true)
        },
        () => alive && setLoaded(true),
      )
    void pull()
    const hot = import.meta.hot
    const on = (d: { project: string; key: string; from?: string }) => d.project === project && d.key === key && d.from !== tab && void pull()
    hot?.on("canvas:store", on)
    return () => {
      alive = false
      hot?.off("canvas:store", on)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, key])

  const set = useCallback(
    (fn: T | ((prev: T) => T)) => {
      const next = typeof fn === "function" ? (fn as (p: T) => T)(latest.current) : fn
      latest.current = next
      cache.set(id, next)
      setValue(next)
      void save(project, key, next)
    },
    [project, key, id],
  )
  return [value, set, loaded] as const
}
