/**
 * The canvas's dev-server API (/__canvas/*): routes in api/routes, Send to repo in api/send, and the watcher that
 * follows each repo's main branch (api/watcher.ts).
 */
import path from "node:path"
import type { Plugin, ViteDevServer } from "vite"
import type { ApiContext, Routes } from "./api/context.ts"
import { live } from "./api/http.ts"
import { createJobs } from "./api/jobs.ts"
import { agentRoutes } from "./api/routes/agent.ts"
import { draftsRoutes } from "./api/routes/drafts.ts"
import { editOpsRoutes } from "./api/routes/edit-ops.ts"
import { fixesRoutes } from "./api/routes/fixes.ts"
import { journeysRoutes } from "./api/routes/journeys.ts"
import { projectRoutes } from "./api/routes/project.ts"
import { reviewRoutes } from "./api/routes/review.ts"
import { sendRoutes } from "./api/routes/send.ts"
import { studiesRoutes } from "./api/routes/studies.ts"
import { specsRoutes } from "./api/routes/specs.ts"
import { createWatcher } from "./api/watcher.ts"
import { servePage } from "./page-draft.ts"
import { root } from "./paths.ts"
import { type LoadedProject, pageProjects } from "./projects.ts"
import { onboardingRunning, projectOfFile } from "./onboarding.ts"

export function canvasApi(projects: LoadedProject[]): Plugin {
  const { status, check } = createWatcher()
  const { jobs, saveJobs } = createJobs(projects)
  const ctx: ApiContext = { projects, status, jobs, saveJobs, checkAll: (server) => Promise.all(projects.map((p) => check(server, p))) }
  const routes: Routes = { ...projectRoutes(ctx), ...fixesRoutes(ctx), ...draftsRoutes(ctx), ...editOpsRoutes(ctx), ...reviewRoutes(ctx), ...sendRoutes(ctx), ...journeysRoutes(ctx), ...studiesRoutes(ctx), ...specsRoutes(), ...agentRoutes(ctx, () => routes) }

  return {
    name: "canvas-api",
    apply: "serve",
    // While a project is being onboarded, its files changing reloads nothing: the canvas reloads once, when it is done
    // (src/project/shell/onboarding-panel.tsx). The changed modules are still invalidated, so that reload is fresh.
    // (hotUpdate, not handleHotUpdate: only it is told of new and deleted files, which onboarding mostly makes; last,
    // so a glob import's own update is held back too)
    hotUpdate: {
      order: "post",
      handler({ file }) {
        const id = projectOfFile(file)
        if (id && onboardingRunning(id)) return []
      },
    },
    configureServer(server) {
      ;(globalThis as { __canvasServer?: ViteDevServer }).__canvasServer = server
      // a page project's draft is files, not a module: tell the frames that show it to reload
      server.watcher.on("all", (_event, file) => {
        const pg = file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]drafts[\\/]([\w-]+)[\\/]/)
        if (pg && pageProjects.has(pg[1])) {
          clearTimeout(pageReload.get(pg[2]))
          pageReload.set(pg[2], setTimeout(() => live(server).ws.send({ type: "custom", event: "canvas:page-draft", data: { project: pg[1], entry: pg[2] } }), 250))
        }
      })
      const pageReload = new Map<string, ReturnType<typeof setTimeout>>()
      // Tailwind only generates classes it has seen. When a draft appears or changes (autofix, AI fix,
      // you in an editor), reload the project's preview CSS so its new classes exist in the frames.
      server.watcher.on("all", (event, file) => {
        const m = file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]drafts[\\/][^\\/]+\.tsx$/)
        if (!m || event === "unlinkDir" || event === "addDir") return
        const css = path.join(root, "src/projects", m[1], "preview.css")
        for (const mod of server.moduleGraph.getModulesByFile(css) ?? []) server.reloadModule(mod)
      })
      const checkAll = () => ctx.checkAll(server)
      const first = setTimeout(checkAll, 1500)
      const timers = projects.map((p) => setInterval(() => check(server, p), (p.watch?.intervalSec ?? 30) * 1000))
      server.httpServer?.on("close", () => {
        clearTimeout(first)
        timers.forEach(clearInterval)
      })

      server.middlewares.use("/__canvas", async (req, res) => {
        const send = (code: number, body: unknown) => {
          res.statusCode = code
          res.setHeader("Content-Type", "application/json")
          res.end(JSON.stringify(body))
        }
        try {
          const url = new URL(req.url ?? "/", "http://x")
          // a page project's own files and API, for its frames (server/page-draft.ts)
          const pageRoute = url.pathname.match(/^\/(page|page-api)\/([\w-]+)\/(.*)$/)
          if (pageRoute) {
            const pp = pageProjects.get(pageRoute[2])
            if (!pp) return send(404, { error: "not a page project" })
            return await servePage(pp, pageRoute[1] === "page" ? "file" : "api", pageRoute[3], url.searchParams, req, res)
          }
          const route = routes[url.pathname]
          if (route) await route({ req, res, url, server, send })
          if (!res.writableEnded) send(404, { error: "not found" })
        } catch (e) {
          send(500, { error: String((e as Error).message ?? e) })
        }
      })
    },
  }
}
