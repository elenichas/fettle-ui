/** Send to repo: every change onto one branch in its own worktree, the repo's checks, the push and the pull request. */
import fs from "node:fs"
import path from "node:path"
import type { ViteDevServer } from "vite"
import { findClaude, loggedAi } from "../../ai.ts"
import { draftPath } from "../../drafts.ts"
import { isPage, pageMatchesDraft } from "../../page-draft.ts"
import { git, run } from "../../paths.ts"
import type { LoadedProject } from "../../projects.ts"
import { repoLock } from "../../repo-status.ts"
import { live } from "../http.ts"
import { matchesDraft, repoChecks } from "./checks.ts"
import { saveSend } from "./records.ts"
import { type AppliedRecord, type Pushed, type SendItem, type SendRecord, readApplied, writeApplied } from "./state.ts"
import { writeChange } from "./write.ts"

/**
 * Send to repo: the one place the canvas writes to the repo. Every change the reviewer ticked goes onto one new
 * branch (named by them) from the watched branch, one commit each, in a worktree of its own; the repo's checks run
 * once on the result; then the branch is pushed and its pull request opened, with an overview of what it carries.
 * A change that cannot be written is left out and said so; the others still go.
 */
export async function sendToRepo(server: ViteDevServer, p: LoadedProject, rec: SendRecord, items: SendItem[]) {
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
export function prBody(rec: SendRecord) {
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
