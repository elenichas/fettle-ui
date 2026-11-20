/** Routes for Studies: scenarios (files in the project), where the app runs, runs of agents, and their reports. */
import { isSlug, type Scenario } from "../../../src/project/canvases/studies/scenario.ts"
import { deleteScenario, listScenarios, readScenario, writeScenario } from "../../studies/scenarios.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"

export function studiesRoutes({ projects }: ApiContext): Routes {
  const projectOf = (url: URL) => projects.find((x) => x.id === url.searchParams.get("project"))
  return {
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
