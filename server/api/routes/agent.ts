/** Routes for the design agent (server/agent): its conversation about one component, and what it knows and can do. */
import fs from "node:fs"
import path from "node:path"
import type { AddressInfo } from "node:net"
import type { ViteDevServer } from "vite"
import { AGENT_TOOLS, type AgentContext, type AgentKnows, type AgentView } from "../../../src/project/model/agent.ts"
import { findClaude } from "../../ai.ts"
import { isPage } from "../../page-draft.ts"
import { root } from "../../paths.ts"
import { isWorking, startTurn, stopTurn } from "../../agent/runtime.ts"
import { readConversation, resetConversation, saveConversation, shotFile, type Conversation } from "../../agent/store.ts"
import { currentCode, readSpec, restoreChange, undoChange } from "../../agent/tools.ts"
import { syncChanges, versionsNow } from "../../agent/versions.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"

/** This dev server, as the agent's tools reach it (the same routes the panel uses). */
function baseOf(server: ViteDevServer) {
  const a = live(server).httpServer?.address() as AddressInfo | string | null | undefined
  const port = a && typeof a === "object" ? a.port : (live(server).config.server.port ?? 5173)
  // where it listens: "localhost" is often only IPv6 (::1) on a Mac; every address ("::", "0.0.0.0") includes 127.0.0.1
  const host = a && typeof a === "object" && a.address !== "::" && a.address !== "0.0.0.0" ? (a.family === "IPv6" ? `[${a.address}]` : a.address) : "127.0.0.1"
  return `http://${host}:${port}`
}

const okContext = (c: unknown): c is AgentContext => !!c && typeof c === "object" && typeof (c as AgentContext).title === "string" && typeof (c as AgentContext).id === "string" && Array.isArray((c as AgentContext).findings)

export function agentRoutes({ projects }: ApiContext, routes: () => Routes): Routes {
  const notify = (server: ViteDevServer, c: Conversation) => live(server).ws.send({ type: "custom", event: "canvas:agent", data: { project: c.project, entry: c.entry, state: c.state } })
  const changed = (server: ViteDevServer, project: string, entry: string) => live(server).ws.send({ type: "custom", event: "canvas:history", data: { project, entry } })

  /** What the agent is given, line by line, as the panel shows it. */
  async function knows(server: ViteDevServer, c: Conversation): Promise<AgentKnows[]> {
    const p = projects.find((x) => x.id === c.project)!
    const ctx = c.context
    if (!ctx) return []
    const code = await currentCode(p, c.entry, ctx)
    const { from } = await readSpec({ base: baseOf(server), conv: c })
    const types = new Set(ctx.findings.map((f) => f.issueType).filter(Boolean))
    let policies = 0
    try {
      policies = Object.keys(JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "review", "policies.json"), "utf8")) ?? {}).length
    } catch {
      /* none chosen: the defaults */
    }
    let library = 0
    let tokens = 0
    try {
      const scan = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "scan.json"), "utf8")) as { components?: Array<{ library?: boolean; file: string }>; tokens?: unknown[] }
      const cfg = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { library?: string[] }
      library = (scan.components ?? []).filter((x) => x.library || cfg.library?.includes(x.file)).length
      tokens = scan.tokens?.length ?? 0
    } catch {
      /* not scanned */
    }
    return [
      { label: `The ${ctx.scope?.kind ?? "component"}`, detail: `${ctx.title}${ctx.where ? `, ${ctx.where}` : ""}${ctx.scope ? `. ${ctx.scope.text}` : ""}`, ok: true },
      { label: "Its code", detail: code.code ? `${code.fixed ? "The fix on the canvas" : "A copy of the repo's"}, ${code.code.split("\n").length} lines` : (code.why ?? "None it can change"), ok: !!code.code },
      (() => {
        const v = versionsNow(c.project, c.entry)
        return { label: "What is on the canvas", detail: `${ctx.fixed && v.index > 0 ? `A fix: version ${v.index + 1} of ${v.versions.length} (“${v.versions[v.index]?.label}”)` : "The repo's code, no fix"}${v.visual.length ? `, ${v.visual.length} visual edit${v.visual.length === 1 ? "" : "s"}` : ""}; read again before it says what is on the canvas`, ok: true }
      })(),
      { label: "Its findings", detail: `${ctx.findings.length} open on the ${ctx.fixed ? "fix" : "original"}${types.size ? `, of ${types.size} issue type${types.size === 1 ? "" : "s"}` : ""}${ctx.fixedFindings?.length ? `, ${ctx.fixedFindings.length} fixed` : ""}${ctx.editCheck ? `; the Edit tab's live check: ${ctx.editCheck.failing ? `${ctx.editCheck.failing} failing` : "nothing failing"}${ctx.editCheck.worse.length ? `, ${ctx.editCheck.worse.length} new from the edits` : ""}` : ""}; re-sent each time the canvas re-checks, so it sees what its changes and yours create`, ok: true },
      { label: "The theme and library", detail: `${ctx.theme ? `${ctx.theme}: ` : ""}${tokens} tokens, ${library} library components`, ok: tokens + library > 0 },
      { label: "The fix policies", detail: policies ? `This project's ${policies} choice${policies === 1 ? "" : "s"}, the defaults for the rest` : "The defaults (none chosen in Fix policies yet)", ok: true },
      { label: "The fix spec", detail: from === "built-in" ? "Not in this build yet: the app's built-in list of issue types instead" : "Every kind of problem and what can be done about it", ok: from !== "built-in" },
      { label: "A picture of the frame", detail: ctx.frames?.original || ctx.frames?.fix ? `When it looks: the ${ctx.fixed ? "fix or the original" : "original"}, as the canvas draws it` : "Not yet: the frame has not loaded", ok: !!(ctx.frames?.original || ctx.frames?.fix) },
    ]
  }

  async function view(server: ViteDevServer, project: string, entry: string): Promise<AgentView> {
    const c = readConversation(project, entry)
    // its change cards follow the history, whoever moved it (the header's Undo and Redo, Autofix, the Edit tab)
    if (!isWorking(project, entry) && syncChanges(c)) saveConversation(c)
    const p = projects.find((x) => x.id === project)!
    const has = (r: string) => r in routes()
    return {
      available: !!findClaude(),
      state: isWorking(project, entry) ? "working" : c.state === "working" ? "idle" : c.state,
      changing: isWorking(project, entry) ? c.changing : undefined,
      items: c.items,
      knows: await knows(server, c),
      tools: AGENT_TOOLS.map((t) =>
        t.name === "edit" && !has("/edit-ops")
          ? { ...t, available: false, why: "Comes with the new Editor: not in this build yet" }
          : t.name === "write_code" && isPage(p)
            ? { ...t, available: false, why: "Not for a plain HTML/CSS app yet" }
            : { ...t, available: true },
      ),
      costUsd: c.costUsd,
      startedAt: c.startedAt,
    }
  }

  const target = (body: Record<string, unknown>) => {
    const p = projects.find((x) => x.id === body.project)
    const entry = String(body.entry ?? "")
    return p && /^[\w-]+$/.test(entry) ? { p, entry } : null
  }

  return {
    "/agent": async ({ req, url, server, send }) => {
      if (req.method === "GET") {
        const t = target(Object.fromEntries(url.searchParams))
        if (!t) return send(400, { error: "unknown project or entry" })
        return send(200, await view(server, t.p.id, t.entry))
      }
      if (req.method !== "POST") return
      const body = (await readBody(req)) as unknown as Record<string, unknown>
      const t = target(body)
      if (!t) return send(400, { error: "unknown project or entry" })
      const text = typeof body.text === "string" ? body.text.trim().slice(0, 4000) : ""
      if (!text || !okContext(body.context)) return send(400, { error: "text and context required" })
      const bin = findClaude()
      if (!bin) return send(501, { error: "claude-cli-missing" })
      try {
        await startTurn({ project: t.p, entry: t.entry, text, context: body.context, claudeBin: bin, base: baseOf(server), notify: (c) => notify(server, c), changed: () => changed(server, t.p.id, t.entry) })
      } catch (e) {
        return send((e as { status?: number }).status ?? 500, { error: String((e as Error).message) })
      }
      return send(202, await view(server, t.p.id, t.entry))
    },
    "/agent/context": async ({ req, server, send }) => {
      // the canvas re-checked: the agent's read_state sees it, even during a turn
      if (req.method !== "POST") return
      const body = (await readBody(req)) as unknown as Record<string, unknown>
      const t = target(body)
      if (!t || !okContext(body.context)) return send(400, { error: "unknown project or entry" })
      // (before the first message too: "What the agent knows" shows what it will be given)
      const c = readConversation(t.p.id, t.entry)
      c.context = body.context
      c.contextAt = new Date().toISOString()
      saveConversation(c)
      return send(200, await view(server, t.p.id, t.entry))
    },
    "/agent/stop": async ({ req, send }) => {
      if (req.method !== "POST") return
      const t = target((await readBody(req)) as unknown as Record<string, unknown>)
      if (!t) return send(400, { error: "unknown project or entry" })
      return send(200, { stopped: stopTurn(t.p.id, t.entry) })
    },
    "/agent/reset": async ({ req, server, send }) => {
      if (req.method !== "POST") return
      const t = target((await readBody(req)) as unknown as Record<string, unknown>)
      if (!t) return send(400, { error: "unknown project or entry" })
      if (isWorking(t.p.id, t.entry)) return send(409, { error: "Stop the agent first." })
      notify(server, resetConversation(t.p.id, t.entry))
      return send(200, await view(server, t.p.id, t.entry))
    },
    "/agent/version": async ({ req, server, send }) => {
      // the panel's Undo and "Use this again" on one of the agent's changes
      if (req.method !== "POST") return
      const body = (await readBody(req)) as unknown as Record<string, unknown>
      const t = target(body)
      if (!t || typeof body.id !== "string") return send(400, { error: "unknown project or entry" })
      if (isWorking(t.p.id, t.entry)) return send(409, { error: "The agent is working: wait for it, or stop it." })
      const c = readConversation(t.p.id, t.entry)
      const ctx = { project: t.p, entry: t.entry, conv: c, changed: () => changed(server, t.p.id, t.entry) }
      const r = body.action === "undo" ? undoChange(ctx, body.id) : restoreChange(ctx, body.id)
      if (!r.ok) return send(409, { error: r.why })
      saveConversation(c)
      notify(server, c)
      return send(200, await view(server, t.p.id, t.entry))
    },
    "/agent/shot": async ({ url, res, send }) => {
      const t = target(Object.fromEntries(url.searchParams))
      const name = url.searchParams.get("name") ?? ""
      if (!t || !/^\d+\.jpg$/.test(name)) return send(400, { error: "unknown picture" })
      const f = shotFile(t.p.id, t.entry, name)
      if (!fs.existsSync(f)) return send(404, { error: "no picture" })
      res.setHeader("Content-Type", "image/jpeg")
      res.setHeader("Cache-Control", "max-age=86400")
      res.end(fs.readFileSync(f))
    },
  }
}
