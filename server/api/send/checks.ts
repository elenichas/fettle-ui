/** Before a send is pushed: the repo's own checks on the branch, and whether it carries what the fix drew. */
import fs from "node:fs"
import path from "node:path"
import { root, run } from "../../paths.ts"
import type { LoadedProject } from "../../projects.ts"
import type { RepoChecks } from "./state.ts"

export const projectConfig = (p: LoadedProject) =>
  JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { library?: string[]; checks?: Array<{ name: string; run: string[]; cwd?: string }>; checkLinks?: string[] }

/**
 * The repo's own checks on a branch, from config.checks (e.g. TypeScript, ESLint on the changed files).
 * The worktree borrows the clone's node_modules; without them the checks cannot run, and the record says so.
 */
export async function repoChecks(p: LoadedProject, worktree: string, files: string[]): Promise<RepoChecks> {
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
export function matchesDraft(draft: string, worktree: string, files: string[]): { ok: boolean; output?: string } {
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
