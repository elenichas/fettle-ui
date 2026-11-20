/**
 * Where the app runs for a study: its own dev script (local dev), its build and preview (local build), or any link.
 * The settings (start command, environment, test account, bypass token) are kept in <state>/studies/settings/<id>.json:
 * on this machine only, never in git.
 */
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import path from "node:path"
import { git, stateDir } from "../paths.ts"
import type { LoadedProject } from "../projects.ts"

export type Source = "dev" | "build" | "link"
export type AppSettings = {
  source: Source
  /** Local dev: the command that starts the dev server. {port} is the port Fettle picked (also in $PORT). */
  dev: string
  /** Local build: the build, then the command that serves it. */
  build: string
  preview: string
  /** Extra environment for the commands, one NAME=value per line. */
  env: string
  /** Build link: any URL (staging, a pull request preview, live). */
  link: string
  /** For protected previews: sent as a header on every request. */
  bypassHeader: string
  bypassToken: string
  /** A test account the persona may use when the app asks it to sign in. */
  account: { username: string; password: string; note: string }
  /** When the setup was confirmed on the canvas (it is asked once). */
  setupAt?: string
}

const settingsFile = (project: string) => path.join(stateDir, "studies", "settings", `${project}.json`)
/** First port for the apps studies start: 5193 and up (the canvas itself uses 517x and 518x). */
export const FIRST_PORT = Number(process.env.CANVAS_STUDY_PORT ?? 5193)

/** The repo's package manager, from its lockfile. */
function packageManager(dir: string): "npm" | "pnpm" | "yarn" | "bun" {
  if (fs.existsSync(path.join(dir, "pnpm-lock.yaml"))) return "pnpm"
  if (fs.existsSync(path.join(dir, "yarn.lock"))) return "yarn"
  if (fs.existsSync(path.join(dir, "bun.lockb")) || fs.existsSync(path.join(dir, "bun.lock"))) return "bun"
  return "npm"
}

/** What onboarding knows, as a first guess at the commands: the repo's own scripts, told which port to use. */
export function guessSettings(p: LoadedProject): AppSettings {
  const dir = path.join(p.abs, p.appDir ?? "")
  const pm = packageManager(dir)
  let scripts: Record<string, string> = {}
  try {
    scripts = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).scripts ?? {}
  } catch {
    /* no package.json: the commands are left for the person */
  }
  const framework = (p as { framework?: string }).framework
  const runner = (script: string) => (pm === "npm" ? `npm run ${script} --` : `${pm} run ${script}`)
  // vite and next take the port as a flag; anything else is told it in $PORT
  const flags = framework === "next" ? "-p {port} -H 127.0.0.1" : /vite/.test(scripts.dev ?? "") || framework === "vite" ? "--port {port} --strictPort --host 127.0.0.1" : ""
  const previewFlags = framework === "next" ? "-p {port} -H 127.0.0.1" : /vite/.test(scripts.preview ?? "") || framework === "vite" ? "--port {port} --strictPort --host 127.0.0.1" : ""
  const devScript = scripts.dev ? "dev" : scripts.start ? "start" : "dev"
  const previewScript = scripts.preview ? "preview" : scripts.start ? "start" : "preview"
  return {
    source: "dev",
    dev: `${runner(devScript)} ${flags}`.trim(),
    build: scripts.build ? `${pm} run build` : "",
    preview: `${runner(previewScript)} ${previewFlags}`.trim(),
    env: "",
    link: "",
    bypassHeader: "x-vercel-protection-bypass",
    bypassToken: "",
    account: { username: "", password: "", note: "" },
  }
}

export function readSettings(p: LoadedProject): AppSettings {
  const guess = guessSettings(p)
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(p.id), "utf8")) as Partial<AppSettings>
    return { ...guess, ...saved, account: { ...guess.account, ...saved.account } }
  } catch {
    return guess
  }
}
export function writeSettings(p: LoadedProject, s: AppSettings) {
  const file = settingsFile(p.id)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(s, null, 2), { mode: 0o600 })
}
/** The settings as the canvas may see them: the secrets only as "set" or not. */
export function publicSettings(s: AppSettings, saved: boolean) {
  return { ...s, bypassToken: s.bypassToken ? "•••" : "", account: { ...s.account, password: s.account.password ? "•••" : "" }, saved }
}
export const hasSettings = (p: LoadedProject) => fs.existsSync(settingsFile(p.id))

/** NAME=value lines → an object (blank lines and # comments skipped). */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][\w]*)\s*=\s*(.*?)\s*$/)
    if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2")
  }
  return out
}

/**
 * A link that may be the live app, so a run asks first: not this machine, and nothing in it says staging, preview,
 * test or a pull request.
 */
export function looksLive(link: string): boolean {
  let u: URL
  try {
    u = new URL(link)
  } catch {
    return false
  }
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)/.test(u.hostname) || u.hostname.endsWith(".local")) return false
  return !/(staging|stage|preview|dev|test|qa|sandbox|demo|pr-?\d+|-git-|\.vercel\.app$|\.netlify\.app$|\.pages\.dev$)/i.test(`${u.hostname}${u.pathname}`)
}

async function portFree(port: number) {
  return new Promise<boolean>((resolve) => {
    const s = net.createServer()
    s.once("error", () => resolve(false))
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)))
  })
}
export async function freePort(from = FIRST_PORT) {
  for (let port = from; port < from + 100; port++) if (await portFree(port)) return port
  throw new Error(`No free port from ${from}.`)
}

/** A started app: where it is, what was tested, and how to stop it. */
export type RunningApp = { baseUrl: string; headers: Record<string, string>; commit?: string; stop: () => Promise<void>; log: () => string }

/** A failure to start the app is a setup failure, never a usability result. */
export class SetupError extends Error {}

function startCommand(cmd: string, cwd: string, env: Record<string, string>) {
  const child = spawn("/bin/sh", ["-c", cmd], { cwd, env: { ...process.env, ...env, BROWSER: "none", FORCE_COLOR: "0" }, detached: true, stdio: ["ignore", "pipe", "pipe"] })
  let out = ""
  const keep = (b: Buffer) => (out = (out + b.toString()).slice(-4000))
  child.stdout?.on("data", keep)
  child.stderr?.on("data", keep)
  return { child, log: () => out }
}

async function stopProcess(child: ChildProcess) {
  if (child.exitCode !== null || !child.pid) return
  const kill = (sig: NodeJS.Signals) => {
    try {
      process.kill(-child.pid!, sig)
    } catch {
      /* gone already */
    }
  }
  kill("SIGTERM")
  await new Promise((r) => setTimeout(r, 1500))
  if (child.exitCode === null) kill("SIGKILL")
}

/** Waits for the address to answer (any status below 500), or the process to stop. */
async function waitUp(url: string, child: ChildProcess | null, ms: number, headers: Record<string, string> = {}) {
  const until = Date.now() + ms
  let last = ""
  while (Date.now() < until) {
    if (child && child.exitCode !== null) throw new SetupError(`The command stopped (exit ${child.exitCode}) before the app started.`)
    try {
      const r = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(5000) })
      if (r.status < 500) return
      last = `It answered ${r.status}.`
    } catch (e) {
      last = String((e as Error).message)
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new SetupError(`The app did not answer at ${url} within ${Math.round(ms / 1000)} seconds. ${last}`)
}

async function repoCommit(dir: string) {
  try {
    const sha = await git(dir, "rev-parse", "--short", "HEAD")
    const dirty = (await git(dir, "status", "--porcelain", "--untracked-files=no")).length > 0
    return `${sha}${dirty ? " (with changes not committed)" : ""}`
  } catch {
    return undefined
  }
}

/** Starts the app where the settings say, and waits until it answers. Throws SetupError when it cannot. */
export async function startApp(p: LoadedProject, s: AppSettings, onStep: (step: string) => void): Promise<RunningApp> {
  const headers: Record<string, string> = s.bypassToken && s.bypassHeader ? { [s.bypassHeader]: s.bypassToken } : {}
  if (s.source === "link") {
    let u: URL
    try {
      u = new URL(s.link)
    } catch {
      throw new SetupError(`Not a link: ${s.link || "(none given)"}`)
    }
    if (!/^https?:$/.test(u.protocol)) throw new SetupError("The link must start with http:// or https://.")
    onStep(`Checking ${u.origin}`)
    await waitUp(u.href, null, 30_000, headers)
    return { baseUrl: u.origin, headers, stop: async () => {}, log: () => "" }
  }
  const dir = path.join(p.abs, p.appDir ?? "")
  const port = await freePort()
  const env = { ...parseEnv(s.env), PORT: String(port) }
  const commit = await repoCommit(dir)
  const fill = (cmd: string) => cmd.replaceAll("{port}", String(port))
  if (s.source === "build") {
    if (!s.build.trim()) throw new SetupError("No build command is set.")
    onStep(`Building: ${s.build}`)
    const b = startCommand(fill(s.build), dir, env)
    const code = await new Promise<number | null>((resolve) => {
      const t = setTimeout(() => (void stopProcess(b.child), resolve(-1)), 10 * 60_000)
      b.child.on("exit", (c) => (clearTimeout(t), resolve(c)))
    })
    if (code !== 0) throw new SetupError(`The build failed (exit ${code}).\n${b.log().slice(-1200)}`)
  }
  const cmd = fill(s.source === "build" ? s.preview : s.dev)
  if (!cmd.trim()) throw new SetupError("No start command is set.")
  onStep(`Starting the app: ${cmd}`)
  const app = startCommand(cmd, dir, env)
  const baseUrl = `http://127.0.0.1:${port}`
  try {
    await waitUp(baseUrl, app.child, 90_000)
  } catch (e) {
    await stopProcess(app.child)
    throw new SetupError(`${(e as Error).message}\n${app.log().slice(-1200)}`.trim())
  }
  return { baseUrl, headers, commit, stop: () => stopProcess(app.child), log: app.log }
}
