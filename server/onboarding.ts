/**
 * Onboarding records (<state>/onboard/<id>.json, written by scripts/onboard/onboard.mjs) and what the dev server does
 * with them: whether a project is being set up right now, every record for the canvas's progress panel, and taking a
 * project off the canvas again.
 */
import fs from "node:fs"
import path from "node:path"
import { root, stateDir } from "./paths.ts"

type Step = { name: string; state: string; detail?: string }
export type OnboardRecord = { id: string; source?: string; state: "running" | "done" | "failed" | "choose"; steps: Step[]; log?: string[]; summary?: string[]; error?: string; startedAt?: string; ms?: number }

const dir = () => path.join(stateDir, "onboard")
const safe = (id: string) => /^[\w-]+$/.test(id)

export function readOnboarding(id: string): OnboardRecord | null {
  const f = path.join(dir(), `${id}.json`)
  if (!safe(id) || !fs.existsSync(f)) return null
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"))
  } catch {
    // written while we read it: the next poll gets it whole
    return null
  }
}

/** Every record, newest first: running ones for the progress panel, finished ones for its last summary. */
export function listOnboarding(): OnboardRecord[] {
  if (!fs.existsSync(dir())) return []
  return fs
    .readdirSync(dir())
    .filter((f) => f.endsWith(".json"))
    .map((f) => readOnboarding(f.slice(0, -5)))
    .filter((r): r is OnboardRecord => !!r)
    .sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""))
}

/**
 * Whether this project's folder is being written by onboarding now. While it is, a change to one of its files does
 * not reload open pages: onboarding writes the setup, the samples, their repair, the flows and theirs, and each
 * reloaded every open canvas (seven times in two minutes). The canvas reloads once when it is done instead.
 */
export function onboardingRunning(id: string) {
  const r = readOnboarding(id)
  if (r?.state === "running") return true
  // its last writes (the final rescan) reach the file watcher just after it says it is done: still held, so the
  // canvas's own reload (onboarding-panel.tsx) is the only one
  const ended = Date.parse(r?.startedAt ?? "") + (r?.ms ?? 0)
  return r?.state === "done" && Date.now() - ended < 5000
}

/** The project a file under src/projects/ belongs to, if any. */
export function projectOfFile(file: string) {
  return file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]/)?.[1] ?? null
}

/** Where a project's repo is, to onboard it again: the link it was added from, else its folder on this machine. */
export function sourceOf(id: string): string | null {
  const rec = readOnboarding(id)
  if (rec?.source) return /^(https:\/\/|git@)/.test(rec.source) ? rec.source : path.resolve(root, rec.source)
  const config = path.join(root, "src/projects", id, "config.json")
  if (!fs.existsSync(config)) return null
  const repo = (JSON.parse(fs.readFileSync(config, "utf8")) as { repo?: string }).repo
  return repo ? path.resolve(root, repo) : null
}

/**
 * Take a project off the canvas: its folder in src/projects and everything the canvas kept about it (results, history,
 * AI log, the onboarding record, AI fix jobs, sends, outbox, workspace). The repo itself, on disk and on its remote, is
 * not touched. keepRecord leaves the onboarding record (onboarding it again writes a new one first).
 */
export function removeProject(id: string, { keepRecord = false } = {}) {
  if (!safe(id)) throw new Error(`Not a project id: ${id}`)
  const rm = (p: string) => fs.rmSync(p, { recursive: true, force: true })
  rm(path.join(root, "src/projects", id))
  for (const d of ["results", "ai-log", "applied", "flow-review", "outbox", "sent", "workspace"])
    for (const ext of [".json", ".jsonl", ""]) rm(path.join(stateDir, d, `${id}${ext}`))
  rm(path.join(stateDir, "history", id))
  rm(path.join(stateDir, "retired", id))
  if (!keepRecord) rm(path.join(dir(), `${id}.json`))
  // AI fix jobs are keyed "<project>/<entry>"
  const jobsFile = path.join(stateDir, "jobs.json")
  if (fs.existsSync(jobsFile)) {
    const jobs = JSON.parse(fs.readFileSync(jobsFile, "utf8")) as Record<string, unknown>
    fs.writeFileSync(jobsFile, JSON.stringify(Object.fromEntries(Object.entries(jobs).filter(([k]) => !k.startsWith(`${id}/`))), null, 2))
  }
}
