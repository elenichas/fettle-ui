/**
 * Journey studies on this machine: what the canvas measured (<state>/studies/journeys/<project>.json, never in git),
 * and the alternative journeys AI proposed (src/projects/<id>/alternatives/<flow>/, kept with the project like
 * scenarios). Making alternatives is the one AI step: Claude Code, allowed to read the repo and to write only in
 * that journey's alternatives folder.
 */
import fs from "node:fs"
import path from "node:path"
import { type AltBrief, type AltFile, altProblems, altPrompt, isAltId } from "../../src/project/canvases/studies/alternatives.ts"
import type { JourneyMeasure } from "../../src/project/canvases/studies/journey-metrics.ts"
import { loggedAi } from "../ai.ts"
import { parseError } from "../drafts.ts"
import { root, run, stateDir } from "../paths.ts"
import type { LoadedProject } from "../projects.ts"

const storeFile = (project: string) => path.join(stateDir, "studies", "journeys", `${project}.json`)
type Store = { measures: Record<string, JourneyMeasure> }

export function readMeasures(project: string): Store {
  try {
    const s = JSON.parse(fs.readFileSync(storeFile(project), "utf8")) as Store
    return { measures: s.measures ?? {} }
  } catch {
    return { measures: {} }
  }
}
function writeStore(project: string, s: Store) {
  const f = storeFile(project)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  const tmp = `${f}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(s))
  fs.renameSync(tmp, f)
}
export const isMeasureKey = (k: string) => /^(alt:)?[\w-]+(\/[\w-]+)?@(phone|desktop)$/.test(k)
export function saveMeasure(project: string, key: string, m: JourneyMeasure) {
  const s = readMeasures(project)
  s.measures[key] = m
  writeStore(project, s)
}
/** Forget measures whose key starts with this (an alternative that was deleted). */
function forgetMeasures(project: string, prefix: string) {
  const s = readMeasures(project)
  for (const k of Object.keys(s.measures)) if (k.startsWith(prefix)) delete s.measures[k]
  writeStore(project, s)
}

const altDir = (project: string, flow: string) => path.join(root, "src/projects", project, "alternatives", flow)

/** The alternatives of a journey (or of every journey), with what is wrong with each. */
export async function listAlternatives(project: string, flow?: string): Promise<AltFile[]> {
  const base = path.join(root, "src/projects", project, "alternatives")
  if (!fs.existsSync(base)) return []
  if (flow !== undefined && !/^[\w-]+$/.test(flow)) return []
  const flows = flow ? [flow] : fs.readdirSync(base).filter((d) => /^[\w-]+$/.test(d))
  const out: AltFile[] = []
  for (const f of flows) {
    const dir = path.join(base, f)
    if (!fs.existsSync(dir)) continue
    for (const name of fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
      const id = name.slice(0, -5)
      if (!isAltId(id)) continue
      let meta: Record<string, unknown> | null = null
      try {
        meta = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"))
      } catch {
        meta = null
      }
      const tsx = path.join(dir, `${id}.tsx`)
      const has = fs.existsSync(tsx)
      const parse = has ? await parseError(fs.readFileSync(tsx, "utf8"), tsx) : null
      out.push({
        id,
        flow: f,
        file: path.relative(root, tsx),
        // the later of its note and its code: a fix to the code alone is a new version too
        made: new Date(Math.max(fs.statSync(path.join(dir, name)).mtimeMs, has ? fs.statSync(tsx).mtimeMs : 0)).toISOString(),
        title: String(meta?.title ?? id),
        idea: String(meta?.idea ?? ""),
        drive: Array.isArray(meta?.drive) ? (meta!.drive as unknown[]).map(String) : [],
        keeps: meta?.keeps ? String(meta.keeps) : undefined,
        problems: altProblems(meta, has, parse),
      })
    }
  }
  return out
}

export function deleteAlternative(project: string, flow: string, id: string) {
  if (!isAltId(id) || !/^[\w-]+$/.test(flow)) return
  for (const ext of [".tsx", ".json"]) fs.rmSync(path.join(altDir(project, flow), `${id}${ext}`), { force: true })
  forgetMeasures(project, `alt:${flow}/${id}@`)
}

/** A request to make alternatives, while it runs and once it is done. Kept for the process (a restart forgets it). */
export type AltJob = { flow: string; state: "running" | "done" | "error"; startedAt: string; endedAt?: string; made?: string[]; summary?: string; error?: string }
const g = globalThis as { __fettleAltJobs?: Map<string, AltJob> }
const jobs = (g.__fettleAltJobs ??= new Map<string, AltJob>())
export const altJob = (project: string, flow: string) => jobs.get(`${project}/${flow}`) ?? null

/**
 * The arguments Claude Code runs with: read Fettle's folder and the app's repo, write only in this journey's
 * alternatives folder. Only Read, Glob, Write and Edit exist for it (--tools; no Grep, whose search could reach past
 * the two folders), reading is allowed only inside them, anything not allowed is denied without asking (dontAsk), and
 * no user, project or local settings, hooks or MCP servers are loaded (--restricted, --setting-sources "",
 * --strict-mcp-config), so none of them can widen what it may do.
 */
export function altArgs(p: Pick<LoadedProject, "id" | "abs">, flow: string, prompt: string): string[] {
  const dir = `src/projects/${p.id}/alternatives/${flow}`
  return [
    "-p",
    prompt,
    "--add-dir",
    p.abs,
    "--tools",
    "Read,Glob,Write,Edit",
    "--strict-mcp-config",
    "--permission-mode",
    "dontAsk",
    "--restricted",
    "--setting-sources",
    "",
    "--no-session-persistence",
    "--allowedTools",
    // "./" is Fettle's own folder (the working folder); "//" starts an absolute path
    "Read(./**)",
    `Read(/${p.abs}/**)`,
    "Glob",
    // an Edit rule covers every tool that writes files, Write included
    `Edit(${dir}/**)`,
    "--disallowedTools",
    "Bash",
    "Grep",
    "WebFetch",
    "WebSearch",
  ]
}

/** Ask Claude Code for alternatives to a journey. Resolves when it is done; the job says how it went. */
export async function makeAlternatives(p: LoadedProject, bin: string, brief: AltBrief, changed: () => void): Promise<AltJob> {
  const flow = brief.flow.id
  const job: AltJob = { flow, state: "running", startedAt: new Date().toISOString() }
  jobs.set(`${p.id}/${flow}`, job)
  changed()
  try {
    // an alternative is new, or rewritten, when its note changed during the run
    const before = new Map((await listAlternatives(p.id, flow)).map((a) => [a.id, a.made]))
    fs.mkdirSync(altDir(p.id, flow), { recursive: true })
    const { stdout } = await loggedAi(p.id, "study", `Alternatives to “${brief.flow.title}”`, () => run(bin, altArgs(p, flow, altPrompt(p.id, brief)), { cwd: root, timeout: 900_000, maxBuffer: 10 * 1024 * 1024 }))
    const now = await listAlternatives(p.id, flow)
    job.made = now.filter((a) => before.get(a.id) !== a.made).map((a) => a.id)
    job.summary = stdout.trim().slice(0, 1200)
    job.state = job.made.length ? "done" : "error"
    if (!job.made.length) job.error = "Claude finished without writing an alternative."
  } catch (e) {
    job.state = "error"
    job.error = String((e as Error).message ?? e).slice(0, 400)
  }
  job.endedAt = new Date().toISOString()
  changed()
  return job
}
