/** Routes for Studies: scenarios (files in the project), where the app runs, runs of agents, and their reports. */
import { isSlug, type Scenario } from "../../../src/project/canvases/studies/scenario.ts"
import { type AppSettings, hasSettings, looksLive, publicSettings, readSettings, writeSettings } from "../../studies/app.ts"
import { deleteScenario, listScenarios, readScenario, writeScenario } from "../../studies/scenarios.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"

export function studiesRoutes({ projects }: ApiContext): Routes {
  const projectOf = (url: URL) => projects.find((x) => x.id === url.searchParams.get("project"))
  return {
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
        n.setupAt = new Date().toISOString()
        writeSettings(p, n)
        return send(200, { settings: publicSettings(n, true), live: n.source === "link" && looksLive(n.link) })
      }
    },
    "/studies/scenarios": async ({ req, url, server, send }) => {
      const p = projectOf(url)
      if (!p) return send(400, { error: "unknown project" })
      const changed = () => live(server).ws.send({ type: "custom", event: "canvas:studies", data: { project: p.id } })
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
  }
}
