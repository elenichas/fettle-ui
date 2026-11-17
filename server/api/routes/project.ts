/** Routes about the projects themselves: the watcher's status, AI on this machine, adding a project, restarting. */
import fs from "node:fs"
import path from "node:path"
import { type AiCall, findClaude } from "../../ai.ts"
import { root, stateDir } from "../../paths.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"

export function projectRoutes({ status, checkAll }: ApiContext): Routes {
  return {
    "/status": async ({ send }) => {
    return send(200, status)
    },
    "/ai": async ({ url, send }) => {
      // whether AI is available here, and what it did for a project (newest first)
      const id = url.searchParams.get("project") ?? ""
      const file = /^[\w-]+$/.test(id) ? path.join(stateDir, "ai-log", `${id}.jsonl`) : ""
      const calls = file && fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as AiCall).reverse().slice(0, 200) : []
      return send(200, { available: !!findClaude(), calls })
    },
    "/reload": async ({ req, server, send }) => {
      if (req.method !== "POST") return
      // a project was added (onboarding): restart so the dev server loads its repo
      send(202, { ok: true })
      setTimeout(() => void live(server).restart(), 100)
      return
    },
    "/onboard": async ({ req, url, server, send }) => {
      // Add a project from a repo link: scripts/onboard/onboard.mjs runs on its own (it survives the restart it asks
      // for), writing its progress to <state>/onboard/<id>.json
      const dir = path.join(stateDir, "onboard")
      if (req.method === "GET") {
        const id = url.searchParams.get("id")
        const f = id && path.join(dir, `${id}.json`)
        return send(200, f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null)
      }
      if (req.method === "POST") {
        const body = await readBody(req)
        const link = String(body.url ?? "").trim()
        if (!/^(https:\/\/|git@|\/)[\w@:./~-]+$/.test(link)) return send(400, { error: "Give a git link (https://… or git@…) or a folder path." })
        let id = (body.id || path.basename(link).replace(/\.git$/, "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
        if (fs.existsSync(path.join(root, "src/projects", id, "config.json"))) return send(409, { error: `A project called “${id}” exists already.`, id })
        if (typeof body.app === "string" && !body.id) {
          // the second run for a monorepo's app gets its own id: <repo>-<app>
          const withApp = `${id}-${path.basename(body.app)}`.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          if (fs.existsSync(path.join(root, "src/projects", withApp, "config.json"))) return send(409, { error: `A project called “${withApp}” exists already.`, id: withApp })
          body.id = withApp
          id = withApp
        }
        const origin = `http://localhost:${server.config.server.port ?? 5173}`
        const { spawn } = await import("node:child_process")
        const app = typeof body.app === "string" && /^[\w./-]+$/.test(body.app) ? ["--app", body.app] : []
        // AI (sample content and flows) only when the person chose it: without, both come from the code
        const noAi = (body.ai as unknown) === false ? ["--no-ai"] : []
        const child = spawn(process.execPath, [path.join(root, "scripts/onboard/onboard.mjs"), link, "--id", id, "--server", origin, ...app, ...noAi, ...(process.env.CANVAS_ONBOARD_INTO ? ["--into", process.env.CANVAS_ONBOARD_INTO] : [])], { cwd: root, detached: true, stdio: "ignore", env: process.env })
        child.unref()
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ source: link, id, state: "running", steps: [], notes: [], log: [] }))
        return send(202, { id })
      }
    },
    "/check": async ({ req, server, send }) => {
      if (req.method !== "POST") return
      await checkAll(server)
      return send(200, status)
    },
  }
}
