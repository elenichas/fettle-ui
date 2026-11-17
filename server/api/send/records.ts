/**
 * What each send did (.canvas/sent/<project>.json), which branches main has merged, and retiring a fix once main has it
 * and the canvas has rescanned.
 */
import fs from "node:fs"
import path from "node:path"
import type { ViteDevServer } from "vite"
import { draftPath, manualPath } from "../../drafts.ts"
import { historyFile } from "../../history.ts"
import { git, root, stateDir } from "../../paths.ts"
import type { LoadedProject } from "../../projects.ts"
import { live } from "../http.ts"
import { scannedCommit } from "../watcher.ts"
import { type AppliedRecord, type SendRecord, readApplied, writeApplied } from "./state.ts"

export const sentFile = (id: string) => path.join(stateDir, "sent", `${id}.json`)
export function readSent(id: string): SendRecord[] {
  try {
    return JSON.parse(fs.readFileSync(sentFile(id), "utf8"))
  } catch {
    return []
  }
}
export function saveSend(server: ViteDevServer, p: LoadedProject, rec: SendRecord) {
  const all = readSent(p.id).filter((r) => r.id !== rec.id)
  fs.mkdirSync(path.dirname(sentFile(p.id)), { recursive: true })
  fs.writeFileSync(sentFile(p.id), JSON.stringify([rec, ...all].slice(0, 30), null, 2))
  live(server).ws.send({ type: "custom", event: "canvas:send", data: { project: p.id } })
}

/** Each branch with whether main has it (merged) and whether the canvas has rescanned since (scanned). */
/** "Is commit a in commit b?" never changes for the same two commits: asked of git once, then remembered. */
export const ancestry = new Map<string, Promise<boolean>>()
export async function appliedList(server: ViteDevServer, p: LoadedProject) {
  // the watched branch as a commit, so the answers can be remembered (one git call per list, not two per branch)
  const watchRef = (await git(p.abs, "rev-parse", "--verify", "--quiet", `origin/${p.watch?.branch ?? "main"}`).then((o) => String(o).trim(), () => "")) || `origin/${p.watch?.branch ?? "main"}`
  const scanned = scannedCommit(p.id)
  const ancestor = (sha: string, of: string) => {
    const k = `${p.abs}|${sha}|${of}`
    if (!/^[0-9a-f]{7,40}$/.test(of)) return git(p.abs, "merge-base", "--is-ancestor", sha, of).then(() => true, () => false)
    if (!ancestry.has(k)) ancestry.set(k, git(p.abs, "merge-base", "--is-ancestor", sha, of).then(() => true, () => false))
    return ancestry.get(k)!
  }
  const list = await Promise.all(
    Object.values(readApplied(p.id)).map(async (r) => {
      const merged = r.state === "done" && !!r.sha && (await ancestor(r.sha, watchRef))
      return { ...r, merged, scanned: merged && !!scanned && (await ancestor(r.sha, scanned)) }
    }),
  )
  for (const r of list) if (r.merged && r.scanned && !r.retired) retire(server, p, r)
  return list
}

/**
 * A fix that main now has is done: its draft and manual edits leave the canvas (kept in the state folder), so the
 * component shows main's code again, and its approval is cleared so a later fix starts a new round.
 */
export function retire(server: ViteDevServer, p: LoadedProject, r: AppliedRecord) {
  const dir = path.join(stateDir, "retired", p.id)
  fs.mkdirSync(dir, { recursive: true })
  for (const f of [draftPath(p.id, r.entry), manualPath(p.id, r.entry)])
    if (fs.existsSync(f)) {
      const ext = path.basename(f).match(/(\.manual)?\.(tsx|json)$/)?.[0] ?? ""
      const to = path.join(dir, `${path.basename(f).slice(0, path.basename(f).length - ext.length)}-${r.sha}${ext}`)
      fs.rmSync(to, { recursive: true, force: true })
      fs.renameSync(f, to)
    }
  fs.rmSync(historyFile(p.id, r.entry), { force: true })
  const decisions = path.join(root, "src/projects", p.id, "review", "decisions.json")
  if (r.id && fs.existsSync(decisions)) {
    const map = JSON.parse(fs.readFileSync(decisions, "utf8"))
    if (map[r.id]) {
      delete map[r.id]
      fs.writeFileSync(decisions, JSON.stringify(map, null, 2) + "\n")
      live(server).ws.send({ type: "custom", event: "canvas:store", data: { project: p.id, key: "decisions" } })
    }
  }
  const recs = readApplied(p.id)
  if (recs[r.entry]) recs[r.entry].retired = new Date().toISOString()
  writeApplied(p.id, recs)
  live(server).ws.send({ type: "custom", event: "canvas:retired", data: { project: p.id, entry: r.entry } })
}
