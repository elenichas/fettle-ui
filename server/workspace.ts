/**
 * The canvas workspace: fixes made on the canvas, before anything goes to the repo. Autofix writes its changes
 * here (changed copies of the repo's files), and the canvas renders the repo through them at once: the repo itself
 * is not touched. When the reviewer chooses to, "Send to repo" carries every change over to one branch of the repo
 * (the same edits, replayed there: /__canvas/apply with their ops), and from there to a pull request.
 *
 * State, per project: .canvas/workspace/<project>.json (the changes, in order: each a title and its edits, as
 * server/ops.ts ops) and .canvas/workspace/<project>/<repo path> (each changed file as it is now). Undoing a change
 * replays the others from the repo's files.
 */
import fs from "node:fs"
import path from "node:path"
import type { Plugin, ViteDevServer } from "vite"
import { addToken, importsFor, replaceButton, swapClasses, writable, type Op } from "./ops.ts"
import { applyTextEdit } from "./autofix/journeys.ts"
import { stateDir } from "./paths.ts"

type Project = { id: string; abs: string; aliasRoot?: string }
/**
 * A journey fix (Journeys canvas): the finding it fixes, and the ghost change the canvas draws for it until it is sent:
 * a new arrow (a way back), a new step (a confirmation) or a new label. `renames`: control labels it changed, which the
 * flows' presses follow (src/projects/<id>/flows.ts).
 */
export type JourneyMark = {
  finding: string
  rule: "no-way-back" | "no-confirm" | "inconsistent-label"
  node?: string
  ghost: { kind: "arrow" | "step"; from: string; to: string; label: string } | { kind: "label"; nodes: string[]; from: string[]; to: string }
  renames?: Array<{ from: string; to: string }>
}
export type WorkspaceChange = { id: string; title: string; at: string; /** what it fixes (a theme check), when it is one */ check?: string; ops: Op[]; files: string[]; swapped: number; journey?: JourneyMark }
export type Workspace = { changes: WorkspaceChange[]; files: string[] }

const dirOf = (id: string) => path.join(stateDir, "workspace", id)
const fileOf = (id: string) => path.join(stateDir, "workspace", `${id}.json`)

export function readWorkspace(id: string): Workspace {
  try {
    const changes = (JSON.parse(fs.readFileSync(fileOf(id), "utf8")) as { changes: WorkspaceChange[] }).changes
    return { changes, files: [...new Set(changes.flatMap((c) => c.files))].sort() }
  } catch {
    return { changes: [], files: [] }
  }
}

/** Writes the workspace for these changes: every changed file made again from the repo's, the changes replayed in order. */
export function rebuild(p: Project, changes: WorkspaceChange[]): WorkspaceChange[] {
  fs.rmSync(dirOf(p.id), { recursive: true, force: true })
  const text = new Map<string, string>()
  const read = (rel: string) => text.get(rel) ?? fs.readFileSync(path.join(p.abs, rel), "utf8")
  const out: WorkspaceChange[] = []
  const inRepo = (file: string) => fs.existsSync(path.join(p.abs, file)) && !path.relative(p.abs, path.join(p.abs, file)).startsWith("..")
  // hand-written buttons become library components first, from the bottom of each file up, on the lines the scan saw;
  // their imports are added last (server/ops.ts › applyOps does the same when it is sent)
  type Replace = Extract<Op, { op: "replace-button" }>
  const replaced = new Map<WorkspaceChange, Replace[]>()
  const replaces = changes.flatMap((c) => c.ops.filter((o): o is Replace => o.op === "replace-button" && writable(o)).map((o) => ({ c, o }))).sort((a, b) => a.o.file.localeCompare(b.o.file) || b.o.line - a.o.line)
  for (const { c, o } of replaces) {
    if (!inRepo(o.file)) continue
    try {
      text.set(o.file, replaceButton(read(o.file), o, p.aliasRoot, { importIt: false }))
      replaced.set(c, [...(replaced.get(c) ?? []), o])
    } catch {
      // main changed that button since the scan: that one is left out
    }
  }
  for (const c of changes) {
    let swapped = replaced.get(c)?.length ?? 0
    const files = new Set<string>((replaced.get(c) ?? []).map((o) => o.file))
    // one element's swaps from the bottom of a file up, then whole-file swaps (as server/ops.ts applies them)
    const ops = c.ops.filter((o): o is Extract<Op, { op: "swap-classes" }> => o.op === "swap-classes").sort((a, b) => a.file.localeCompare(b.file) || (b.line ?? -1) - (a.line ?? -1))
    for (const o of ops) {
      if (!fs.existsSync(path.join(p.abs, o.file)) || path.relative(p.abs, path.join(p.abs, o.file)).startsWith("..")) continue
      try {
        const r = swapClasses(read(o.file), o)
        if (!r.swapped) continue
        text.set(o.file, r.text)
        files.add(o.file)
        swapped += r.swapped
      } catch {
        // the element moved since the scan: that one edit is left out, the rest stand
      }
    }
    // a colour added to the theme: written into the app's stylesheet
    for (const o of c.ops.filter((x): x is Extract<Op, { op: "add-token" }> => x.op === "add-token")) {
      try {
        text.set(o.file, addToken(read(o.file), o.name, o.value))
        files.add(o.file)
      } catch {
        // already there (main has it now): nothing to add
      }
    }
    // a journey fix: its lines, in order, on top of everything before it
    for (const o of c.ops.filter((x): x is Extract<Op, { op: "edit-text" }> => x.op === "edit-text")) {
      if (!fs.existsSync(path.join(p.abs, o.file)) || path.relative(p.abs, path.join(p.abs, o.file)).startsWith("..")) continue
      try {
        text.set(o.file, applyTextEdit(read(o.file), o))
        files.add(o.file)
      } catch {
        // main changed those lines since the fix: it is left out
      }
    }
    if (swapped || files.size) out.push({ ...c, files: [...files].sort(), swapped })
  }
  const done = [...replaced.values()].flat()
  for (const file of new Set(done.map((o) => o.file))) text.set(file, importsFor(read(file), file, done, p.aliasRoot))
  for (const [rel, t] of text) {
    if (t === fs.readFileSync(path.join(p.abs, rel), "utf8")) continue
    const to = path.join(dirOf(p.id), rel)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, t)
  }
  fs.mkdirSync(path.dirname(fileOf(p.id)), { recursive: true })
  fs.writeFileSync(fileOf(p.id), JSON.stringify({ changes: out }, null, 2))
  return out
}

/** The workspace's copy of a repo file, when the canvas changed it. */
function overlay(projects: Project[], file: string): string | null {
  for (const p of projects) {
    // a repo linked into place is reached by both its paths
    const real = (() => {
      try {
        return fs.realpathSync(p.abs)
      } catch {
        return p.abs
      }
    })()
    const base = file.startsWith(p.abs + path.sep) ? p.abs : file.startsWith(real + path.sep) ? real : null
    if (!base) continue
    const copy = path.join(dirOf(p.id), path.relative(base, file))
    return fs.existsSync(copy) ? copy : null
  }
  return null
}

/** A file as the canvas renders it now: the workspace's copy when a change made one, else the repo's. */
export function currentText(p: Project, rel: string): string {
  const copy = path.join(dirOf(p.id), rel)
  return fs.readFileSync(fs.existsSync(copy) ? copy : path.join(p.abs, rel), "utf8")
}

/** Told when changes are undone (a journey fix's renames go back in the flows). */
const undone: Array<(p: Project, gone: WorkspaceChange[]) => void> = []
export const onUndo = (f: (p: Project, gone: WorkspaceChange[]) => void) => void undone.push(f)

let server: ViteDevServer | undefined
/** after a change: the files it touched load again, Tailwind looks at them again, and open canvases reload */
function refresh(p: Project, files: string[]) {
  if (!server) return
  for (const rel of files) for (const m of server.moduleGraph.getModulesByFile(path.join(p.abs, rel)) ?? []) server.moduleGraph.invalidateModule(m)
  for (const m of server.moduleGraph.idToModuleMap.values()) if (m.file?.endsWith(`/src/projects/${p.id}/theme.css`) || m.file?.endsWith(`/src/projects/${p.id}/preview.css`)) server.moduleGraph.invalidateModule(m)
  // the preview frames render the repo: they load again (src/preview/main.tsx); the canvas itself only re-reads the workspace
  server.ws.send({ type: "custom", event: "canvas:workspace", data: { project: p.id } })
}

/** A change made by the server (a journey fix), on top of the ones before; one for the same check replaces it. */
export function addChange(p: Project, body: { title: string; check?: string; ops: Op[]; journey?: JourneyMark }): Workspace {
  const before = readWorkspace(p.id)
  const kept = before.changes.filter((c) => !body.check || c.check !== body.check)
  const change: WorkspaceChange = { id: `${Date.now().toString(36)}`, title: body.title, at: new Date().toISOString(), check: body.check, ops: body.ops, files: [], swapped: 0, journey: body.journey }
  const after = rebuild(p, [...kept, change])
  refresh(p, [...new Set([...before.files, ...after.flatMap((c) => c.files)])])
  return readWorkspace(p.id)
}

export function canvasWorkspace(projects: Project[]): Plugin {
  return {
    name: "canvas-workspace",
    enforce: "pre",
    configureServer(s) {
      server = s
      s.middlewares.use("/__canvas/workspace", async (req, res) => {
        const url = new URL(req.url ?? "/", "http://x")
        const send = (code: number, body: unknown) => {
          res.statusCode = code
          res.setHeader("Content-Type", "application/json")
          res.end(JSON.stringify(body))
        }
        const p = projects.find((x) => x.id === url.searchParams.get("project"))
        if (!p) return send(400, { error: "unknown project" })
        try {
          if (req.method === "GET") return send(200, readWorkspace(p.id))
          if (req.method === "POST") {
            // a change made on the canvas: its edits on top of the ones before
            const body = JSON.parse(await new Promise<string>((ok) => {
              let b = ""
              req.on("data", (c) => (b += c))
              req.on("end", () => ok(b))
            })) as { title: string; check?: string; ops: Op[] }
            if (!Array.isArray(body.ops) || !body.ops.length || body.ops.some((o) => o.op !== "swap-classes" && o.op !== "add-token" && !(o.op === "replace-button" && writable(o)))) return send(400, { error: "Only class swaps, theme colours and buttons replaced by library components can be made on the canvas." })
            const before = readWorkspace(p.id)
            // fixing the same thing again replaces what was done for it
            const kept = before.changes.filter((c) => !body.check || c.check !== body.check)
            const change: WorkspaceChange = { id: `${Date.now().toString(36)}`, title: body.title, at: new Date().toISOString(), check: body.check, ops: body.ops, files: [], swapped: 0 }
            const after = rebuild(p, [...kept, change])
            refresh(p, [...new Set([...before.files, ...after.flatMap((c) => c.files)])])
            return send(200, readWorkspace(p.id))
          }
          if (req.method === "DELETE") {
            // undo one change (?change=<id>), or all of them
            const which = url.searchParams.get("change")
            const before = readWorkspace(p.id)
            const gone = before.changes.filter((c) => !which || c.id === which)
            for (const f of undone) f(p, gone)
            rebuild(p, which ? before.changes.filter((c) => c.id !== which) : [])
            refresh(p, before.files)
            return send(200, readWorkspace(p.id))
          }
          return send(405, { error: "GET, POST or DELETE" })
        } catch (e) {
          return send(500, { error: String((e as Error).message) })
        }
      })
    },
    // the repo's files as the canvas changed them
    load(id) {
      const file = id.split("?")[0]
      const copy = overlay(projects, file)
      return copy ? fs.readFileSync(copy, "utf8") : null
    },
    // Tailwind makes classes from the files it reads on disk: the workspace's copies too, so a class only a canvas
    // fix uses (rounded-4xl) has its CSS
    // and the colours added to the theme on the canvas are in the canvas's copy of the app's stylesheet (theme.css)
    transform(code, id) {
      // A project pointed at another checkout (CANVAS_REPO_<ID>, a sandbox clone): theme.css reads the repo it was
      // scanned from, so Tailwind reads the checkout in use too, or classes only that repo uses have no CSS. (Added to
      // preview.css, the stylesheet Vite loads; Tailwind reads the theme.css it imports from disk.)
      const sandbox = projects.find((x) => id.split("?")[0].endsWith(`/src/projects/${x.id}/preview.css`) && process.env[`CANVAS_REPO_${x.id.toUpperCase()}`])
      if (sandbox) return { code: `${code}\n@source ${JSON.stringify(sandbox.abs)};\n`, map: null }
      const p = projects.find((x) => id.split("?")[0].endsWith(`/src/projects/${x.id}/theme.css`))
      if (!p || !fs.existsSync(dirOf(p.id))) return null
      let css = code
      for (const o of readWorkspace(p.id).changes.flatMap((c) => c.ops))
        if (o.op === "add-token")
          try {
            css = addToken(css, o.name, o.value)
          } catch {
            // already in the theme
          }
      return { code: `${css}\n@source ${JSON.stringify(dirOf(p.id))};\n`, map: null }
    },
  }
}
