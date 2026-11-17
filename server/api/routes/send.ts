/** Routes for Send to repo: what waits to be sent, sending it, and what each send and branch became. */
import fs from "node:fs"
import path from "node:path"
import { findClaude } from "../../ai.ts"
import { directPlan } from "../../direct-fix.ts"
import { draftPath } from "../../drafts.ts"
import { countUses } from "../../merge.ts"
import { isPage } from "../../page-draft.ts"
import { git, run, stateDir } from "../../paths.ts"
import { readScan } from "../../project-files.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"
import { appliedList, readSent, saveSend } from "../send/records.ts"
import { sendToRepo } from "../send/run.ts"
import { type ApplyRequest, type SendItem, type SendRecord, itemProblem, prState, readApplied, readOutbox, writeOutbox } from "../send/state.ts"

export function sendRoutes({ projects }: ApiContext): Routes {
  return {
    "/applied": async ({ url, server, send }) => {
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      if (!p) return send(400, { error: "unknown project" })
      return send(200, await appliedList(server, p))
    },
    "/variant-uses": async ({ url, send }) => {
      // how many uses each value of a component's prop has in the repo (merges show what moves)
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      const component = url.searchParams.get("component") ?? ""
      const prop = url.searchParams.get("prop") ?? ""
      const lib = p && ((readScan(p.id) as { libraryButtons?: Array<{ name: string; file: string }> }).libraryButtons ?? []).find((b) => b.name === component)
      if (!p || !lib || !/^\w+$/.test(prop)) return send(400, { error: "unknown project, component or prop" })
      const c = countUses(p.abs, lib.file, component, prop, p.aliasRoot)
      return send(200, { ...c, unknown: c.unknown.map((u) => ({ file: u.file, line: u.line, expr: u.expr })) })
    },
    "/outbox": async ({ req, url, server, send }) => {
      // Changes waiting for Send to repo that are not a drafted fix: instructions, decisions, consolidation plans,
      // a folder to remove. Adding one touches nothing in the repo.
      const body = req.method === "PUT" ? ((await readBody(req)) as unknown as { project: string; item: ApplyRequest }) : { project: url.searchParams.get("project") ?? "", item: null }
      const p = projects.find((x) => x.id === body.project)
      if (!p) return send(400, { error: "unknown project" })
      const box = readOutbox(p.id)
      if (req.method === "GET") return send(200, box)
      if (req.method === "PUT") {
        const item = body.item
        if (!item || !/^[\w-]+$/.test(item.entry ?? "")) return send(400, { error: "unknown entry" })
        const bad = itemProblem(p, item)
        if (bad) return send(400, { error: bad })
        box[item.entry] = { ...item, project: p.id, at: new Date().toISOString() }
      } else if (req.method === "DELETE") delete box[url.searchParams.get("entry") ?? ""]
      else return send(405, { error: "GET, PUT or DELETE" })
      writeOutbox(p.id, box)
      live(server).ws.send({ type: "custom", event: "canvas:outbox", data: { project: p.id } })
      return send(200, box)
    },
    "/send": async ({ req, url, server, send }) => {
      const p = projects.find((x) => x.id === (url.searchParams.get("project") ?? ""))
      if (!p) return send(400, { error: "unknown project" })
      if (req.method === "GET") {
        const remote = await git(p.abs, "remote", "get-url", "origin").catch(() => "")
        const github = /github\.com[:/]/.test(remote)
        const gh = github && (await run("gh", ["--version"], { timeout: 10_000 }).then(() => true, () => false))
        const watchRef = `origin/${p.watch?.branch ?? "main"}`
        // sent and since merged: every commit it carries is in main (a squash merge is seen by its pull request)
        const sends = await Promise.all(
          readSent(p.id).map(async (r) => {
            if (r.state !== "done" || !r.sha) return r
            const merged = await git(p.abs, "merge-base", "--is-ancestor", r.sha, watchRef).then(() => true, () => false)
            if (merged || !r.pushed?.pr || !gh) return { ...r, merged }
            const state = await prState(r.pushed.pr)
            return { ...r, merged: state === "MERGED", closed: state === "CLOSED" }
          }),
        )
        return send(200, { remote, gh, claude: !!findClaude(), watch: p.watch?.branch ?? "main", sends })
      }
      if (req.method !== "POST") return send(405, { error: "GET or POST" })
      const body = (await readBody(req)) as unknown as { branch: string; title?: string; items: Array<SendItem & { what: string }> }
      const branch = String(body.branch ?? "").trim()
      if (!branch || !(await run("git", ["check-ref-format", "--branch", branch]).then(() => true, () => false)) || branch.startsWith("-")) return send(400, { error: `“${branch}” cannot be a branch name: use letters, numbers, - and /, without spaces.` })
      if (await git(p.abs, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`).then(() => true, () => false)) return send(409, { error: `${p.repo} already has a branch called ${branch}: choose another name.` })
      if (readSent(p.id).some((r) => r.state === "running")) return send(409, { error: "A send is still running: wait for it to finish." })
      const items = (Array.isArray(body.items) ? body.items : []).filter((it) => it && /^[\w-]+$/.test(it.entry ?? ""))
      if (!items.length) return send(400, { error: "Nothing is ticked to send." })
      for (const it of items) {
        const bad = itemProblem(p, it)
        if (bad) return send(400, { error: `${it.title ?? it.entry}: ${bad}` })
        if (readApplied(p.id)[it.entry]?.state === "running") return send(409, { error: `${it.title ?? it.entry} is being written already.` })
      }
      // what the canvas can write by itself first, then Claude's, which then sees the others
      const order = (it: SendItem) => (it.ops?.length ? 0 : it.kind === "fix" && !it.edits ? 1 : 2)
      items.sort((a, b) => order(a) - order(b))
      const at = new Date().toISOString()
      const rec: SendRecord = {
        id: Date.now().toString(36),
        branch,
        title: String(body.title ?? "").trim() || `Canvas: ${items.length === 1 ? (items[0].title ?? items[0].entry) : `${items.length} changes`}`,
        at,
        state: "running",
        worktree: path.join(stateDir, "worktrees", `${p.id}-send-${branch.replace(/[^\w-]+/g, "-")}`),
        items: items.map((it) => ({ entry: it.entry, title: it.title ?? it.entry, what: String(it.what ?? "").slice(0, 200), state: "waiting" })),
      }
      if (fs.existsSync(rec.worktree)) return send(409, { error: `A worktree for ${branch} is left from before (${rec.worktree}): choose another name.` })
      saveSend(server, p, rec)
      void sendToRepo(server, p, rec, items).then(() => {
        // what was sent is no longer waiting
        const box = readOutbox(p.id)
        for (const r of rec.items) if (r.state === "done") delete box[r.entry]
        writeOutbox(p.id, box)
        live(server).ws.send({ type: "custom", event: "canvas:outbox", data: { project: p.id } })
      })
      return send(202, rec)
    },
    "/apply-plan": async ({ url, send }) => {
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      const entry = url.searchParams.get("entry") ?? ""
      if (!p || !/^[\w-]+$/.test(entry)) return send(400, { error: "unknown project or entry" })
      const draft = draftPath(p.id, entry)
      const plan = !isPage(p) && fs.existsSync(draft) ? directPlan(p, draft, p.abs) : null
      return send(200, { direct: isPage(p) || (!!plan && "edits" in plan), reason: plan && "reason" in plan ? plan.reason : undefined, names: plan && "edits" in plan ? plan.names : undefined, file: plan && "edits" in plan ? plan.file : undefined, claude: !!findClaude() })
    },
  }
}
