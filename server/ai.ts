/** Claude Code on this machine: finding it, and logging every call the canvas makes. */
import fs from "node:fs"
import path from "node:path"
import { stateDir } from "./paths.ts"

/**
 * Every time the canvas uses AI (Claude Code on this machine) for a project: what for, on what, how long, and whether
 * it worked. One line per call in <state>/ai-log/<project>.jsonl (onboarding writes the same file); the canvas shows it.
 */
export type AiCall = { at: string; kind: "onboarding" | "fix" | "apply" | "repair" | "combine" | "review" | "study" | "agent"; what: string; ok: boolean; ms: number; error?: string }
function logAi(project: string, call: Omit<AiCall, "at" | "ms"> & { started: number }) {
  const { started, ...rest } = call
  const line: AiCall = { at: new Date(started).toISOString(), ms: Date.now() - started, ...rest }
  fs.mkdirSync(path.join(stateDir, "ai-log"), { recursive: true })
  fs.appendFileSync(path.join(stateDir, "ai-log", `${project}.jsonl`), JSON.stringify(line) + "\n")
}
/** Run a Claude call and log it. */
export function loggedAi<T>(project: string, kind: AiCall["kind"], what: string, call: () => Promise<T>): Promise<T> {
  const started = Date.now()
  return call().then(
    (r) => (logAi(project, { kind, what, ok: true, started }), r),
    (e) => {
      logAi(project, { kind, what, ok: false, started, error: String((e as Error)?.message ?? e).slice(0, 300) })
      throw e
    },
  )
}

/** The Claude Code binary bundled with the Claude desktop app on macOS (newest version; the path changes on update). */
function desktopAppClaude(home: string): string[] {
  const base = path.join(home, "Library/Application Support/Claude/claude-code")
  try {
    return fs
      .readdirSync(base)
      .flatMap((v) => fs.readdirSync(path.join(base, v)).map((h) => path.join(base, v, h, "claude.app/Contents/MacOS/claude")))
      .filter((f) => fs.existsSync(f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
  } catch {
    return []
  }
}

/** Claude Code CLI: $CANVAS_CLAUDE_BIN, then PATH, then the usual install locations, then the desktop app's copy. */
export function findClaude(): string | null {
  const home = process.env.HOME ?? ""
  const candidates = [
    process.env.CANVAS_CLAUDE_BIN,
    ...(process.env.PATH ?? "").split(path.delimiter).map((d) => path.join(d, "claude")),
    path.join(home, ".claude/local/claude"),
    path.join(home, ".local/bin/claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
    ...desktopAppClaude(home),
  ]
  for (const c of candidates) {
    if (!c) continue
    try {
      fs.accessSync(c, fs.constants.X_OK)
      return c
    } catch {
      /* not here */
    }
  }
  return null
}

export type AutofixJob = { state: "running" | "done" | "error"; startedAt: string; endedAt?: string; summary?: string; error?: string }
