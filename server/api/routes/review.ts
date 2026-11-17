/** Routes for review state: the shared store, placements, live check results, and the agent export. */
import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"
import { checkExport, isVersionName, tarOf, versionName } from "../../../src/project/canvases/audit/export-paths.ts"
import { applyOps, problemsOf, type StoreOp } from "../../../src/project/model/store-schema.ts"
import { git, root, stateDir } from "../../paths.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"
import { scannedCommit } from "../watcher.ts"

export function reviewRoutes({ projects }: ApiContext): Routes {
  return {
    "/placements": async ({ req, url, server, send }) => {
      // Where approved components live on the canvas: src/projects/<id>/placements.json (kept in git,
      // so a placed component stays on its page whatever later scans say).
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      if (!p) return send(400, { error: "unknown project" })
      const file = path.join(root, "src/projects", p.id, "placements.json")
      if (req.method === "GET") return send(200, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [])
      if (req.method === "PUT") {
        const body = (await readBody(req)) as unknown as { placements: unknown[] }
        if (!Array.isArray(body.placements)) return send(400, { error: "placements required" })
        fs.writeFileSync(file, JSON.stringify(body.placements, null, 2) + "\n")
        live(server).ws.send({ type: "custom", event: "canvas:placements", data: { project: p.id } })
        return send(200, { ok: true })
      }
    },
    "/store": async ({ req, url, server, send }) => {
      // Review state shared by everyone working on the project: decisions, finding dispositions, consolidation.
      // src/projects/<id>/review/<key>.json, kept in git like placements.
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      const k = url.searchParams.get("key") ?? ""
      if (!p || !/^[\w-]+$/.test(k)) return send(400, { error: "unknown project or key" })
      const file = path.join(root, "src/projects", p.id, "review", `${k}.json`)
      // a file that is not JSON, or not the shape its key needs, is reported, never handed over as if it were fine
      const current = (): { value: unknown; problems: string[] } => {
        if (!fs.existsSync(file)) return { value: null, problems: [] }
        try {
          const value = JSON.parse(fs.readFileSync(file, "utf8"))
          return { value, problems: problemsOf(k, value) }
        } catch (e) {
          return { value: null, problems: [`${path.relative(root, file)} is not valid JSON: ${(e as Error).message}`] }
        }
      }
      // written whole to a temporary file first, so a reader never sees half a file
      const write = (value: unknown) => {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        const tmp = `${file}.${process.pid}.tmp`
        fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n")
        fs.renameSync(tmp, file)
      }
      if (req.method === "GET") {
        const c = current()
        return c.problems.length ? send(422, { error: `The saved ${k} cannot be used: ${c.problems.slice(0, 5).join("; ")}`, problems: c.problems }) : send(200, { value: c.value })
      }
      if (req.method === "PUT" || req.method === "PATCH") {
        const body = (await readBody(req)) as unknown as { value?: unknown; ops?: StoreOp[]; from?: string }
        let next: unknown
        if (req.method === "PATCH") {
          // record by record, on top of what is saved now: changes to different records from two people both stay
          if (!Array.isArray(body.ops) || body.ops.some((o) => !Array.isArray(o?.path) || o.path.some((x) => typeof x !== "string"))) return send(400, { error: "ops must be a list of { path, value }" })
          const c = current()
          if (c.problems.length) return send(409, { error: `The saved ${k} cannot be used, so nothing was changed: ${c.problems.slice(0, 3).join("; ")}` })
          next = applyOps(c.value, body.ops)
        } else next = body.value
        const problems = problemsOf(k, next)
        if (problems.length) return send(400, { error: `Not saved: ${problems.slice(0, 5).join("; ")}`, problems })
        write(next)
        live(server).ws.send({ type: "custom", event: "canvas:store", data: { project: p.id, key: k, from: body.from } })
        return send(200, { ok: true, value: next })
      }
    },
    "/export": async ({ req, res, url, send }) => {
      // Export for agents (Audit canvas). The browser builds the files, since only it has the live checks. Each
      // export is kept as its own version (exports/<id>/versions/<when>/, the last ten), and exports/<id>/agent/
      // is always the latest, for agents pointed at it. Every path is checked first (src/project/canvases/audit/export-paths.ts).
      // GET lists the versions; GET with ?version= downloads one as a .tar.gz.
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      if (!p || !/^[\w-]+$/.test(p.id)) return send(400, { error: "unknown project" })
      const base = path.join(root, "exports", p.id)
      const versionsDir = path.join(base, "versions")
      const versions = () => (fs.existsSync(versionsDir) ? fs.readdirSync(versionsDir).filter(isVersionName).sort().reverse() : [])
      if (req.method === "GET") {
        const v = url.searchParams.get("version")
        if (!v) return send(200, { versions: versions() })
        if (!isVersionName(v) || !versions().includes(v)) return send(404, { error: "no such export" })
        const dir = path.join(versionsDir, v)
        const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
        const files = walk(dir).map((f) => [`${p.id}-audit-${v}/${path.relative(dir, f).split(path.sep).join("/")}`, new Uint8Array(fs.readFileSync(f))] as [string, Uint8Array])
        res.setHeader("Content-Type", "application/gzip")
        res.setHeader("Content-Disposition", `attachment; filename="${p.id}-audit-${v}.tar.gz"`)
        return res.end(zlib.gzipSync(tarOf(files)))
      }
      if (req.method !== "POST") return send(405, { error: "GET or POST" })
      const checked = checkExport(((await readBody(req)) as unknown as { files?: unknown }).files)
      if (!checked.ok) return send(400, { error: checked.error })
      const version = versionName(new Date())
      const write = (dir: string) => {
        const targets = Object.entries(checked.files).map(([rel, text]) => [path.resolve(dir, rel), text] as const)
        if (targets.some(([file]) => !file.startsWith(dir + path.sep))) return false
        fs.rmSync(dir, { recursive: true, force: true })
        for (const [file, text] of targets) {
          fs.mkdirSync(path.dirname(file), { recursive: true })
          fs.writeFileSync(file, text)
        }
        return true
      }
      const latest = path.join(base, "agent")
      if (!write(path.join(versionsDir, version)) || !write(latest)) return send(400, { error: "refused path" })
      for (const old of versions().slice(10)) fs.rmSync(path.join(versionsDir, old), { recursive: true, force: true })
      return send(200, { dir: latest, version, versions: versions(), count: Object.keys(checked.files).length })
    },
    "/results": async ({ req, url, send }) => {
      // The last live check of each entry's current version, for the commit it was scanned at. Statuses are then
      // known on every page. Each failing check also remembers the commit where it first appeared (compared with
      // the entry's result on the commit before), so a problem a merge caused is told apart from an old one.
      // Kept in the state folder: they are measurements.
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      if (!p) return send(400, { error: "unknown project" })
      const file = path.join(stateDir, "results", `${p.id}.json`)
      type Finding = { check: string; what: string; level: string; viewport?: string }
      type Result = { findings?: Finding[]; shown?: string; viewports?: string[]; themes?: string[]; theme?: string; issues?: number; warnings?: number; at?: number; unseen?: boolean; views?: Record<string, { findings: Finding[]; at?: number; theme?: string; viewport?: string }> }
      type Saved = { commit: string; results: Record<string, Result>; previous?: { commit: string; results: Record<string, Result> }; firstSeen: Record<string, Record<string, string>>; logs: Record<string, string[]> }
      const all: Saved = fs.existsSync(file) ? { firstSeen: {}, logs: {}, ...JSON.parse(fs.readFileSync(file, "utf8")) } : { commit: "", results: {}, firstSeen: {}, logs: {} }
      const commit = scannedCommit(p.id)
      const now: Saved =
        all.commit === commit
          ? all
          : { commit, results: {}, previous: all.commit ? { commit: all.commit, results: { ...(all.previous?.results ?? {}), ...all.results } } : all.previous, firstSeen: all.firstSeen, logs: all.logs }
      if (now.previous && !now.logs[commit])
        now.logs[commit] = (await git(p.abs, "log", "--format=%h %s", `${now.previous.commit}..${commit}`).catch(() => "")).split("\n").filter(Boolean)
      // the same element whatever its numbers say today (a countdown, a date)
      const failing = (r?: Result) => new Set((r?.findings ?? []).filter((f) => f.level === "fail").map((f) => `${f.check} on ${f.what.replace(/\d+/g, "#")}`))
      // a frame that failed to load its code (the dev server was restarting or preparing packages) measured
      // nothing: such results are not kept, and old ones are dropped
      const hiccup = (r?: Result) => (r?.findings ?? []).some((f) => f.check === "Renders" && /dynamically imported module|Importing a module script failed|Outdated Optimize Dep/i.test((f as { value?: string }).value ?? ""))
      for (const [k, r] of Object.entries(now.results)) if (hiccup(r)) (delete now.results[k], delete now.firstSeen[k])
      // "does not render" is about the code and its sample content, not the width: once a newer check of it
      // rendered, an older view's render failure is out of date (onboarding checks before sample content exists)
      const dropStaleRenders = (r: Result) => {
        const views = Object.values(r.views ?? {})
        const rendered = views.filter((v) => !v.findings.some((f) => f.check === "Renders")).map((v) => v.at ?? 0)
        if (!rendered.length) return false
        const latest = Math.max(...rendered)
        let changed = false
        for (const v of views)
          if ((v.at ?? 0) < latest && v.findings.some((f) => f.check === "Renders")) {
            v.findings = v.findings.filter((f) => f.check !== "Renders")
            changed = true
          }
        if (!changed) return false
        r.findings = (r.findings ?? []).filter((f) => f.check !== "Renders" || views.some((v) => v.findings.some((g) => g.check === "Renders" && g.what === f.what && g.viewport === f.viewport)))
        r.issues = r.findings.filter((f) => f.level === "fail").length
        r.warnings = r.findings.filter((f) => f.level === "warn").length
        return true
      }
      for (const r of Object.values(now.results)) dropStaleRenders(r)
      if (req.method === "GET") return send(200, { results: now.results, firstSeen: now.firstSeen, logs: now.logs })
      if (req.method === "PUT") {
        const body = (await readBody(req)) as unknown as { entry: string; result: Result }
        if (hiccup(body.result)) return send(200, { ok: true, firstSeen: now.firstSeen[body.entry] ?? {} })
        // Each width keeps its own result: checking desktop replaces desktop, never phone. A frame says which widths
        // it covered (one with no findings passed there); the result is all of them together. A frame now showing
        // another state (shown) starts over.
        // "on none of its screens" does not erase what was measured where it was found
        if (body.result.unseen && Object.keys(now.results[body.entry]?.views ?? {}).length) return send(200, { ok: true, firstSeen: now.firstSeen[body.entry] ?? {}, result: now.results[body.entry] })
        if (!body.result.unseen) {
          const prev = now.results[body.entry]
          const views = prev && (prev.shown ?? "") === (body.result.shown ?? "") && !prev.unseen ? { ...(prev.views ?? {}) } : {}
          // one measurement per theme and width: a theme that passes never erases another theme's failure
          const theme = body.result.theme ?? ""
          const covered = body.result.viewports ?? [...new Set((body.result.findings ?? []).map((f) => f.viewport ?? "Frame"))]
          // results saved before themes were kept apart (keyed by width alone) give way to themed ones
          for (const vp of covered.length ? covered : ["Frame"]) delete views[vp]
          for (const vp of covered.length ? covered : ["Frame"]) views[`${theme}::${vp}`] = { theme, viewport: vp, findings: (body.result.findings ?? []).filter((f) => (f.viewport ?? "Frame") === vp), at: body.result.at }
          // a newer check that rendered makes older render failures out of date (see dropStaleRenders)
          if (!(body.result.findings ?? []).some((f) => f.check === "Renders")) for (const v of Object.values(views)) v.findings = v.findings.filter((f) => f.check !== "Renders")
          // the same element failing in two themes is one finding, said once per theme
          const findings = Object.values(views).flatMap((v) => v.findings.map((f) => (v.theme && Object.values(views).some((o) => o.theme !== v.theme) ? { ...f, value: /· in /.test(String((f as { value?: string }).value)) ? (f as { value?: string }).value : `${(f as { value?: string }).value ?? ""} · in ${v.theme}` } : f)))
          const uniq = [...new Map(findings.map((f) => [`${f.check}|${f.what}|${f.viewport}|${(f as { value?: string }).value}`, f])).values()]
          body.result = { ...body.result, views, viewports: [...new Set(Object.values(views).map((v) => v.viewport ?? "Frame"))], themes: [...new Set(Object.values(views).map((v) => v.theme ?? ""))].filter(Boolean), findings: uniq, issues: uniq.filter((f) => f.level === "fail").length, warnings: uniq.filter((f) => f.level === "warn").length }
        }
        // a frame now showing another state than it did (the canvas changed, not the code) has nothing to compare
        const prior = now.previous?.results[body.entry]
        const before = prior && (prior.shown ?? "") === (body.result.shown ?? "") ? prior : undefined
        const was = failing(before)
        const seen = prior && !before ? {} : { ...(now.firstSeen[body.entry] ?? {}) }
        const current = failing(body.result)
        for (const k of Object.keys(seen)) if (!current.has(k)) delete seen[k]
        for (const k of current) if (!seen[k] && before && !was.has(k)) seen[k] = commit
        now.firstSeen[body.entry] = seen
        now.results[body.entry] = body.result
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, JSON.stringify(now))
        return send(200, { ok: true, firstSeen: seen, result: now.results[body.entry] })
      }
    },
  }
}
