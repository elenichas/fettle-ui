/** What the watcher knows about each repo, and one git setup at a time per repo. */
import fs from "node:fs"
import path from "node:path"
import type { LoadedProject } from "./projects.ts"

export type RepoStatus = {
  branch: string
  watch: string
  local: string
  remote: string | null
  dirty: boolean
  /** Remote main has commits the local clone could not fast-forward to (local changes or another branch). */
  behind: boolean
  lastCheck: string
  lastPull?: { from: string; to: string; at: string; subjects: string[] }
  error?: string
  /** The repo declares packages and none are installed: previews cannot load its code. `install` is the command to run there. */
  packages?: { missing: true; install: string }
}

/** Whether the repo's own packages are installed (a fresh clone has none), and how to install them. */
export function packagesOfRepo(p: LoadedProject): RepoStatus["packages"] {
  const dirs = [...new Set([path.join(p.abs, (p as { appDir?: string }).appDir ?? ""), p.abs])]
  const declares = dirs.some((d) => {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(d, "package.json"), "utf8"))
      return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length > 0
    } catch {
      return false
    }
  })
  if (!declares || dirs.some((d) => fs.existsSync(path.join(d, "node_modules")))) return undefined
  const has = (f: string) => fs.existsSync(path.join(p.abs, f))
  return { missing: true, install: has("pnpm-lock.yaml") ? "pnpm install" : has("yarn.lock") ? "yarn install" : has("bun.lockb") || has("bun.lock") ? "bun install" : "npm install" }
}

/** One git setup at a time per repo (worktrees and branches share the repo's config and index locks). */
export const locks = new Map<string, Promise<unknown>>()
export function repoLock<T>(repo: string, fn: () => Promise<T>): Promise<T> {
  const next = (locks.get(repo) ?? Promise.resolve()).then(fn, fn)
  locks.set(repo, next.catch(() => {}))
  return next
}
