/** The watcher: follows each repo's watched branch, pulls what it can fast-forward, and rescans what changed. */
import fs from "node:fs"
import path from "node:path"
import type { ViteDevServer } from "vite"
import { git, root, run } from "../paths.ts"
import type { LoadedProject } from "../projects.ts"
import { type RepoStatus, packagesOfRepo } from "../repo-status.ts"
import { live } from "./http.ts"
import { appliedList } from "./send/records.ts"

/**
 * Rescans a project (scripts/scan-project.mjs), then reads its screens again: a route main gained is a screen the
 * canvas must show, and one it lost must leave (scripts/onboard/refresh-routes.mjs; a React Router app only, no AI).
 */
const scan = async (id: string) => {
  await run(process.execPath, [path.join(root, "scripts/scan-project.mjs"), id], { cwd: root, timeout: 60_000 })
  await run(process.execPath, [path.join(root, "scripts/onboard/refresh-routes.mjs"), id], { cwd: root, timeout: 30_000 }).catch(() => {})
}
/** The commit the project's scan.json was made at. */
export const scannedCommit = (id: string) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "scan.json"), "utf8")).commit as string
  } catch {
    return ""
  }
}

export function createWatcher() {
  const status: Record<string, RepoStatus> = {}
  const scanning = new Set<string>()

  async function check(server: ViteDevServer, p: LoadedProject) {
    // a project removed while the server runs: never fetch or rescan it back into existence
    if (!fs.existsSync(path.join(root, "src/projects", p.id, "config.json"))) return
    const watch = p.watch?.branch ?? "main"
    try {
      const branch = await git(p.abs, "rev-parse", "--abbrev-ref", "HEAD")
      await git(p.abs, "fetch", "--quiet", "origin", watch).catch((e) => {
        throw new Error(`fetch failed: ${String(e.message ?? e).split("\n")[0]}`)
      })
      const remote = await git(p.abs, "rev-parse", "--short", `origin/${watch}`)
      let local = await git(p.abs, "rev-parse", "--short", "HEAD")
      const dirty = (await git(p.abs, "status", "--porcelain", "--untracked-files=no")) !== ""
      let behind = false
      let pulled: RepoStatus["lastPull"]
      if (local !== remote) {
        const fastForward = await git(p.abs, "merge-base", "--is-ancestor", "HEAD", `origin/${watch}`).then(() => true, () => false)
        if (branch === watch && !dirty && fastForward) {
          const subjects = (await git(p.abs, "log", "--format=%s", `HEAD..origin/${watch}`)).split("\n").filter(Boolean)
          await git(p.abs, "merge", "--ff-only", "--quiet", `origin/${watch}`)
          pulled = { from: local, to: remote, at: new Date().toISOString(), subjects }
          local = remote
        } else behind = fastForward
      }
      status[p.id] = { branch, watch, local, remote, dirty, behind, lastCheck: new Date().toISOString(), lastPull: pulled ?? status[p.id]?.lastPull, packages: packagesOfRepo(p) }
      if (pulled) live(server).ws.send({ type: "custom", event: "canvas:pulled", data: { project: p.id, ...pulled } })
      // Rescan whenever the checked-out code differs from the last scan (a pull here, or a pull by hand).
      const short = local.slice(0, 7)
      if (!scannedCommit(p.id).startsWith(short) && !scanning.has(p.id)) {
        scanning.add(p.id)
        live(server).ws.send({ type: "custom", event: "canvas:scanning", data: { project: p.id } })
        try {
          await scan(p.id)
        } finally {
          scanning.delete(p.id)
        }
      }
      // fixes main now has, and the canvas has rescanned: retire their drafts
      await appliedList(server, p)
    } catch (e) {
      status[p.id] = { ...(status[p.id] ?? { branch: "?", watch, local: "?", remote: null, dirty: false, behind: false }), lastCheck: new Date().toISOString(), error: String((e as Error).message ?? e), packages: packagesOfRepo(p) }
    }
    live(server).ws.send({ type: "custom", event: "canvas:status", data: status })
  }
  return { status, check }
}
