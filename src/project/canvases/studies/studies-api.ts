/** The Studies canvas's data: scenarios, where the app runs, runs and reports, from /__canvas/studies/*. */
import { useCallback, useEffect, useState } from "react"
import type { AgentSpec, StudyRun } from "./run"
import type { Scenario } from "./scenario"
import type { JourneyMeasure } from "./journey-metrics"
import type { AltBrief, AltFile } from "./alternatives"

export type ScenarioFile = { scenario: Scenario; problems: string[]; file: string }
export type RunSummary = { id: string; slug: string; title: string; state: StudyRun["state"]; startedAt: string; endedAt?: string; tally: string; outcomes: Array<string | null>; costUsd: number }
export type Settings = {
  source: "dev" | "build" | "link"
  dev: string
  build: string
  preview: string
  env: string
  link: string
  bypassHeader: string
  /** "•••" when one is saved: the canvas never sees it. */
  bypassToken: string
  account: { username: string; password: string; note: string }
  setupAt?: string
  saved: boolean
}

async function call<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await fetch(`/__canvas/studies/${path}`, { ...init, headers: init?.json ? { "Content-Type": "application/json" } : undefined, body: init?.json ? JSON.stringify(init.json) : init?.body })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(body.error ?? `${r.status}`), { body })
  return body as T
}
const q = (project: string, more: Record<string, string> = {}) => `?${new URLSearchParams({ project, ...more })}`

export const studiesApi = {
  saveScenario: (project: string, scenario: Scenario) => call<{ scenarios: ScenarioFile[] }>(`scenarios${q(project)}`, { method: "PUT", json: { scenario } }),
  addScenarios: (project: string, scenarios: Scenario[]) => call<{ added: string[]; kept: string[]; scenarios: ScenarioFile[] }>(`scenarios${q(project)}`, { method: "POST", json: { scenarios } }),
  deleteScenario: (project: string, slug: string) => call(`scenarios${q(project, { slug })}`, { method: "DELETE" }),
  saveSettings: (project: string, settings: Partial<Settings>) => call<{ settings: Settings; live: boolean }>(`settings${q(project)}`, { method: "PUT", json: { settings } }),
  run: (project: string, slug: string, agents: AgentSpec[], concurrency: number, confirmLive = false) => call<{ id: string }>(`run${q(project)}`, { method: "POST", json: { slug, agents, concurrency, confirmLive } }),
  stop: (project: string, id: string) => call(`stop${q(project, { id })}`, { method: "POST" }),
  deleteRun: (project: string, id: string) => call(`run${q(project, { id })}`, { method: "DELETE" }),
  getRun: (project: string, id: string) => call<{ run: StudyRun }>(`run${q(project, { id })}`).then((r) => r.run),
}
export const shotUrl = (project: string, run: string, file: string) => `/__canvas/studies/shot${q(project, { id: run, file })}`

/** Everything the canvas lists, kept fresh when the server says something changed. */
export function useStudies(project: string) {
  const [data, setData] = useState<{ claude: boolean | null; running: string[]; settings: Settings | null; live: boolean; scenarios: ScenarioFile[]; runs: RunSummary[]; error?: string }>({ claude: null, running: [], settings: null, live: false, scenarios: [], runs: [] })
  const load = useCallback(async () => {
    try {
      const [status, settings, scenarios, runs] = await Promise.all([
        call<{ claude: boolean; running: string[] }>(`status${q(project)}`),
        call<{ settings: Settings; live: boolean }>(`settings${q(project)}`),
        call<{ scenarios: ScenarioFile[] }>(`scenarios${q(project)}`),
        call<{ runs: RunSummary[] }>(`runs${q(project)}`),
      ])
      setData({ claude: status.claude, running: status.running, settings: settings.settings, live: settings.live, scenarios: scenarios.scenarios, runs: runs.runs })
    } catch (e) {
      setData((d) => ({ ...d, error: String((e as Error).message) }))
    }
  }, [project])
  useEffect(() => {
    void load()
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === project && void load()
    hot?.on("canvas:studies", on)
    return () => hot?.off("canvas:studies", on)
  }, [project, load])
  return { ...data, reload: load }
}

/** One run, live while it runs (the server says when it changes; a slow poll in case a message is missed). */
export function useRun(project: string, id: string | null) {
  const [run, setRun] = useState<StudyRun | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    setRun(null)
    setMissing(false)
    if (!id) return
    let alive = true
    let pending = false
    const load = () => {
      if (pending) return
      pending = true
      studiesApi
        .getRun(project, id)
        .then(
          (r) => {
            if (!alive) return
            setRun(r)
            // a finished run does not change: no more polling
            if (r.state !== "starting" && r.state !== "running") clearInterval(poll)
          },
          () => alive && setMissing(true),
        )
        .finally(() => (pending = false))
    }
    const poll = setInterval(load, 4000)
    load()
    const hot = import.meta.hot
    const on = (d: { project: string; id: string }) => d.project === project && d.id === id && load()
    hot?.on("canvas:study", on)
    return () => {
      alive = false
      clearInterval(poll)
      hot?.off("canvas:study", on)
    }
  }, [project, id])
  return { run, missing }
}

/* ───────────── Journey studies: measures, and alternative journeys ───────────── */

export type AltJobState = { flow: string; state: "running" | "done" | "error"; startedAt: string; endedAt?: string; made?: string[]; summary?: string; error?: string }

export const journeysApi = {
  saveMeasure: (project: string, key: string, measure: JourneyMeasure) => call(`journeys${q(project)}`, { method: "PUT", json: { key, measure } }),
  makeAlternatives: (project: string, brief: AltBrief) => call(`alternatives${q(project)}`, { method: "POST", json: { brief } }),
  deleteAlternative: (project: string, flow: string, alt: string) => call(`alternatives${q(project, { flow, alt })}`, { method: "DELETE" }),
}

/** What was measured on the journeys, and the alternatives of every journey, kept fresh as the server says. */
export function useJourneyStudies(project: string, flow?: string) {
  const [data, setData] = useState<{ measures: Record<string, JourneyMeasure>; alternatives: AltFile[]; job: AltJobState | null; claude: boolean | null; loaded: boolean }>({ measures: {}, alternatives: [], job: null, claude: null, loaded: false })
  const load = useCallback(async () => {
    try {
      const [m, a] = await Promise.all([call<{ measures: Record<string, JourneyMeasure> }>(`journeys${q(project)}`), call<{ alternatives: AltFile[]; job: AltJobState | null; claude: boolean }>(`alternatives${q(project, flow ? { flow } : {})}`)])
      setData({ measures: m.measures, alternatives: a.alternatives, job: a.job, claude: a.claude, loaded: true })
    } catch {
      setData((d) => ({ ...d, loaded: true }))
    }
  }, [project, flow])
  useEffect(() => {
    void load()
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === project && void load()
    hot?.on("canvas:journey-studies", on)
    return () => hot?.off("canvas:journey-studies", on)
  }, [project, load])
  return { ...data, reload: load }
}
