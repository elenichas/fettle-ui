/**
 * Study runs on this machine: <state>/studies/runs/<project>/<run id>/run.json and shots/. The runs going on now are
 * kept on globalThis, so an in-process restart of the dev server still knows them; a run the process lost is marked
 * stopped when it is next read.
 */
import fs from "node:fs"
import path from "node:path"
import type { StudyRun } from "../../src/project/canvases/studies/run.ts"
import { tally } from "../../src/project/canvases/studies/report.ts"
import { stateDir } from "../paths.ts"

const runsDir = (project: string) => path.join(stateDir, "studies", "runs", project)
export const runDir = (project: string, id: string) => path.join(runsDir(project), id)
export const isRunId = (id: string) => /^[\w-]{1,120}$/.test(id)

type Active = { run: StudyRun; stop: () => void }
const g = globalThis as { __fettleStudies?: Map<string, Active> }
const active = (g.__fettleStudies ??= new Map<string, Active>())
const key = (project: string, id: string) => `${project}/${id}`

export const setActive = (r: StudyRun, stop: () => void) => active.set(key(r.project, r.id), { run: r, stop })
export const clearActive = (r: StudyRun) => active.delete(key(r.project, r.id))
export const activeFor = (project: string) => [...active.values()].filter((a) => a.run.project === project)

export function readRun(project: string, id: string): StudyRun | null {
  const live = active.get(key(project, id))
  if (live) return live.run
  const file = path.join(runDir(project, id), "run.json")
  if (!isRunId(id) || !fs.existsSync(file)) return null
  try {
    const r = JSON.parse(fs.readFileSync(file, "utf8")) as StudyRun
    if (r.state === "starting" || r.state === "running") {
      // its process is gone: say so, once, in the file
      r.state = "stopped"
      r.endedAt ??= new Date().toISOString()
      for (const a of r.agents) if (a.state !== "finished") Object.assign(a, { state: "finished", ended: "stopped", outcome: a.outcome ?? "setup", note: "The dev server restarted while it ran." })
      fs.writeFileSync(file, JSON.stringify(r, null, 2))
    }
    return r
  } catch {
    return null
  }
}

/** Every run of a project, newest first, as the list shows it. */
export function listRuns(project: string) {
  const dir = runsDir(project)
  const ids = fs.existsSync(dir) ? fs.readdirSync(dir).filter(isRunId) : []
  return ids
    .map((id) => readRun(project, id))
    .filter((r): r is StudyRun => !!r)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map((r) => ({
      id: r.id,
      slug: r.scenario.slug,
      title: r.scenario.title,
      state: r.state,
      startedAt: r.startedAt,
      endedAt: r.endedAt,
      tally: tally(r),
      outcomes: r.agents.map((a) => a.outcome ?? null),
      costUsd: r.agents.reduce((s, a) => s + (a.costUsd ?? 0), 0),
    }))
}

export function deleteRun(project: string, id: string) {
  if (isRunId(id)) fs.rmSync(runDir(project, id), { recursive: true, force: true })
}

export const newRunId = (slug: string) => `${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}-${slug}`.slice(0, 120)
