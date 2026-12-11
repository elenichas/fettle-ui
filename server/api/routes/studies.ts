/** Routes for Studies: scenarios (files in the project), where the app runs, runs of agents, and their reports. */
import fs from "node:fs"
import type { ViteDevServer } from "vite"
import path from "node:path"
import { type AgentSpec, DEFAULT_PANEL, EFFORTS, MODELS } from "../../../src/project/canvases/studies/run.ts"
import { isSlug, type Scenario } from "../../../src/project/canvases/studies/scenario.ts"
import { findClaude } from "../../ai.ts"
import { newRun, runStudy } from "../../studies/harness.ts"
import { activeFor, clearActive, deleteRun, isRunId, listRuns, newRunId, readRun, runDir, setActive } from "../../studies/runs.ts"
import { type AppSettings, hasSettings, looksLive, publicSettings, readSettings, writeSettings } from "../../studies/app.ts"
import { deleteScenario, listScenarios, readScenario, writeScenario } from "../../studies/scenarios.ts"
import { altJob, deleteAlternative, isMeasureKey, listAlternatives, makeAlternatives, readMeasures, saveMeasure } from "../../studies/journeys.ts"
import type { AltBrief } from "../../../src/project/canvases/studies/alternatives.ts"
import type { JourneyMeasure } from "../../../src/project/canvases/studies/journey-metrics.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"

export function studiesRoutes({ projects }: ApiContext): Routes {
  const projectOf = (url: URL) => projects.find((x) => x.id === url.searchParams.get("project"))
  // a scenario edited in its file (not on the canvas) shows on the canvas too
  const watched = new WeakSet<object>()
  const watch = (server: ViteDevServer) => {
    if (watched.has(server.watcher)) return
    watched.add(server.watcher)
    server.watcher.on("all", (_e, file) => {
      const m = file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]studies[\\/][\w-]+\.md$/)
      if (m) live(server).ws.send({ type: "custom", event: "canvas:studies", data: { project: m[1] } })
      // an alternative journey written (by Claude, or by hand) shows on the canvas as it lands
      const a = file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]alternatives[\\/][\w-]+[\\/][\w-]+\.(json|tsx)$/)
      if (a) live(server).ws.send({ type: "custom", event: "canvas:journey-studies", data: { project: a[1] } })
    })
  }
  return {
    "/studies/status": async ({ url, send }) => {
      // whether studies can run here (they need Claude Code), and what is running now
      const p = projectOf(url)
      if (!p) return send(400, { error: "unknown project" })
      return send(200, { claude: !!findClaude(), running: activeFor(p.id).map((a) => a.run.id) })
    },
    "/studies/runs": async ({ url, send }) => {
      const p = projectOf(url)
      if (!p) return send(400, { error: "unknown project" })
      return send(200, { runs: listRuns(p.id) })
    },
    "/studies/run": async ({ req, url, server, send }) => {
      const p = projectOf(url)
      if (!p) return send(400, { error: "unknown project" })
      const id = url.searchParams.get("id") ?? ""
      if (req.method === "GET") {
        const r = readRun(p.id, id)
        return r ? send(200, { run: r }) : send(404, { error: "no such run" })
      }
      if (req.method === "DELETE") {
        if (activeFor(p.id).some((a) => a.run.id === id)) return send(409, { error: "It is still running: stop it first." })
        deleteRun(p.id, id)
        live(server).ws.send({ type: "custom", event: "canvas:studies", data: { project: p.id } })
        return send(200, { ok: true })
      }
      if (req.method === "POST") {
        // start a run: one scenario, a panel of agents, where the app runs from the saved settings
        const body = (await readBody(req)) as unknown as { slug?: string; agents?: AgentSpec[]; concurrency?: number; confirmLive?: boolean }
        const bin = findClaude()
        if (!bin) return send(501, { error: "Studies need Claude Code on this machine, and it was not found." })
        const sc = readScenario(p.id, String(body.slug ?? ""))
        if (!sc) return send(404, { error: "No such scenario." })
        if (sc.problems.length) return send(400, { error: `Fix the scenario first: ${sc.problems.join(" ")}` })
        if (!hasSettings(p)) return send(409, { error: "Say where the app runs first.", setup: true })
        const settings = readSettings(p)
        if (settings.source === "link" && looksLive(settings.link) && !body.confirmLive) return send(409, { error: `${settings.link} may be the live app. Confirm to run agents on it.`, confirmLive: true })
        if (activeFor(p.id).length) return send(409, { error: "A study is running for this project already." })
        const agents = (body.agents?.length ? body.agents : DEFAULT_PANEL).slice(0, 6).map((a, i) => ({ id: `a${i + 1}`, model: MODELS[a.model] ? a.model : DEFAULT_PANEL[0].model, effort: EFFORTS.includes(a.effort) ? a.effort : "medium" }))
        const concurrency = Math.max(1, Math.min(6, Math.round(Number(body.concurrency) || 3)))
        const run = newRun({ id: newRunId(sc.scenario.slug), project: p.id, scenario: sc.scenario, source: settings.source, agents, concurrency })
        const notify = () => live(server).ws.send({ type: "custom", event: "canvas:study", data: { project: p.id, id: run.id } })
        const { stop, done } = runStudy(run, { project: p, scenario: sc.scenario, settings, agents, concurrency, claudeBin: bin, dir: runDir(p.id, run.id), onChange: notify })
        setActive(run, stop)
        void done.finally(() => (clearActive(run), notify(), live(server).ws.send({ type: "custom", event: "canvas:studies", data: { project: p.id } })))
        return send(202, { id: run.id })
      }
    },
    "/studies/stop": async ({ req, url, send }) => {
      if (req.method !== "POST") return
      const p = projectOf(url)
      const a = p && activeFor(p.id).find((x) => x.run.id === url.searchParams.get("id"))
      if (!a) return send(404, { error: "Not running." })
      a.stop()
      return send(200, { ok: true })
    },
    "/studies/shot": async ({ url, res, send }) => {
      // a screenshot from a run, for the report and the live view
      const p = projectOf(url)
      const id = url.searchParams.get("id") ?? ""
      const file = url.searchParams.get("file") ?? ""
      if (!p || !isRunId(id) || !/^[\w-]+\.jpg$/.test(file)) return send(400, { error: "bad request" })
      const f = path.join(runDir(p.id, id), "shots", file)
      if (!fs.existsSync(f)) return send(404, { error: "no such screenshot" })
      res.setHeader("Content-Type", "image/jpeg")
      res.setHeader("Cache-Control", "private, max-age=31536000, immutable")
      return res.end(fs.readFileSync(f))
    },
    "/studies/settings": async ({ req, url, send }) => {
      // where the app runs for this project's studies, asked once and kept on this machine (never in git)
      const p = projectOf(url)
      if (!p) return send(400, { error: "unknown project" })
      if (req.method === "GET") {
        const s = readSettings(p)
        return send(200, { settings: publicSettings(s, hasSettings(p)), live: s.source === "link" && looksLive(s.link) })
      }
      if (req.method === "PUT") {
        const body = (await readBody(req)) as unknown as { settings?: Partial<AppSettings> }
        const old = readSettings(p)
        const n = { ...old, ...body.settings, account: { ...old.account, ...body.settings?.account } } as AppSettings
        if (!["dev", "build", "link"].includes(n.source)) return send(400, { error: "source is dev, build or link" })
        // the canvas only ever sees "•••" for a secret: that, sent back, keeps the one saved
        if (n.bypassToken === "•••") n.bypassToken = old.bypassToken
        if (n.account.password === "•••") n.account.password = old.account.password
        for (const k of ["dev", "build", "preview", "env", "link", "bypassHeader", "bypassToken"] as const) n[k] = String(n[k] ?? "")
        delete (n as { saved?: boolean }).saved
        n.setupAt = new Date().toISOString()
        writeSettings(p, n)
        return send(200, { settings: publicSettings(n, true), live: n.source === "link" && looksLive(n.link) })
      }
    },
    "/studies/scenarios": async ({ req, url, server, send }) => {
      const p = projectOf(url)
      if (!p) return send(400, { error: "unknown project" })
      const changed = () => live(server).ws.send({ type: "custom", event: "canvas:studies", data: { project: p.id } })
      watch(server)
      if (req.method === "GET") return send(200, { scenarios: listScenarios(p.id) })
      if (req.method === "PUT" || req.method === "POST") {
        // PUT saves one scenario (made on the canvas, or edited there); POST adds several new ones (Draft from flows),
        // leaving any that exist already as they are
        const body = (await readBody(req)) as unknown as { scenario?: Scenario; scenarios?: Scenario[] }
        const list = req.method === "PUT" ? (body.scenario ? [body.scenario] : []) : (body.scenarios ?? [])
        if (!list.length || list.some((s) => !s || !isSlug(String(s.slug)) || typeof s.goal !== "string")) return send(400, { error: "Each scenario needs a slug (letters, digits, dashes) and a goal." })
        const added: string[] = []
        const kept: string[] = []
        for (const s of list) {
          if (req.method === "POST" && readScenario(p.id, s.slug)) {
            kept.push(s.slug)
            continue
          }
          writeScenario(p.id, s)
          added.push(s.slug)
        }
        changed()
        return send(200, { added, kept, scenarios: listScenarios(p.id) })
      }
      if (req.method === "DELETE") {
        deleteScenario(p.id, url.searchParams.get("slug") ?? "")
        changed()
        return send(200, { scenarios: listScenarios(p.id) })
      }
    },
    "/studies/journeys": async ({ req, url, server, send }) => {
      // what the canvas measured on the journeys (and on their alternatives), kept on this machine
      const p = projectOf(url)
      if (!p) return send(400, { error: "unknown project" })
      if (req.method === "GET") return send(200, readMeasures(p.id))
      if (req.method === "PUT") {
        const body = (await readBody(req)) as unknown as { key?: string; measure?: JourneyMeasure }
        if (!body.key || !isMeasureKey(body.key) || !body.measure || !Array.isArray(body.measure.presses)) return send(400, { error: "A measure needs a key (<flow>@phone|desktop) and its presses." })
        saveMeasure(p.id, body.key, body.measure)
        live(server).ws.send({ type: "custom", event: "canvas:journey-studies", data: { project: p.id } })
        return send(200, { ok: true })
      }
    },
    "/studies/alternatives": async ({ req, url, server, send }) => {
      // alternative journeys: list them, make some (AI), delete one
      const p = projectOf(url)
      if (!p) return send(400, { error: "unknown project" })
      watch(server)
      const flow = url.searchParams.get("flow") ?? undefined
      if (flow !== undefined && !/^[\w-]+$/.test(flow)) return send(400, { error: "Say which journey." })
      const changed = () => live(server).ws.send({ type: "custom", event: "canvas:journey-studies", data: { project: p.id } })
      if (req.method === "GET") return send(200, { alternatives: await listAlternatives(p.id, flow), job: flow ? altJob(p.id, flow) : null, claude: !!findClaude() })
      if (req.method === "DELETE") {
        deleteAlternative(p.id, flow ?? "", url.searchParams.get("alt") ?? "")
        changed()
        return send(200, { ok: true })
      }
      if (req.method === "POST") {
        const body = (await readBody(req)) as unknown as { brief?: AltBrief }
        const b = body.brief
        if (!b?.flow?.id || !/^[\w-]+$/.test(b.flow.id) || !Array.isArray(b.flow.screens)) return send(400, { error: "Say which journey." })
        const bin = findClaude()
        if (!bin) return send(501, { error: "Making alternatives needs Claude Code on this machine, and it was not found." })
        if (altJob(p.id, b.flow.id)?.state === "running") return send(409, { error: "Alternatives to this journey are being made already." })
        const brief: AltBrief = { ...b, count: Math.max(1, Math.min(4, Math.round(Number(b.count) || 3))), ask: b.ask ? String(b.ask).slice(0, 400) : undefined, files: (b.files ?? []).slice(0, 20) }
        void makeAlternatives(p, bin, brief, changed)
        return send(202, { ok: true })
      }
    },
  }
}
