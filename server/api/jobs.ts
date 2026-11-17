/** AI fix jobs, kept on disk and on globalThis so a dev server restart does not lose them. */
import fs from "node:fs"
import path from "node:path"
import type { AutofixJob } from "../ai.ts"
import { stateDir } from "../paths.ts"
import type { LoadedProject } from "../projects.ts"
import { readApplied, writeApplied } from "./send/state.ts"

export function createJobs(projects: LoadedProject[]) {
  // AI fix jobs are kept on disk: a dev server restart (editing its config, say) kills the Claude process, and the
  // canvas must say so instead of waiting for a result that will never come. The same goes for Send to repo.
  const jobsFile = path.join(stateDir, "jobs.json")
  const interrupted = "The dev server restarted while this was running, so it stopped. Run it again."
  // Vite restarts the server inside the same process (config edits), and Claude keeps running through that: the
  // jobs live on globalThis so the new server still knows them. Only a new process means they were stopped.
  const g = globalThis as { __canvasJobs?: Record<string, AutofixJob>; __canvasStarted?: boolean }
  const freshProcess = !g.__canvasStarted
  g.__canvasStarted = true
  const jobs: Record<string, AutofixJob> = (g.__canvasJobs ??= (() => {
    try {
      const saved = JSON.parse(fs.readFileSync(jobsFile, "utf8")) as Record<string, AutofixJob>
      for (const j of Object.values(saved)) if (j.state === "running") Object.assign(j, { state: "error", endedAt: new Date().toISOString(), error: interrupted })
      return saved
    } catch {
      return {}
    }
  })())
  const saveJobs = () => {
    fs.mkdirSync(stateDir, { recursive: true })
    fs.writeFileSync(jobsFile, JSON.stringify(jobs, null, 2))
  }
  saveJobs()
  for (const p of freshProcess ? projects : []) {
    const recs = readApplied(p.id)
    const stuck = Object.values(recs).filter((r) => r.state === "running")
    for (const r of stuck) Object.assign(r, { state: "error", error: interrupted })
    if (stuck.length) writeApplied(p.id, recs)
  }
  return { jobs, saveJobs }
}
