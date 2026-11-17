/**
 * The canvas's dev-server API (/__canvas/*): draft fixes, Autofix and AI fix, sending changes to a repo branch, and a
 * watcher that follows each repo's main branch.
 */
import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"
import type { Plugin, ViteDevServer } from "vite"
import { checkExport, isVersionName, tarOf, versionName } from "../src/project/canvases/audit/export-paths.ts"
import { applyManualOps, type ManualOp } from "../src/project/model/manual.ts"
import { chosen, policyBrief } from "../src/project/fixes/policies.ts"
import { applyOps, problemsOf, type StoreOp } from "../src/project/model/store-schema.ts"
import { type AiCall, type AutofixJob, findClaude, loggedAi } from "./ai.ts"
import { alignToFamilies, growTargets, lintSwaps, autofixCode, autofixCss, autofixCssInJs, autofixMarkup, cssRules, restyleByRole, type AutofixConfig } from "./autofix.ts"
import { applyDirect, directPlan } from "./direct-fix.ts"
import { type ManualEdit, draftFromSource, draftPath, draftTemplate, manualPath, pageParseError, parseError, readManual, screenWhere } from "./drafts.ts"
import { type History, afterFix, beforeFix, historyFile, historyOf, moveHistory } from "./history.ts"
import { applyMergeVariant, countUses, type MergeVariantOp } from "./merge.ts"
import { applyOps as applyRepoOps } from "./ops.ts"
import { applyPageDraft, createPageDraft, isPage, isPageDraft, pageDraftDiff, pageDraftHash, pageMatchesDraft, servePage, writePageDraft } from "./page-draft.ts"
import { git, root, run, stateDir } from "./paths.ts"
import { deviationsToAlign, lintFor, pageComponent, readPolicies, readScan, smallTargets } from "./project-files.ts"
import { type LoadedProject, pageProjects } from "./projects.ts"
import { autofixPrompt, editLine, flowReviewPrompt, pagePrompt } from "./prompts.ts"
import { type RepoStatus, packagesOfRepo, repoLock } from "./repo-status.ts"
import { type AppliedRecord, type ApplyRequest, type Pushed, type RepoChecks, type SendItem, type SendRecord, itemProblem, prState, readApplied, readOutbox, writeApplied, writeOutbox } from "./send.ts"

function readBody(req: import("node:http").IncomingMessage): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    let data = ""
    req.on("data", (c) => (data += c))
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {})
      } catch (e) {
        reject(e)
      }
    })
  })
}

/** The dev server that is running now: a job started before an in-process restart reports through the new one. */
const live = (server: ViteDevServer) => (globalThis as { __canvasServer?: ViteDevServer }).__canvasServer ?? server

export function canvasApi(projects: LoadedProject[]): Plugin {
  const status: Record<string, RepoStatus> = {}
  const scanning = new Set<string>()
  // AI fix jobs are kept on disk: a dev server restart (editing its config, say) kills the Claude process, and the
  // canvas must say so instead of waiting for a result that will never come. The same goes for Send to repo.
  const jobsFile = path.join(stateDir, "jobs.json")
  const interrupted = "The dev server restarted while this was running, so it stopped. Run it again."
  // Vite restarts the server inside the same process (config edits), and Claude keeps running through that: the
  // jobs live on globalThis so the new server still knows them. Only a new process means they were stopped.
  const g = globalThis as { __canvasJobs?: Record<string, AutofixJob>; __canvasStarted?: boolean }
  const freshProcess = !g.__canvasStarted
  g.__canvasStarted = true
  const jobs: Record<string, AutofixJob> = (g.__canvasJobs ??= (() => {
    try {
      const saved = JSON.parse(fs.readFileSync(jobsFile, "utf8")) as Record<string, AutofixJob>
      for (const j of Object.values(saved)) if (j.state === "running") Object.assign(j, { state: "error", endedAt: new Date().toISOString(), error: interrupted })
      return saved
    } catch {
      return {}
    }
  })())
  const saveJobs = () => {
    fs.mkdirSync(stateDir, { recursive: true })
    fs.writeFileSync(jobsFile, JSON.stringify(jobs, null, 2))
  }
  saveJobs()
  for (const p of freshProcess ? projects : []) {
    const recs = readApplied(p.id)
    const stuck = Object.values(recs).filter((r) => r.state === "running")
    for (const r of stuck) Object.assign(r, { state: "error", error: interrupted })
    if (stuck.length) writeApplied(p.id, recs)
  }

  const scan = (id: string) => run(process.execPath, [path.join(root, "scripts/scan-project.mjs"), id], { cwd: root, timeout: 60_000 })
  const scannedCommit = (id: string) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "scan.json"), "utf8")).commit as string
    } catch {
      return ""
    }
  }

  async function check(server: ViteDevServer, p: LoadedProject) {
    // a project removed while the server runs: never fetch or rescan it back into existence
    if (!fs.existsSync(path.join(root, "src/projects", p.id, "config.json"))) return
    const watch = p.watch?.branch ?? "main"
    try {
      const branch = await git(p.abs, "rev-parse", "--abbrev-ref", "HEAD")
      await git(p.abs, "fetch", "--quiet", "origin", watch).catch((e) => {
        throw new Error(`fetch failed: ${String(e.message ?? e).split("\n")[0]}`)
      })
      const remote = await git(p.abs, "rev-parse", "--short", `origin/${watch}`)
      let local = await git(p.abs, "rev-parse", "--short", "HEAD")
      const dirty = (await git(p.abs, "status", "--porcelain", "--untracked-files=no")) !== ""
      let behind = false
      let pulled: RepoStatus["lastPull"]
      if (local !== remote) {
        const fastForward = await git(p.abs, "merge-base", "--is-ancestor", "HEAD", `origin/${watch}`).then(() => true, () => false)
        if (branch === watch && !dirty && fastForward) {
          const subjects = (await git(p.abs, "log", "--format=%s", `HEAD..origin/${watch}`)).split("\n").filter(Boolean)
          await git(p.abs, "merge", "--ff-only", "--quiet", `origin/${watch}`)
          pulled = { from: local, to: remote, at: new Date().toISOString(), subjects }
          local = remote
        } else behind = fastForward
      }
      status[p.id] = { branch, watch, local, remote, dirty, behind, lastCheck: new Date().toISOString(), lastPull: pulled ?? status[p.id]?.lastPull, packages: packagesOfRepo(p) }
      if (pulled) live(server).ws.send({ type: "custom", event: "canvas:pulled", data: { project: p.id, ...pulled } })
      // Rescan whenever the checked-out code differs from the last scan (a pull here, or a pull by hand).
      const short = local.slice(0, 7)
      if (!scannedCommit(p.id).startsWith(short) && !scanning.has(p.id)) {
        scanning.add(p.id)
        live(server).ws.send({ type: "custom", event: "canvas:scanning", data: { project: p.id } })
        try {
          await scan(p.id)
        } finally {
          scanning.delete(p.id)
        }
      }
      // fixes main now has, and the canvas has rescanned: retire their drafts
      await appliedList(server, p)
    } catch (e) {
      status[p.id] = { ...(status[p.id] ?? { branch: "?", watch, local: "?", remote: null, dirty: false, behind: false }), lastCheck: new Date().toISOString(), error: String((e as Error).message ?? e), packages: packagesOfRepo(p) }
    }
    live(server).ws.send({ type: "custom", event: "canvas:status", data: status })
  }

  /* ── applying to the repo ── */

  const projectConfig = (p: LoadedProject) =>
    JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { library?: string[]; checks?: Array<{ name: string; run: string[]; cwd?: string }>; checkLinks?: string[] }

  /**
   * The repo's own checks on a branch, from config.checks (e.g. TypeScript, ESLint on the changed files).
   * The worktree borrows the clone's node_modules; without them the checks cannot run, and the record says so.
   */
  async function repoChecks(p: LoadedProject, worktree: string, files: string[]): Promise<RepoChecks> {
    const checks = projectConfig(p).checks ?? []
    if (!checks.length) return { ok: true, ran: [], output: "This project lists no checks in its config.json." }
    // what the checks run with, borrowed from the clone: its node_modules, or e.g. a Python .venv (config.checkLinks)
    const links = (projectConfig(p).checkLinks ?? ["node_modules"]).filter((dep) => fs.existsSync(path.join(p.abs, dep)))
    if (!links.length) return { ok: false, ran: [], output: `Cannot run the repo's checks: ${p.repo} has none of ${(projectConfig(p).checkLinks ?? ["node_modules"]).join(", ")}. Install its dependencies once.` }
    for (const dep of links) {
      const link = path.join(worktree, dep)
      if (!fs.existsSync(link)) fs.symlinkSync(path.join(p.abs, dep), link)
    }
    const code = files.filter((f) => /\.(tsx?|jsx?)$/.test(f) && fs.existsSync(path.join(worktree, f)))
    const ran: string[] = []
    const out: string[] = []
    let ok = true
    for (const c of checks) {
      // a monorepo app's checks run in its folder, on its files
      const mine = c.cwd ? code.filter((f) => f.startsWith(c.cwd + "/")).map((f) => path.relative(c.cwd!, f)) : code
      const args = c.run.flatMap((a) => (a === "{files}" ? mine : [a]))
      if (c.run.includes("{files}") && !mine.length) continue
      ran.push(c.name)
      try {
        await run(args[0], args.slice(1), { cwd: path.join(worktree, c.cwd ?? ""), timeout: 180_000, maxBuffer: 10 * 1024 * 1024 })
      } catch (e) {
        ok = false
        const err = e as { stdout?: string; stderr?: string; message: string }
        out.push(`${c.name} failed:\n${(err.stdout || err.stderr || err.message).trim().slice(0, 3000)}`)
      }
    }
    return { ok, ran, output: out.join("\n\n") || undefined }
  }

  /**
   * Did the branch get what was approved? Every class the approved component uses must be in the changed files.
   * TypeScript and lint cannot see a dropped or mistyped class ("h-11items-center"); this can.
   */
  function matchesDraft(draft: string, worktree: string, files: string[]): { ok: boolean; output?: string } {
    const source = fs.readFileSync(draft, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
    // only the components the fix replaces (its `parts`), not the demo the draft renders around them
    const names = (source.match(/export const parts\s*=\s*\{([^}]*)\}/)?.[1] ?? "").split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean)
    const blocks = names.map((n) => {
      const at = source.search(new RegExp(`^(?:export )?(?:function|const) ${n}\\b`, "m"))
      if (at < 0) return ""
      const rest = source.slice(at)
      const next = rest.slice(1).search(/^(?:export |function |const [A-Z]|type |interface )/m)
      return next < 0 ? rest : rest.slice(0, next + 1)
    })
    const code = blocks.join("\n") || source.split(/^export default function Draft/m)[0]
    const strings = [...code.matchAll(/className="([^"]+)"|["'`]([^"'`]*\b(?:bg|text|h|w|size|p[xy]?|m[xy]?|rounded|border|flex|grid|gap|items|justify)-[^"'`]*)["'`]/g)].map((m) => m[1] ?? m[2])
    const single = /^(flex|grid|block|inline|hidden|relative|absolute|fixed|sticky|uppercase|lowercase|truncate|underline|italic|border|rounded|shadow|transition|grow|shrink|contents|isolate|antialiased)$/
    const utility = (c: string) => /^[a-z!-][\w:/.\-[\]%#()!]*$/.test(c) && !c.includes("${") && (c.includes("-") || c.includes(":") || single.test(c))
    const wanted = [...new Set(strings.flatMap((x) => x.split(/\s+/)).filter(utility))]
    const text = files.filter((f) => fs.existsSync(path.join(worktree, f))).map((f) => fs.readFileSync(path.join(worktree, f), "utf8")).join("\n")
    const has = (c: string) => new RegExp(`(^|[\\s"'\`])${c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?=[\\s"'\`]|$)`, "m").test(text)
    const missing = wanted.filter((c) => !has(c))
    return missing.length
      ? { ok: false, output: `Matches the approved fix: failed. These classes are in the approved version but not in the branch (dropped, or mistyped): ${missing.slice(0, 30).join(" ")}` }
      : { ok: true }
  }

  function applyPrompt(p: LoadedProject, body: SendItem, branch: string, draft: string | null) {
    const library = projectConfig(p).library?.[0] ?? "the component library"
    const title = body.title ?? body.entry
    const lines = [`Apply an approved design change to this repository (a working copy on branch ${branch}).`]
    if (body.kind === "brief") lines.push(`The change for "${title}"${body.where ? ` (${body.where})` : ""}:`, body.brief ?? "")
    else {
      lines.push(`The approved version of "${title}" is in ${draft}. It was drafted in a separate canvas app: it imports this repo as "@repo/${p.id}/<path>", which here is just the repo path ("@/<path>" or a relative import).`)
      lines.push(
        body.kind === "fix" && body.where
          ? `The component lives at ${body.where.split(":")[0]} (line ${body.where.split(":")[1]}). Make it match the approved version exactly: every class, colour, size and behaviour in the draft is part of what was approved.`
          : `It is a new library component: add it to ${library}, exported under its name.`,
      )
      lines.push("Ignore the draft's default export and its `parts` export: they only exist for the canvas preview.")
    }
    lines.push(
      "Then update every place it is used so callers keep working with the new props and behaviour.",
      ...(body.note ? [`Note from the reviewer: ${body.note}`] : []),
      ...policyBrief(readPolicies(p.id)),
      "Change only what this requires. Follow the repo's code style. Do not add dependencies. Do not touch files unrelated to this change.",
      "To delete a file or folder, run `git rm -r <path>` (the only shell command available).",
      "Keep every existing export importable from where it is today: if a component moves (into the library, say), re-export it from its old file under the same name.",
      "When done, reply with one sentence listing what you changed.",
    )
    return lines.join("\n")
  }

  /**
   * The Edit tab's changes as an instruction: the element (its label and where it sits in the rendered component) and
   * what changed. They are CSS values and text measured on the canvas; turning them into the component's code takes
   * judgment (which class, which prop), so Claude writes them.
   */
  function editsPrompt(edits: ManualEdit[]) {
    return [
      "Visual changes the reviewer made on the canvas, element by element (the selector is the element's path in the rendered component, from its root; the values are CSS):",
      ...edits.map((e) => `${editLine(e)}  [${e.selector}]`),
      "Make the component's code produce exactly these values: use the repo's own classes and the theme's tokens where one has the value, and keep everything else as it is.",
    ].join("\n")
  }

  /**
   * Writes one change into a worktree, and says whether AI did it. What the canvas can write by itself is written in
   * as it is (changes it proved, a fix that only changes code its file already declares, a page's own files); the rest
   * (instructions, visual edits, a fix that adds an import) is Claude's, and needs the Claude Code CLI.
   */
  async function writeChange(p: LoadedProject, body: SendItem, bin: string | null, worktree: string, branch: string): Promise<{ summary: string; ai: boolean }> {
    const draft = body.kind === "fix" || body.kind === "new" ? (fs.existsSync(draftPath(p.id, body.entry)) ? draftPath(p.id, body.entry) : null) : null
    const edits = body.edits ? readManual(p.id, body.entry) : []
    const claude = async (prompt: string) => {
      if (!bin) throw new Error("needs AI, and the Claude Code CLI is not installed")
      const { stdout } = await loggedAi(p.id, "apply", `Write the change into the code: ${body.title ?? body.entry}`, () =>
        run(bin, ["-p", prompt, ...(draft ? ["--add-dir", path.dirname(draft)] : []), "--allowedTools", "Read", "Glob", "Grep", "Edit(**)", "Write(**)", "Bash(git rm:*)"], { cwd: worktree, timeout: 900_000, maxBuffer: 10 * 1024 * 1024 }),
      )
      return { summary: stdout.trim().split("\n").pop() ?? "", ai: true }
    }
    // two values of a prop become one: written in by the canvas; what it cannot read from the code goes to Claude
    const merge = body.ops?.find((o): o is MergeVariantOp => o.op === "merge-variant")
    if (merge) {
      let done: { summary: string; left: string[] }
      try {
        done = applyMergeVariant(merge, worktree, p.aliasRoot)
      } catch (e) {
        // not written the plain way (cva, a map of classes): Claude makes the same merge
        return claude(`Apply an approved design change to this repository (a working copy on branch ${branch}).\n${body.brief ?? ""}\n${(e as Error).message}. Make the merge by hand: remove the value "${merge.from}" of ${merge.component}'s ${merge.prop} prop from its definition and type${merge.classes !== undefined ? `, give "${merge.into}" exactly these classes: ${merge.classes}` : ""}, and change every use of "${merge.from}" to "${merge.into}". Change nothing else. When done, reply with one sentence listing what you changed.`)
      }
      if (!done.left.length) return { summary: `${done.summary} No AI was used.`, ai: false }
      if (!bin) return { summary: `${done.summary} ${done.left.length} use${done.left.length === 1 ? "" : "s"} with a computed value ${done.left.length === 1 ? "was" : "were"} left as ${done.left.length === 1 ? "it is" : "they are"} (the code does not say which value): ${done.left.join(", ")}. Check ${done.left.length === 1 ? "it" : "them"}. No AI was used.`, ai: false }
      const more = await claude(`${merge.component}'s ${merge.prop} value "${merge.from}" was merged into "${merge.into}" on this branch, and "${merge.from}" no longer exists. These uses compute the ${merge.prop} instead of naming it, so they could not be changed by rule: ${done.left.join(", ")}. Make each of them never produce "${merge.from}" (use "${merge.into}" where it did), and change nothing else. When done, reply with one sentence listing what you changed.`)
      return { summary: `${done.summary} ${more.summary}`, ai: true }
    }
    if (Array.isArray(body.ops) && body.ops.length) return { summary: applyRepoOps(body.ops, worktree, p.aliasRoot), ai: false }
    // only the Edit tab's changes: Claude makes the component's code match them
    if (body.kind === "edits") {
      if (!edits.length) throw new Error("its visual edits were discarded")
      return claude([`Apply an approved design change to this repository (a working copy on branch ${branch}).`, `The component "${body.title ?? body.entry}"${body.where ? ` lives at ${body.where.split(":")[0]} (line ${body.where.split(":")[1]})` : ""}.`, editsPrompt(edits), ...policyBrief(readPolicies(p.id)), "Change only what this requires. Follow the repo's code style. Do not add dependencies.", "When done, reply with one sentence listing what you changed."].join("\n"))
    }
    if (body.kind === "fix" && !draft) throw new Error("its drafted fix is gone")
    // a fix and visual edits on top: Claude writes both, so the edits are not lost
    if (edits.length) return claude(`${applyPrompt(p, body, branch, draft)}\n\nOn top of the approved version:\n${editsPrompt(edits)}`)
    if (isPage(p) && body.kind === "fix" && draft) {
      const merged = await applyPageDraft(p, body.entry, worktree)
      if (merged.conflicts.length) throw new Error(`it no longer merges cleanly into ${merged.conflicts.join(", ")}: main changed the same lines since it was drafted`)
      return { summary: `Merged the approved fix into ${merged.files.join(", ")}.`, ai: false }
    }
    const plan = body.kind === "fix" && draft ? directPlan(p, draft, worktree) : null
    if (plan && "edits" in plan) {
      applyDirect(plan, worktree)
      return { summary: `Wrote the approved fix into ${plan.file} as it is (${plan.names.join(", ")}).`, ai: false }
    }
    return claude(applyPrompt(p, body, branch, draft))
  }

  const sentFile = (id: string) => path.join(stateDir, "sent", `${id}.json`)
  function readSent(id: string): SendRecord[] {
    try {
      return JSON.parse(fs.readFileSync(sentFile(id), "utf8"))
    } catch {
      return []
    }
  }
  function saveSend(server: ViteDevServer, p: LoadedProject, rec: SendRecord) {
    const all = readSent(p.id).filter((r) => r.id !== rec.id)
    fs.mkdirSync(path.dirname(sentFile(p.id)), { recursive: true })
    fs.writeFileSync(sentFile(p.id), JSON.stringify([rec, ...all].slice(0, 30), null, 2))
    live(server).ws.send({ type: "custom", event: "canvas:send", data: { project: p.id } })
  }

  /**
   * Send to repo: the one place the canvas writes to the repo. Every change the reviewer ticked goes onto one new
   * branch (named by them) from the watched branch, one commit each, in a worktree of its own; the repo's checks run
   * once on the result; then the branch is pushed and its pull request opened, with an overview of what it carries.
   * A change that cannot be written is left out and said so; the others still go.
   */
  async function sendToRepo(server: ViteDevServer, p: LoadedProject, rec: SendRecord, items: SendItem[]) {
    const bin = findClaude()
    const watch = p.watch?.branch ?? "main"
    const notify = (patch: Partial<SendRecord> = {}) => (Object.assign(rec, patch), saveSend(server, p, rec))
    const mark = (entry: string, patch: Partial<AppliedRecord> | null) => {
      const recs = readApplied(p.id)
      if (patch) recs[entry] = { ...recs[entry], ...patch } as AppliedRecord
      else delete recs[entry]
      writeApplied(p.id, recs)
      live(server).ws.send({ type: "custom", event: "canvas:applied", data: { project: p.id, entry } })
    }
    const before = readApplied(p.id)
    for (const it of items) mark(it.entry, { entry: it.entry, id: it.id, title: it.title, kind: it.kind === "edits" ? "fix" : it.kind, removes: it.removes, request: it, branch: rec.branch, sha: "", worktree: rec.worktree, at: rec.at, files: [], state: "running", retired: undefined, error: undefined, pushed: undefined })
    try {
      notify({ step: `Making ${rec.branch} from ${watch}` })
      await git(p.abs, "fetch", "--quiet", "origin", watch)
      await repoLock(p.abs, async () => {
        fs.mkdirSync(path.dirname(rec.worktree), { recursive: true })
        await git(p.abs, "worktree", "add", "--quiet", "--no-track", "-b", rec.branch, rec.worktree, `origin/${watch}`)
      })
      const base = await git(rec.worktree, "rev-parse", "HEAD")
      for (const it of items) {
        const row = rec.items.find((r) => r.entry === it.entry)!
        notify({ step: `Writing ${it.title ?? it.entry}` })
        row.state = "writing"
        try {
          const done = await writeChange(p, it, bin, rec.worktree, rec.branch)
          await git(rec.worktree, "add", "-A")
          const files = (await git(rec.worktree, "diff", "--cached", "--name-only")).split("\n").filter(Boolean)
          if (!files.length) throw new Error(done.ai ? `Claude changed nothing. ${done.summary.slice(0, 200)}` : "it changed nothing: main already has it")
          const draft = it.kind === "fix" && !it.edits && fs.existsSync(draftPath(p.id, it.entry)) ? draftPath(p.id, it.entry) : null
          const fidelity = draft ? (isPage(p) ? await pageMatchesDraft(p, it.entry, rec.worktree) : matchesDraft(draft, rec.worktree, files)) : null
          await git(rec.worktree, "commit", "--quiet", "-m", `${it.title ?? it.entry}`, "-m", `Approved on the Fettle UI canvas.${it.note ? `\n\n${it.note}` : ""}`)
          const sha = await git(rec.worktree, "rev-parse", "--short", "HEAD")
          Object.assign(row, { state: "done", ai: done.ai, files, sha, summary: done.summary, error: fidelity && !fidelity.ok ? fidelity.output : undefined })
          mark(it.entry, { sha, files, state: "done", summary: done.summary, ai: done.ai })
        } catch (e) {
          // left out: the branch goes back to where it was before this change, and the next one is written
          await git(rec.worktree, "reset", "--quiet", "--hard", "HEAD").catch(() => {})
          await git(rec.worktree, "clean", "-fdq", "-e", "node_modules").catch(() => {})
          const err = e as { stderr?: string; message: string }
          Object.assign(row, { state: "skipped", error: String(err.stderr || err.message).trim().slice(0, 400) })
          // it never reached a branch: the component is as it was before this send
          mark(it.entry, before[it.entry] ?? null)
        }
        notify()
      }
      const files = (await git(rec.worktree, "diff", "--name-only", base, "HEAD")).split("\n").filter(Boolean)
      if (!files.length) {
        await repoLock(p.abs, async () => {
          await git(p.abs, "worktree", "remove", "--force", rec.worktree).catch(() => {})
          await git(p.abs, "branch", "-D", rec.branch).catch(() => {})
        })
        return notify({ state: "error", step: undefined, error: "None of the changes could be written, so no branch was made." })
      }
      notify({ step: "Running the repo's checks" })
      let checks = await repoChecks(p, rec.worktree, files)
      // what failed the fidelity check counts as a failing check too
      const off = rec.items.filter((r) => r.state === "done" && r.error)
      if (off.length) checks = { ok: false, ran: [...checks.ran, "Matches the approved fix"], output: [checks.output, ...off.map((r) => `${r.title}: ${r.error}`)].filter(Boolean).join("\n\n") }
      // Claude gets one go at what the checks report, but only on a branch it already wrote part of
      if (!checks.ok && checks.ran.length && bin && rec.items.some((r) => r.state === "done" && r.ai)) {
        notify({ step: "The checks fail: Claude is fixing what they report" })
        await loggedAi(p.id, "repair", `Fix the repo's checks on ${rec.branch}`, () =>
          run(bin, ["-p", `Changes were applied on this branch, and the repo's checks now fail. Fix the errors without undoing the changes, and change nothing else.\n\n${checks.output}`, "--allowedTools", "Read", "Glob", "Grep", "Edit(**)", "Write(**)"], { cwd: rec.worktree, timeout: 900_000, maxBuffer: 10 * 1024 * 1024 }),
        ).catch(() => null)
        await git(rec.worktree, "add", "-A")
        if ((await git(rec.worktree, "diff", "--cached", "--name-only")).trim()) {
          await git(rec.worktree, "commit", "--quiet", "-m", "Fix what the repo's checks reported", "-m", "Written by Claude Code from the checks' output.")
          rec.repaired = true
        }
        checks = await repoChecks(p, rec.worktree, (await git(rec.worktree, "diff", "--name-only", base, "HEAD")).split("\n").filter(Boolean))
      }
      const sha = await git(rec.worktree, "rev-parse", "--short", "HEAD")
      notify({ sha, files: (await git(rec.worktree, "diff", "--name-only", base, "HEAD")).split("\n").filter(Boolean), checks })
      for (const r of rec.items) if (r.state === "done") mark(r.entry, { checks })
      // the push and the pull request
      const remote = await git(p.abs, "remote", "get-url", "origin").catch(() => "")
      if (!remote) return notify({ state: "done", step: undefined, note: "The repo has no remote called origin: the branch is local only." })
      notify({ step: `Pushing to ${remote}` })
      await run("git", ["push", "-u", "origin", rec.branch], { cwd: rec.worktree, timeout: 120_000 })
      const pushed: Pushed = { at: new Date().toISOString(), remote, sha }
      const github = /github\.com[:/]/.test(remote)
      const gh = github && (await run("gh", ["--version"], { timeout: 10_000 }).then(() => true, () => false))
      if (gh) {
        notify({ step: "Opening the pull request" })
        const made = await run("gh", ["pr", "create", "--head", rec.branch, "--base", watch, "--title", rec.title, "--body", prBody(rec)], { cwd: rec.worktree, timeout: 60_000 }).then(
          (o) => o.stdout,
          (e: { stderr?: string; message: string }) => String(e.stderr || e.message),
        )
        const link = /https:\/\/github\.com\/\S+\/pull\/\d+/.exec(made)?.[0]
        if (link) pushed.pr = link
        else pushed.note = `Pushed, but no pull request was opened: ${made.trim().split("\n").pop()?.slice(0, 200)}`
      } else pushed.note = github ? "Pushed. The GitHub CLI (gh) is not installed, so open the pull request on GitHub." : "Pushed. Open the pull request where the repo is hosted."
      for (const r of rec.items) if (r.state === "done") mark(r.entry, { pushed })
      notify({ state: "done", step: undefined, pushed })
    } catch (e) {
      const err = e as { stderr?: string; message: string }
      for (const r of rec.items) if (r.state === "waiting" || r.state === "writing") (r.state = "skipped"), mark(r.entry, before[r.entry] ?? null)
      notify({ state: "error", step: undefined, error: String(err.stderr || err.message).trim().split("\n").slice(-3).join(" ").slice(0, 500) })
    }
  }

  /** The pull request's description: what it carries, in a line each, and what the checks said. */
  function prBody(rec: SendRecord) {
    const done = rec.items.filter((r) => r.state === "done")
    const left = rec.items.filter((r) => r.state !== "done")
    return [
      `Sent from the Fettle UI canvas: ${done.length} change${done.length === 1 ? "" : "s"}, each approved there and in its own commit.`,
      "",
      ...done.map((r) => `- **${r.title}**: ${r.what}${r.ai ? " _(written by Claude Code)_" : ""}`),
      ...(left.length ? ["", "Not included (could not be written):", ...left.map((r) => `- ${r.title}: ${r.error ?? "skipped"}`)] : []),
      "",
      rec.checks ? (rec.checks.ok ? `Repo checks pass${rec.checks.ran.length ? `: ${rec.checks.ran.join(", ")}` : ""}.` : `Repo checks fail on this branch:\n\n\`\`\`\n${(rec.checks.output ?? "").slice(0, 3000)}\n\`\`\``) : "",
      ...(rec.repaired ? ["", "The last commit was written by Claude Code to fix what the checks reported."] : []),
    ].join("\n")
  }

  /** Each branch with whether main has it (merged) and whether the canvas has rescanned since (scanned). */
  /** "Is commit a in commit b?" never changes for the same two commits: asked of git once, then remembered. */
  const ancestry = new Map<string, Promise<boolean>>()
  async function appliedList(server: ViteDevServer, p: LoadedProject) {
    // the watched branch as a commit, so the answers can be remembered (one git call per list, not two per branch)
    const watchRef = (await git(p.abs, "rev-parse", "--verify", "--quiet", `origin/${p.watch?.branch ?? "main"}`).then((o) => String(o).trim(), () => "")) || `origin/${p.watch?.branch ?? "main"}`
    const scanned = scannedCommit(p.id)
    const ancestor = (sha: string, of: string) => {
      const k = `${p.abs}|${sha}|${of}`
      if (!/^[0-9a-f]{7,40}$/.test(of)) return git(p.abs, "merge-base", "--is-ancestor", sha, of).then(() => true, () => false)
      if (!ancestry.has(k)) ancestry.set(k, git(p.abs, "merge-base", "--is-ancestor", sha, of).then(() => true, () => false))
      return ancestry.get(k)!
    }
    const list = await Promise.all(
      Object.values(readApplied(p.id)).map(async (r) => {
        const merged = r.state === "done" && !!r.sha && (await ancestor(r.sha, watchRef))
        return { ...r, merged, scanned: merged && !!scanned && (await ancestor(r.sha, scanned)) }
      }),
    )
    for (const r of list) if (r.merged && r.scanned && !r.retired) retire(server, p, r)
    return list
  }

  /**
   * A fix that main now has is done: its draft and manual edits leave the canvas (kept in the state folder), so the
   * component shows main's code again, and its approval is cleared so a later fix starts a new round.
   */
  function retire(server: ViteDevServer, p: LoadedProject, r: AppliedRecord) {
    const dir = path.join(stateDir, "retired", p.id)
    fs.mkdirSync(dir, { recursive: true })
    for (const f of [draftPath(p.id, r.entry), manualPath(p.id, r.entry)])
      if (fs.existsSync(f)) {
        const ext = path.basename(f).match(/(\.manual)?\.(tsx|json)$/)?.[0] ?? ""
        const to = path.join(dir, `${path.basename(f).slice(0, path.basename(f).length - ext.length)}-${r.sha}${ext}`)
        fs.rmSync(to, { recursive: true, force: true })
        fs.renameSync(f, to)
      }
    fs.rmSync(historyFile(p.id, r.entry), { force: true })
    const decisions = path.join(root, "src/projects", p.id, "review", "decisions.json")
    if (r.id && fs.existsSync(decisions)) {
      const map = JSON.parse(fs.readFileSync(decisions, "utf8"))
      if (map[r.id]) {
        delete map[r.id]
        fs.writeFileSync(decisions, JSON.stringify(map, null, 2) + "\n")
        live(server).ws.send({ type: "custom", event: "canvas:store", data: { project: p.id, key: "decisions" } })
      }
    }
    const recs = readApplied(p.id)
    if (recs[r.entry]) recs[r.entry].retired = new Date().toISOString()
    writeApplied(p.id, recs)
    live(server).ws.send({ type: "custom", event: "canvas:retired", data: { project: p.id, entry: r.entry } })
  }

  return {
    name: "canvas-api",
    apply: "serve",
    configureServer(server) {
      ;(globalThis as { __canvasServer?: ViteDevServer }).__canvasServer = server
      // Tailwind only generates classes it has seen. When a draft appears or changes (autofix, AI fix,
      // you in an editor), reload the project's preview CSS so its new classes exist in the frames.
      server.watcher.on("all", (_event, file) => {
        // a page project's draft is files, not a module: tell the frames that show it to reload
        const pg = file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]drafts[\\/]([\w-]+)[\\/]/)
        if (pg && pageProjects.has(pg[1])) {
          clearTimeout(pageReload.get(pg[2]))
          pageReload.set(pg[2], setTimeout(() => live(server).ws.send({ type: "custom", event: "canvas:page-draft", data: { project: pg[1], entry: pg[2] } }), 250))
        }
      })
      const pageReload = new Map<string, ReturnType<typeof setTimeout>>()
      server.watcher.on("all", (event, file) => {
        const m = file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]drafts[\\/][^\\/]+\.tsx$/)
        if (!m || event === "unlinkDir" || event === "addDir") return
        const css = path.join(root, "src/projects", m[1], "preview.css")
        for (const mod of server.moduleGraph.getModulesByFile(css) ?? []) server.reloadModule(mod)
      })
      const checkAll = () => Promise.all(projects.map((p) => check(server, p)))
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
          if (url.pathname === "/status") return send(200, status)
          if (url.pathname === "/ai") {
            // whether AI is available here, and what it did for a project (newest first)
            const id = url.searchParams.get("project") ?? ""
            const file = /^[\w-]+$/.test(id) ? path.join(stateDir, "ai-log", `${id}.jsonl`) : ""
            const calls = file && fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as AiCall).reverse().slice(0, 200) : []
            return send(200, { available: !!findClaude(), calls })
          }
          if (url.pathname === "/reload" && req.method === "POST") {
            // a project was added (onboarding): restart so the dev server loads its repo
            send(202, { ok: true })
            setTimeout(() => void live(server).restart(), 100)
            return
          }
          if (url.pathname === "/onboard") {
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
          }
          if (url.pathname === "/autofix") {
            if (req.method === "GET") {
              const job = jobs[`${url.searchParams.get("project")}/${url.searchParams.get("entry")}`]
              return send(200, { cli: !!findClaude(), job: job ?? null })
            }
            const body = (await readBody(req)) as unknown as { project: string; entry: string; title?: string; where?: string; findings?: string[]; instruction?: string; options?: boolean; attempt?: number; proposal?: string }
            const p = projects.find((x) => x.id === body.project)
            if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
            const bin = findClaude()
            if (!bin) return send(501, { error: "claude-cli-missing" })
            const jobKey = `${p.id}/${body.entry}`
            if (jobs[jobKey]?.state === "running") return send(409, { error: "already running" })
            const draft = draftPath(p.id, body.entry)
            // the Edit tab's changes are visual: an AI fix neither takes them into the code nor removes them
            const manual: ManualEdit[] = []
            const o = { entry: body.entry, title: body.title ?? body.entry, where: body.where, findings: body.findings ?? [], draft, hasDraft: fs.existsSync(draft), instruction: body.instruction, options: !!body.options, manual, attempt: body.attempt ?? 1, proposal: body.proposal }
            const prompt = isPage(p) ? pagePrompt(p, o) : autofixPrompt(p, o)
            fs.mkdirSync(path.dirname(draft), { recursive: true })
            beforeFix(p.id, body.entry)
            const existed = fs.existsSync(draft)
            const before = existed ? fs.statSync(draft).mtimeMs : 0
            // a page project's draft is a folder of the app's files: Claude edits the copies
            const page = isPage(p)
            const hashBefore = page && existed ? await pageDraftHash(p, body.entry) : ""
            if (page && !existed) await createPageDraft(p, body.entry)
            jobs[jobKey] = { state: "running", startedAt: new Date().toISOString() }
            const notify = () => (saveJobs(), live(server).ws.send({ type: "custom", event: "canvas:autofix", data: { project: p.id, entry: body.entry, job: jobs[jobKey] } }))
            notify()
            // Headless Claude Code: may read anything, may only edit this project's drafts, never runs commands.
            loggedAi(p.id, "fix", `AI fix: ${body.title ?? body.entry}`, () => run(bin, ["-p", prompt, "--add-dir", p.abs, "--allowedTools", "Read", "Glob", "Grep", `Edit(src/projects/${p.id}/drafts/**)`, "--disallowedTools", "Bash"], { cwd: root, timeout: 600_000, maxBuffer: 10 * 1024 * 1024 }))
              .then(async ({ stdout }) => {
                let wrote = page ? (await pageDraftHash(p, body.entry)) !== hashBefore && (await pageDraftHash(p, body.entry)) !== "" : fs.existsSync(draft) && fs.statSync(draft).mtimeMs > before
                // a page draft that changes nothing is no draft (the copies were only made for Claude to edit)
                if (page && !existed && !wrote) fs.rmSync(draft, { recursive: true, force: true })
                const broken = wrote ? (page ? await pageParseError(p, body.entry) : await parseError(fs.readFileSync(draft, "utf8"), draft)) : null
                if (broken) {
                  // never keep a draft that cannot run: back to the version before this fix
                  const h = historyOf(p.id, body.entry)
                  if (h) moveHistory(p.id, body.entry, h.index)
                  else fs.rmSync(draft, { recursive: true, force: true })
                  wrote = false
                  jobs[jobKey] = { ...jobs[jobKey], state: "error", endedAt: new Date().toISOString(), error: `Claude's draft does not parse, so it was not kept:\n${broken}` }
                  return
                }
                const reply = stdout.trim()
                const endedAt = new Date().toISOString()
                // Improving an existing draft can rightly end with "nothing to change"; only a missing draft is a failure.
                // Claude wrote the manual edits into the code, so the canvas overlay is no longer needed.
                if (wrote && manual.length) fs.rmSync(manualPath(p.id, body.entry), { force: true })
                if (wrote) {
                  afterFix(p.id, body.entry, body.attempt && body.attempt > 1 ? `AI fix (attempt ${body.attempt})` : "AI fix")
                  live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
                }
                const baked = manual.length ? ` (Your ${manual.length} manual edit${manual.length > 1 ? "s are" : " is"} now in the code.)` : ""
                jobs[jobKey] = wrote
                  ? { ...jobs[jobKey], state: "done", endedAt, summary: reply + baked }
                  : existed
                    ? { ...jobs[jobKey], state: "done", endedAt, summary: `No changes made. ${reply}` }
                    : { ...jobs[jobKey], state: "error", endedAt, error: reply.slice(0, 600) || "Claude finished without writing the draft." }
              })
              .catch((e) => (jobs[jobKey] = { ...jobs[jobKey], state: "error", endedAt: new Date().toISOString(), error: String(e.stderr || e.message).slice(-400) }))
              .finally(notify)
            return send(202, jobs[jobKey])
          }
          if (url.pathname === "/flow-review") {
            // AI review of the flows' logic (Map and User flows): suggestions only, labelled as AI, saved per project
            const id = url.searchParams.get("project") ?? ""
            const file = (pid: string) => path.join(stateDir, "flow-review", `${pid}.json`)
            if (req.method === "GET") {
              if (!/^[\w-]+$/.test(id)) return send(400, { error: "unknown project" })
              return send(200, { available: !!findClaude(), review: fs.existsSync(file(id)) ? JSON.parse(fs.readFileSync(file(id), "utf8")) : null })
            }
            const body = (await readBody(req)) as unknown as { project: string; context: string }
            const p = projects.find((x) => x.id === body.project)
            if (!p || typeof body.context !== "string") return send(400, { error: "unknown project" })
            const bin = findClaude()
            if (!bin) return send(501, { error: "claude-cli-missing" })
            const prompt = flowReviewPrompt(body.context.slice(0, 60_000))
            try {
              // reads the repo to check its guesses, never edits or runs anything
              const { stdout } = await loggedAi(p.id, "review", "AI review of the flows' logic", () => run(bin, ["-p", prompt, "--add-dir", p.abs, "--allowedTools", "Read", "Glob", "Grep", "--disallowedTools", "Bash", "Edit", "Write"], { cwd: p.abs, timeout: 300_000, maxBuffer: 10 * 1024 * 1024 }))
              const json = stdout.slice(stdout.indexOf("["), stdout.lastIndexOf("]") + 1)
              const raw = JSON.parse(json || "[]") as Array<Record<string, unknown>>
              const findings = raw
                .filter((f) => typeof f.title === "string")
                .slice(0, 20)
                .map((f) => ({ screen: String(f.screen ?? ""), level: f.level === "warn" ? "warn" : "info", title: String(f.title).slice(0, 160), detail: String(f.detail ?? "").slice(0, 800) }))
              const review = { at: new Date().toISOString(), findings }
              fs.mkdirSync(path.dirname(file(p.id)), { recursive: true })
              fs.writeFileSync(file(p.id), JSON.stringify(review, null, 2))
              return send(200, { review })
            } catch (e) {
              return send(500, { error: String((e as { stderr?: string }).stderr || (e as Error).message).slice(-400) })
            }
          }
          if (url.pathname === "/placements") {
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
          }
          if (url.pathname === "/store") {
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
          }
          if (url.pathname === "/export") {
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
          }
          if (url.pathname === "/results") {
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
          }
          if (url.pathname === "/history") {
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
          }
          if (url.pathname === "/draft-findings") {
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
            const { stdout } = await run(process.execPath, [path.join(root, "scripts/scan-project.mjs"), p.id, "--check", file, ...(source ? ["--source", source] : [])], { cwd: root, timeout: 30_000 })
            return send(200, JSON.parse(stdout.trim().split("\n").pop() ?? "[]"))
          }
          if (url.pathname === "/manuals") {
            const dir = path.join(root, "src/projects", url.searchParams.get("project") ?? "", "drafts")
            return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".manual.json")).map((f) => f.slice(0, -".manual.json".length)) : [])
          }
          if (url.pathname === "/manual") {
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
          }
          if (url.pathname === "/autofix-code" && req.method === "POST") {
            // Rule-based fixes on the draft (made from the source first if there is none). No AI.
            const body = await readBody(req)
            const p = projects.find((x) => x.id === body.project)
            if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
            const cfgFile = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { autofix?: AutofixConfig }
            if (!cfgFile.autofix) return send(400, { error: "This project has no autofix settings in its config.json." })
            const file = draftPath(p.id, body.entry)
            const created = !fs.existsSync(file)
            if (isPage(p)) {
              // plain CSS: the component's own rules, within its theme (server/autofix.ts autofixCss)
              const c = pageComponent(p.id, body.where, body.title)
              if (!c) return send(400, { error: "Autofix needs the component's selector (it is not in the scan)." })
              const scanned = readScan(p.id)
              const theme = scanned.themes?.find((t) => t.id === c.theme) ?? scanned.themes?.[0]
              const policies = readPolicies(p.id, theme?.id)
              const read = (f: string) => (fs.existsSync(path.join(file, f)) ? fs.readFileSync(path.join(file, f), "utf8") : fs.readFileSync(path.join(p.abs, f), "utf8"))
              const files = [...new Set((c.rules ?? []).map((r) => r.file))]
              const results = files.map((f) => ({ f, before: read(f), ...autofixCss(read(f), { selector: c.selector, rules: (c.rules ?? []).filter((r) => r.file === f).map((r) => r.selector), theme, themes: scanned.themes ?? [], policies }) }))
              // and the markup (the page, the scripts' templates): what the component's own rules make scroll
              const own = new Set((c.rules ?? []).map((r) => `${r.file}\0${r.selector}`))
              const ruleBodies = files.flatMap((f) => cssRules(read(f)).filter((r) => own.has(`${f}\0${r.selector.replace(/\s+/g, " ").trim()}`)).map((r) => ({ selector: r.selector, body: r.body })))
              for (const f of (p.page?.files ?? []).filter((x) => /\.(html|js)$/.test(x))) {
                const m = autofixMarkup(read(f), { rules: ruleBodies, policies })
                if (m.changes.length) results.push({ f, before: read(f), code: m.code, changes: m.changes, notes: [] })
              }
              const changes = results.flatMap((r) => r.changes)
              if (body.dry) return send(200, { created: false, dry: true, changes })
              if (!results.some((r) => r.code !== r.before)) return send(200, { created: false, changes })
              beforeFix(p.id, body.entry)
              if (created) await createPageDraft(p, body.entry)
              for (const r of results) if (r.code !== r.before) fs.writeFileSync(path.join(file, r.f), r.code)
              afterFix(p.id, body.entry, "Autofix")
              live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
              return send(200, { created, changes })
            }
            // copy the source first: if it cannot be read, fail before recording anything in the history
            // a screen that is one of the app's own pages: its page component, found from setup.json
            let where: string | undefined
            try {
              where = body.where && /:\d+$/.test(body.where) ? body.where : (screenWhere(p, body.entry) ?? undefined)
            } catch (e) {
              return send(body.dry ? 200 : 400, body.dry ? { created: false, dry: true, changes: [], blocked: String((e as Error).message) } : { error: String((e as Error).message) })
            }
            const copied = created ? (where ? draftFromSource(p, where, body.title ?? body.entry) : null) : null
            if (created && !copied) return send(400, { error: "The rules cannot reach this one: it is not a component or a page with its own file (a server-rendered page, or the whole app)." })
            // Dry run: what the rules would change on the version shown (the draft, or the source), writing nothing.
            if (body.dry) {
              const code = created ? copied! : fs.readFileSync(file, "utf8")
              const tokens = (JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "scan.json"), "utf8")) as { tokens: Array<{ name: string; value: string }> }).tokens
              const policies = readPolicies(p.id)
              if (cfgFile.autofix.styling === "css-in-js") return send(200, { created: false, dry: true, changes: autofixCssInJs(code, tokens, p.id).changes })
              const one = autofixCode(code, tokens, cfgFile.autofix, policies)
              const two = cfgFile.autofix.recipes && chosen(policies, "theme-alignment") === "inline-only" ? restyleByRole(one.code, cfgFile.autofix.recipes, p.id) : { code: one.code, changes: [] }
              const three = alignToFamilies(two.code, deviationsToAlign(p.id, policies))
              const four = lintSwaps(three.code, lintFor(p.id, where), policies, tokens.map((t) => t.name), Object.fromEntries(tokens.map((t) => [t.name, t.value])))
              const five = growTargets(four.code, smallTargets(p.id, [body.entry, body.id], four.code), policies)
              return send(200, { created: false, dry: true, changes: [...one.changes, ...two.changes, ...three.changes, ...four.changes, ...five.changes], left: four.left })
            }
            beforeFix(p.id, body.entry)
            if (created && copied) {
              fs.mkdirSync(path.dirname(file), { recursive: true })
              fs.writeFileSync(file, copied)
            }
            const scanJson = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "scan.json"), "utf8")) as { tokens: Array<{ name: string; value: string }> }
            const before = fs.readFileSync(file, "utf8")
            const policies = readPolicies(p.id)
            const cssInJs = cfgFile.autofix.styling === "css-in-js"
            const first = cssInJs ? autofixCssInJs(before, scanJson.tokens, p.id) : autofixCode(before, scanJson.tokens, cfgFile.autofix, policies)
            // then, if the theme-alignment policy says so, give inline-styled elements the app's styling for their role
            const second = !cssInJs && cfgFile.autofix.recipes && chosen(policies, "theme-alignment") === "inline-only" ? restyleByRole(first.code, cfgFile.autofix.recipes, p.id) : { code: first.code, changes: [] }
            // then the consistency policy: class lists that differ from their family, aligned with the majority
            const third = !cssInJs ? alignToFamilies(second.code, deviationsToAlign(p.id, policies)) : { code: second.code, changes: [] }
            // then the design-system linter's own replacements (same value always; nearest step under a "snap" policy)
            const fourth = !cssInJs ? lintSwaps(third.code, lintFor(p.id, where), policies, scanJson.tokens.map((t) => t.name), Object.fromEntries(scanJson.tokens.map((t) => [t.name, t.value]))) : { code: third.code, changes: [], left: [] as string[] }
            // then the controls the live check measured as too small to tap
            const fifth = !cssInJs ? growTargets(fourth.code, smallTargets(p.id, [body.entry, body.id], fourth.code), policies) : { code: fourth.code, changes: [] }
            const result = { code: fifth.code, changes: [...first.changes, ...second.changes, ...third.changes, ...fourth.changes, ...fifth.changes] }
            const broken = result.code !== before ? await parseError(result.code, file) : null
            if (broken) {
              if (created) fs.rmSync(file)
              return send(422, { error: `Autofix stopped: its rules produced code that does not parse, so nothing was changed. Use AI fix for this one.\n${broken}` })
            }
            if (result.code !== before) fs.writeFileSync(file, result.code)
            // nothing to fix by rule: do not leave a copy behind that would mark the component as fixed
            else if (created) fs.rmSync(file)
            afterFix(p.id, body.entry, "Autofix")
            live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
            return send(200, { created: created && result.code !== before, changes: result.changes, left: fourth.left })
          }
          if (url.pathname === "/applied") {
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            if (!p) return send(400, { error: "unknown project" })
            return send(200, await appliedList(server, p))
          }
          if (url.pathname === "/variant-uses") {
            // how many uses each value of a component's prop has in the repo (merges show what moves)
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            const component = url.searchParams.get("component") ?? ""
            const prop = url.searchParams.get("prop") ?? ""
            const lib = p && ((readScan(p.id) as { libraryButtons?: Array<{ name: string; file: string }> }).libraryButtons ?? []).find((b) => b.name === component)
            if (!p || !lib || !/^\w+$/.test(prop)) return send(400, { error: "unknown project, component or prop" })
            const c = countUses(p.abs, lib.file, component, prop, p.aliasRoot)
            return send(200, { ...c, unknown: c.unknown.map((u) => ({ file: u.file, line: u.line, expr: u.expr })) })
          }
          if (url.pathname === "/outbox") {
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
          }
          if (url.pathname === "/send") {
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
          }
          if (url.pathname === "/apply-plan") {
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            const entry = url.searchParams.get("entry") ?? ""
            if (!p || !/^[\w-]+$/.test(entry)) return send(400, { error: "unknown project or entry" })
            const draft = draftPath(p.id, entry)
            const plan = !isPage(p) && fs.existsSync(draft) ? directPlan(p, draft, p.abs) : null
            return send(200, { direct: isPage(p) || (!!plan && "edits" in plan), reason: plan && "reason" in plan ? plan.reason : undefined, names: plan && "edits" in plan ? plan.names : undefined, file: plan && "edits" in plan ? plan.file : undefined, claude: !!findClaude() })
          }
          if (url.pathname === "/draft-versions") {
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
          }
          if (url.pathname === "/drafts") {
            const dir = path.join(root, "src/projects", url.searchParams.get("project") ?? "", "drafts")
            if (pageProjects.has(url.searchParams.get("project") ?? "")) return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => isPageDraft(path.join(dir, f))) : [])
            return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => f.slice(0, -4)) : [])
          }
          if (url.pathname === "/check" && req.method === "POST") {
            await checkAll()
            return send(200, status)
          }
          if (url.pathname === "/draft") {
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
          }
          send(404, { error: "not found" })
        } catch (e) {
          send(500, { error: String((e as Error).message ?? e) })
        }
      })
    },
  }
}
