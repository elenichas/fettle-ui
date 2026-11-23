/**
 * The Editor's actions, for a person and for the design agent alike (src/project/model/edit-ops.ts):
 * - POST /edit-ops applies a list of EditOps to one component: written into its draft by rule where one can, else
 *   kept as visual edits; the canvas shows either at once (its history and its edits are announced).
 * - GET /edit-layers says what the component's edit layer draws (the layers, with each element's selector, tag,
 *   classes and name): what the Layers list shows, and what the agent reads to address an element.
 * - PUT /edit-layers is how the canvas tells it (the frame of the component that is open in the panel).
 */
import fs from "node:fs"
import path from "node:path"
import type { EditLayers, EditOp, EditOpsRequest } from "../../../src/project/model/edit-ops.ts"
import { editLibrary } from "../../../src/project/model/edit-ops.ts"
import type { AutofixConfig } from "../../autofix/index.ts"
import { radiusSteps, type EditTheme } from "../../autofix/edit-classes.ts"
import { componentOf } from "../../autofix/edit-structure.ts"
import { draftFromSource, draftPath, manualPath, parseError, readManual, screenWhere } from "../../drafts.ts"
import { runEditOps } from "../../edit-ops.ts"
import { afterFix, beforeFix } from "../../history.ts"
import { isPage } from "../../page-draft.ts"
import { root, stateDir } from "../../paths.ts"
import type { LoadedProject } from "../../projects.ts"
import type { ViteDevServer } from "vite"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"

/** What the canvas last said a component's edit layer draws; `at` when the server heard it (or made it itself). */
type Stored = { layers: EditLayers; at: number; where?: string; title?: string; wroteAt?: number }
const store = new Map<string, Stored>()
const fileOf = (project: string, entry: string) => path.join(stateDir, "edit-layers", project, `${entry}.json`)

export function readLayers(project: string, entry: string): Stored | null {
  const k = `${project}/${entry}`
  if (!store.has(k)) {
    try {
      store.set(k, JSON.parse(fs.readFileSync(fileOf(project, entry), "utf8")))
    } catch {
      return null
    }
  }
  return store.get(k) ?? null
}
function writeLayers(project: string, entry: string, s: Stored) {
  store.set(`${project}/${entry}`, s)
  try {
    fs.mkdirSync(path.dirname(fileOf(project, entry)), { recursive: true })
    fs.writeFileSync(fileOf(project, entry), JSON.stringify(s))
  } catch {
    // kept in memory: enough for this session
  }
}

const mtime = (f: string) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0)
/**
 * The layers, once they describe the draft as it is now: after a change to the code the frame redraws and reports
 * again, so a request right after one waits a moment for that (or goes on without them: its edits stay visual).
 */
export async function freshLayers(project: string, entry: string, wait = 3000, ask?: () => void): Promise<Stored | null> {
  const draft = draftPath(project, entry)
  let asked = false
  for (const until = Date.now() + wait; ; ) {
    const s = readLayers(project, entry)
    if (s && s.at >= mtime(draft) - 50) return s
    if (Date.now() > until) return null
    // the frame may have nothing new to say (the code changed, what it draws did not): ask it to say it again
    if (!asked && ask) (ask(), (asked = true))
    await new Promise((r) => setTimeout(r, 150))
  }
}

/** The theme the rules write classes from: its colour tokens, its type scale and its corner radii. */
export function editTheme(p: LoadedProject): EditTheme & { cfg: AutofixConfig | undefined; scan: Record<string, unknown> } {
  const dir = path.join(root, "src/projects", p.id)
  const cfg = (JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8")) as { autofix?: AutofixConfig }).autofix
  const scan = JSON.parse(fs.readFileSync(path.join(dir, "scan.json"), "utf8")) as { tokens?: Array<{ name: string }> }
  const css = fs.existsSync(path.join(dir, "theme.css")) ? fs.readFileSync(path.join(dir, "theme.css"), "utf8") : ""
  return { tokens: (scan.tokens ?? []).map((t) => t.name), typeSteps: cfg?.typeSteps ?? {}, radiusSteps: radiusSteps(css), cfg, scan }
}

export function editOpsRoutes({ projects }: ApiContext): Routes {
  return {
    "/edit-layers": async ({ req, url, send }) => {
      const body = req.method === "GET" ? Object.fromEntries(url.searchParams) : await readBody(req)
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
      if (req.method === "GET") {
        const s = readLayers(p.id, body.entry)
        return send(200, s ? { layers: s.layers, at: s.at, current: s.at >= mtime(draftPath(p.id, body.entry)) - 50 } : { layers: null, at: 0, current: false })
      }
      if (req.method !== "PUT") return
      const b = body as unknown as { layers?: EditLayers; where?: string; title?: string }
      if (!b.layers || !Array.isArray(b.layers.roots)) return send(400, { error: "layers required" })
      const before = readLayers(p.id, body.entry)
      // a report sent before the server's own change landed would undo what it knows: the frame reports again
      if (before?.wroteAt && Date.now() - before.wroteAt < 800) return send(200, { ok: true, kept: true })
      writeLayers(p.id, body.entry, { layers: b.layers, at: Date.now(), where: typeof b.where === "string" ? b.where : before?.where, title: typeof b.title === "string" ? b.title : before?.title })
      return send(200, { ok: true })
    },
    "/edit-ops": async ({ req, server, send }) => {
      if (req.method !== "POST") return
      const body = (await readBody(req)) as unknown as Partial<EditOpsRequest>
      const p = projects.find((x) => x.id === body.project)
      const entry = body.entry ?? ""
      if (!p || !/^[\w-]+$/.test(entry)) return send(400, { error: "unknown project or entry" })
      if (!Array.isArray(body.ops) || body.ops.length > 200) return send(400, { error: "ops must be a list (at most 200)" })
      const by = body.by === "agent" ? "agent" : "person"
      try {
        return send(200, await applyOps(p, entry, body.ops as EditOp[], by, server))
      } catch (e) {
        // never a crash for the caller: every op is refused with what went wrong, and nothing was written
        const why = `The edit actions could not run: ${String((e as Error).message ?? e).slice(0, 200)}. Nothing was changed.`
        return send(200, { applied: 0, inCode: 0, visual: 0, refused: (body.ops as EditOp[]).map((op) => ({ op, why })) })
      }
    },
  }
}

async function applyOps(p: LoadedProject, entry: string, ops: EditOp[], by: "agent" | "person", server: ViteDevServer) {
      const theme = editTheme(p)
      const lib = editLibrary(p.id, theme.scan as never, theme.typeSteps)
      const stored = await freshLayers(p.id, entry, 3000, () => live(server).ws.send({ type: "custom", event: "canvas:layers-wanted", data: { project: p.id, entry } }))
      // the code the rules write into: the draft, or the source it starts from (Tailwind React code only)
      const file = draftPath(p.id, entry)
      let code: string | null = null
      const created = !fs.existsSync(file)
      if (!isPage(p) && theme.cfg && theme.cfg.styling !== "css-in-js" && stored) {
        try {
          if (!created) code = fs.readFileSync(file, "utf8")
          else {
            const where = stored.where && /:\d+$/.test(stored.where) ? stored.where : screenWhere(p, entry)
            if (where) code = draftFromSource(p, where, stored.title ?? entry)
          }
        } catch {
          code = null
        }
      }
      const edits = readManual(p.id, entry)
      const input = { code, component: code ? componentOf(code) : "", layers: stored?.layers ?? null, edits, ops, lib, theme }
      let out = runEditOps(input)
      // the whole file must still compile; if the rules' result does not, all of it stays in the edit layer
      if (code !== null && out.code !== code && (await parseError(out.code!, file))) out = runEditOps({ ...input, code: null })
      if (code !== null && out.code !== null && out.code !== code) {
        beforeFix(p.id, entry)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, out.code)
        afterFix(p.id, entry, by === "agent" ? "Edited by the agent" : "Edited")
        live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry } })
      }
      if (out.layers) writeLayers(p.id, entry, { ...(stored ?? {}), layers: out.layers, at: Date.now(), wroteAt: Date.now() })
      if (JSON.stringify(out.edits) !== JSON.stringify(edits)) {
        fs.mkdirSync(path.dirname(manualPath(p.id, entry)), { recursive: true })
        if (out.edits.length) fs.writeFileSync(manualPath(p.id, entry), JSON.stringify(out.edits, null, 2))
        else fs.rmSync(manualPath(p.id, entry), { force: true })
        live(server).ws.send({ type: "custom", event: "canvas:manual", data: { project: p.id, entry, from: "edit-ops", by: by === "agent" ? "The design agent" : undefined, ops: [], conflicts: [] } })
      }
      return out.result
}
