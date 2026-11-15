/**
 * Whether a project's onboarding is still running (scripts/onboard/onboard.mjs, through GET /__canvas/onboard), and
 * on which step: the canvas shows what is still being made (user flows, the map) as pending instead of leaving it
 * out. One shared poll per project, while it runs; it stops once onboarding is done or failed.
 */
import { useEffect, useState } from "react"

export type Onboarding = { state: "running" | "done" | "failed" | "choose"; step?: string }

const known = new Map<string, Onboarding | null>()
const listeners = new Map<string, Set<() => void>>()
const polling = new Set<string>()

function poll(id: string) {
  if (polling.has(id)) return
  polling.add(id)
  const tick = async () => {
    const s = await fetch(`/__canvas/onboard?id=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ state: Onboarding["state"]; steps?: Array<{ name: string; state: string }> } | null>) : undefined))
      .catch(() => undefined)
    // no answer (the dev server restarts once during onboarding): keep what is known and ask again
    if (s !== undefined) known.set(id, s && { state: s.state, step: [...(s.steps ?? [])].reverse().find((x) => x.state === "running")?.name })
    listeners.get(id)?.forEach((f) => f())
    const running = s === undefined ? known.get(id)?.state === "running" : s?.state === "running"
    if (running && listeners.get(id)?.size) setTimeout(tick, 2000)
    else polling.delete(id)
  }
  void tick()
}

/** The project's onboarding, or null when it has none (added by hand, or its record was cleared). */
export function useOnboarding(id: string): Onboarding | null | undefined {
  const [, render] = useState(0)
  useEffect(() => {
    const f = () => render((n) => n + 1)
    const set = listeners.get(id) ?? new Set()
    listeners.set(id, set)
    set.add(f)
    if (!known.has(id) || known.get(id)?.state === "running") poll(id)
    return () => void set.delete(f)
  }, [id])
  return known.get(id)
}
