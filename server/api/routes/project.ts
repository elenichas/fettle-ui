/** Routes about the projects themselves: the watcher's status, AI on this machine, adding a project, restarting. */
import fs from "node:fs"
import path from "node:path"
import { type AiCall, findClaude } from "../../ai.ts"
import { root, stateDir } from "../../paths.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"
import { listOnboarding, readOnboarding, removeProject, sourceOf } from "../../onboarding.ts"

export function projectRoutes({ status, checkAll, jobs, saveJobs }: ApiContext): Routes {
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
        // one project's record, or (no id) every record: the progress panel shows any onboarding, whoever started it
        const id = url.searchParams.get("id")
        return send(200, id ? readOnboarding(id) : listOnboarding())
      }
      if (req.method === "POST") {
        const body = await readBody(req)
        // onboard a project again: from where it came, under the same id, after taking the old setup off the canvas
        const redo = typeof body.redo === "string" ? body.redo : ""
        if (redo) {
          if (readOnboarding(redo)?.state === "running") return send(409, { error: `${redo} is being set up already.` })
          const from = sourceOf(redo)
          if (!from) return send(404, { error: `Where ${redo} came from is not known: add it again with its link.` })
          body.url = from
          body.id = redo
        }
        const link = String(body.url ?? "").trim()
        if (!/^(https:\/\/|git@|\/)[\w@:./~-]+$/.test(link)) return send(400, { error: "Give a git link (https://… or git@…) or a folder path." })
        let id = (body.id || path.basename(link).replace(/\.git$/, "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
        if (!redo && fs.existsSync(path.join(root, "src/projects", id, "config.json"))) return send(409, { error: `A project called “${id}” exists already.`, id })
        if (typeof body.app === "string" && !body.id) {
          // the second run for a monorepo's app gets its own id: <repo>-<app>
          const withApp = `${id}-${path.basename(body.app)}`.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          if (fs.existsSync(path.join(root, "src/projects", withApp, "config.json"))) return send(409, { error: `A project called “${withApp}” exists already.`, id: withApp })
          body.id = withApp
          id = withApp
        }
        // the record first, as running: from here on, its files changing (the old ones removed, the new ones written)
        // does not reload open pages (server/onboarding.ts)
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ source: link, id, state: "running", steps: [], notes: [], log: [], startedAt: new Date().toISOString() }))
        if (redo) {
          removeProject(redo, { keepRecord: true })
          for (const k of Object.keys(jobs)) if (k.startsWith(`${redo}/`)) delete jobs[k]
          saveJobs()
        }
        const origin = `http://localhost:${server.config.server.port ?? 5173}`
        const { spawn } = await import("node:child_process")
        const app = typeof body.app === "string" && /^[\w./-]+$/.test(body.app) ? ["--app", body.app] : []
        // AI (sample content and flows) only when the person chose it: without, both come from the code
        const noAi = (body.ai as unknown) === false ? ["--no-ai"] : []
        const child = spawn(process.execPath, [path.join(root, "scripts/onboard/onboard.mjs"), link, "--id", id, "--server", origin, ...app, ...noAi, ...(process.env.CANVAS_ONBOARD_INTO ? ["--into", process.env.CANVAS_ONBOARD_INTO] : [])], { cwd: root, detached: true, stdio: "ignore", env: process.env })
        child.unref()
        return send(202, { id })
      }
    },
    "/remove": async ({ req, send }) => {
      // take a project off the canvas; its repo is not touched
      if (req.method !== "POST") return
      const id = String((await readBody(req)).id ?? "")
      if (!/^[\w-]+$/.test(id) || !fs.existsSync(path.join(root, "src/projects", id))) return send(404, { error: `No project “${id}”.` })
      if (readOnboarding(id)?.state === "running") return send(409, { error: `${id} is being set up: wait for it to finish, then remove it.` })
      removeProject(id)
      for (const k of Object.keys(jobs)) if (k.startsWith(`${id}/`)) delete jobs[k]
      saveJobs()
      return send(200, { ok: true })
    },
    "/check": async ({ req, server, send }) => {
      if (req.method !== "POST") return
      await checkAll(server)
      return send(200, status)
    },
  }
}
