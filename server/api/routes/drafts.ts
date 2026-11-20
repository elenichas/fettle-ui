/** Routes for draft fixes: the code, its versions and history, its findings, and the Edit tab's changes. */
import fs from "node:fs"
import path from "node:path"
import { applyManualOps, type ManualOp } from "../../../src/project/model/manual.ts"
import { type ManualEdit, draftFromSource, draftPath, draftTemplate, manualPath, readManual } from "../../drafts.ts"
import { type History, historyOf, moveHistory } from "../../history.ts"
import { createPageDraft, isPage, isPageDraft, pageDraftDiff, pageDraftHash, writePageDraft } from "../../page-draft.ts"
import { root, run } from "../../paths.ts"
import { pageComponent } from "../../project-files.ts"
import { draftLint } from "../../draft-lint.ts"
import { pageProjects } from "../../projects.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"

export function draftsRoutes({ projects }: ApiContext): Routes {
  return {
    "/history": async ({ req, url, server, send }) => {
      const body = req.method === "GET" ? Object.fromEntries(url.searchParams) : await readBody(req)
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
      const view = (h: History | null) => (h ? { index: h.index, versions: h.versions.map((v) => ({ label: v.label, at: v.at, original: v.code === null })) } : { index: 0, versions: [] })
      if (req.method === "GET") return send(200, view(historyOf(p.id, body.entry)))
      const h = historyOf(p.id, body.entry)
      if (!h) return send(200, view(null))
      const to = body.action === "undo" ? h.index - 1 : body.action === "redo" ? h.index + 1 : Number(body.to)
      const next = moveHistory(p.id, body.entry, to)
      live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
      return send(200, view(next))
    },
    "/draft-findings": async ({ url, send }) => {
      // Re-check a draft fix with the same off-brand rules the scanner used on the original.
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      const entry = url.searchParams.get("entry") ?? ""
      if (!p || !/^[\w-]+$/.test(entry)) return send(400, { error: "unknown project or entry" })
      const file = draftPath(p.id, entry)
      if (!fs.existsSync(file)) return send(404, { error: "no draft" })
      if (isPage(p)) {
        // the same rules the scanner used, on the component's rules in the draft's files
        const c = pageComponent(p.id, url.searchParams.get("where") ?? undefined, url.searchParams.get("title") ?? undefined)
        if (!c) return send(200, [])
        const { stdout } = await run(process.execPath, [path.join(root, "scripts/scan-project.mjs"), p.id, "--check-page", file, "--component", c.name], { cwd: root, timeout: 30_000 })
        return send(200, JSON.parse(stdout.trim().split("\n").pop() ?? "[]"))
      }
      const source = url.searchParams.get("where")?.split(":")[0]
      const [{ stdout }, lint] = await Promise.all([run(process.execPath, [path.join(root, "scripts/scan-project.mjs"), p.id, "--check", file, ...(source ? ["--source", source] : [])], { cwd: root, timeout: 30_000 }), draftLint(p.id, p.abs, file, source)])
      return send(200, [...JSON.parse(stdout.trim().split("\n").pop() ?? "[]"), ...lint])
    },
    "/manuals": async ({ url, send }) => {
      const dir = path.join(root, "src/projects", url.searchParams.get("project") ?? "", "drafts")
      return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".manual.json")).map((f) => f.slice(0, -".manual.json".length)) : [])
    },
    "/manual": async ({ req, url, server, send }) => {
      const body = req.method === "GET" || req.method === "DELETE" ? Object.fromEntries(url.searchParams) : await readBody(req)
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
      if (req.method === "GET") return send(200, readManual(p.id, body.entry))
      if (req.method === "DELETE") {
        fs.rmSync(manualPath(p.id, body.entry), { force: true })
        return send(200, { ok: true })
      }
      if (req.method === "PUT" || req.method === "PATCH") {
        // PATCH: property changes, applied to what is saved now, so two people editing one component both keep
        // theirs; a change to a property someone else changed in between still wins, and both are told
        const b = body as unknown as { edits?: ManualEdit[]; ops?: ManualOp[]; from?: string; by?: string }
        let edits: ManualEdit[]
        let conflicts: ManualOp[] = []
        if (req.method === "PATCH") {
          const okOp = (o: ManualOp) => o && typeof o.selector === "string" && typeof o.key === "string" && typeof o.label === "string" && (o.value === null || typeof o.value === "string") && (o.was === null || typeof o.was === "string")
          if (!Array.isArray(b.ops) || !b.ops.every(okOp)) return send(400, { error: "ops must be a list of { selector, label, key, value, was }" })
          ;({ edits, conflicts } = applyManualOps(readManual(p.id, body.entry), b.ops))
        } else if (Array.isArray(b.edits)) edits = b.edits
        else return send(400, { error: "edits required" })
        fs.mkdirSync(path.dirname(manualPath(p.id, body.entry)), { recursive: true })
        if (edits.length) fs.writeFileSync(manualPath(p.id, body.entry), JSON.stringify(edits, null, 2))
        else fs.rmSync(manualPath(p.id, body.entry), { force: true })
        const by = typeof b.by === "string" ? b.by.slice(0, 40) : undefined
        live(server).ws.send({ type: "custom", event: "canvas:manual", data: { project: p.id, entry: body.entry, from: b.from, by, ops: b.ops ?? [], conflicts } })
        return send(200, { ok: true, edits, conflicts })
      }
    },
    "/draft-versions": async ({ url, send }) => {
      // A short hash of each draft's code: an approval is for one version, and a changed draft needs approving again.
      const dir = path.join(root, "src/projects", url.searchParams.get("project") ?? "", "drafts")
      const pp = pageProjects.get(url.searchParams.get("project") ?? "")
      if (pp) {
        const keys = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => isPageDraft(path.join(dir, f))) : []
        const hashes = await Promise.all(keys.map(async (k) => [k, await pageDraftHash(pp, k)] as const))
        return send(200, Object.fromEntries(hashes.filter(([, h]) => h)))
      }
      const { createHash } = await import("node:crypto")
      return send(200, fs.existsSync(dir) ? Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => [f.slice(0, -4), createHash("sha1").update(fs.readFileSync(path.join(dir, f))).digest("hex").slice(0, 10)])) : {})
    },
    "/draft-codes": async ({ url, send }) => {
      // Every fix's code, by draft key: the canvas reads what each fix no longer has (a value off the theme, fixed)
      const id = url.searchParams.get("project") ?? ""
      if (!/^[\w-]+$/.test(id) || pageProjects.has(id)) return send(200, {})
      const dir = path.join(root, "src/projects", id, "drafts")
      return send(200, fs.existsSync(dir) ? Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => [f.slice(0, -4), fs.readFileSync(path.join(dir, f), "utf8")])) : {})
    },
    "/drafts": async ({ url, send }) => {
      const dir = path.join(root, "src/projects", url.searchParams.get("project") ?? "", "drafts")
      if (pageProjects.has(url.searchParams.get("project") ?? "")) return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => isPageDraft(path.join(dir, f))) : [])
      return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => f.slice(0, -4)) : [])
    },
    "/draft": async ({ req, url, send }) => {
      const body = req.method === "GET" || req.method === "DELETE" ? Object.fromEntries(url.searchParams) : await readBody(req)
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
      const file = draftPath(p.id, body.entry)
      const rel = path.relative(root, file)
      if (isPage(p)) {
        // a page draft is a folder of files: its code, for reading, is the diff against where it started
        if (req.method === "DELETE") return writePageDraft(file, null), send(200, { ok: true })
        if (req.method === "POST" && !fs.existsSync(file)) await createPageDraft(p, body.entry)
        if (req.method === "PUT") return send(400, { error: "Edit a page fix's files in its folder: " + rel })
        return fs.existsSync(file) ? send(200, { file: rel, abs: file, code: await pageDraftDiff(p, body.entry) }) : send(404, { error: "no draft" })
      }
      if (req.method === "GET") return fs.existsSync(file) ? send(200, { file: rel, abs: file, code: fs.readFileSync(file, "utf8") }) : send(404, { error: "no draft" })
      if (req.method === "DELETE") {
        if (fs.existsSync(file)) fs.rmSync(file)
        return send(200, { ok: true })
      }
      if (req.method === "POST") {
        if (!fs.existsSync(file)) {
          fs.mkdirSync(path.dirname(file), { recursive: true })
          const code = body.where && /:\d+$/.test(body.where) ? draftFromSource(p, body.where, body.title ?? body.entry) : draftTemplate(body.title ?? body.entry)
          fs.writeFileSync(file, code)
        }
        return send(200, { file: rel, abs: file, code: fs.readFileSync(file, "utf8") })
      }
      if (req.method === "PUT") {
        if (typeof body.code !== "string") return send(400, { error: "code required" })
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, body.code)
        return send(200, { ok: true })
      }
    },
  }
}
