/**
 * What a project needs on this machine that is missing, said where it cannot be overlooked: the repo's own packages
 * (without them its previews load no code) and the design-system linter (without it the scan finds no lint, or shows
 * what it found at an older commit). A canvas must never look cleaner because a detector did not run.
 */
import { useState } from "react"
import { useLocation } from "react-router"
import { AlertTriangle, Check, Copy, X } from "lucide-react"
import type { Project } from "@/projects"
import { Notice } from "./save-status"
import { useRepoStatus, type RepoStatus } from "./repo-status"
import { idiomCount, type ScanLint } from "./lint"

export type HealthProblem = {
  id: "packages" | "lint"
  /** One line: what is missing. */
  title: string
  /** What that does to what the canvas shows. */
  effect: string
  /** The command that fixes it, and where to run it. */
  command?: string
  where?: string
}

const lintOf = (project: Project) => (project.scan as unknown as { lint?: ScanLint }).lint

/** The linter in a few words, for the Audit's heading: ran (and its version), did not run (and why), or does not apply. */
export function lintStatus(project: Project): { state: "ran" | "missing" | "failed" | "not-applicable" | "none"; text: string } {
  const lint = lintOf(project)
  if (!lint) return { state: "none", text: "Lint: not part of this scan" }
  const idioms = idiomCount(lint)
  const kept = idioms ? ` (${idioms} more are values with no scale to move to, like var() and viewport units: not reported)` : ""
  if (lint.ran) return { state: "ran", text: `Lint: ${lint.tool}${lint.version ? ` ${lint.version}` : ""}, ${lint.findings.length - idioms} finding${lint.findings.length - idioms === 1 ? "" : "s"}${kept}` }
  const stale = lint.stale ? `; showing ${lint.findings.length} from ${lint.stale.commit}` : ""
  if (/not installed/.test(lint.reason ?? "")) return { state: "missing", text: `Lint: did not run (not installed)${stale}` }
  if (/^it failed/.test(lint.reason ?? "")) return { state: "failed", text: `Lint: did not run (${lint.reason})${stale}` }
  return { state: "not-applicable", text: `Lint: does not apply (${lint.reason ?? "no reason given"})` }
}

export function healthOf(project: Project, status?: RepoStatus): HealthProblem[] {
  const out: HealthProblem[] = []
  if (status?.packages?.missing)
    out.push({
      id: "packages",
      title: `${project.manifest.name}'s packages are not installed`,
      effect: "Previews cannot load the app's code: components show as Broken or with no sample content, and their checks mean nothing until it is installed.",
      command: status.packages.install,
      where: project.config.repo,
    })
  const lint = lintOf(project)
  const s = lintStatus(project)
  if (lint && (s.state === "missing" || s.state === "failed"))
    out.push({
      id: "lint",
      title: s.state === "missing" ? "The design-system linter is not installed" : "The design-system linter failed",
      effect: lint.stale
        ? `Lint findings (hard-coded values, raw colours, inline styles) are from an older scan, at ${lint.stale.commit}: fixes merged since then still show as open, and new problems are missing.`
        : "No lint findings are shown (hard-coded values, raw colours, inline styles): the Audit is missing a whole kind of problem, not clean of it.",
      command: s.state === "missing" ? "npm run setup:ui-lint" : undefined,
      where: s.state === "missing" ? "motioncn, then rescan (Check now)" : lint.reason,
    })
  return out
}

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      onClick={() => void navigator.clipboard?.writeText(command).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)), () => {})}
      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-1.5 py-0.5 font-mono text-[12px] hover:bg-amber-100"
      title="Copy the command"
    >
      {command} {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
    </button>
  )
}

/** The problems in full: at the top of the Audit, where the numbers they affect are read. */
export function HealthList({ problems }: { problems: HealthProblem[] }) {
  if (!problems.length) return null
  return (
    <ul className="mb-4 space-y-2" aria-label="Setup problems that affect this report">
      {problems.map((p) => (
        <li key={p.id} role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-950">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <span className="min-w-0 leading-snug">
            <b>{p.title}.</b> {p.effect}
            {p.command && (
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                Run <CopyCommand command={p.command} /> {p.where && <span>in {p.where}</span>}
              </span>
            )}
            {!p.command && p.where && <span className="mt-1 block font-mono text-[12px] break-all">{p.where}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** The same, short, in the notice stack of every canvas; closing it lasts until the page is loaded again. */
export function HealthNotice({ project }: { project: Project }) {
  const { status } = useRepoStatus()
  const problems = healthOf(project, status[project.manifest.id])
  const [closed, setClosed] = useState("")
  const key = problems.map((p) => p.id).join("+")
  // the Audit lists them in full at its top (HealthList): no second copy floating over it
  const onAudit = /\/audit\/?$/.test(useLocation().pathname)
  if (!problems.length || closed === key || onAudit) return null
  return (
    <Notice order={5}>
      <div role="alert" className="flex max-w-[min(760px,calc(100vw-24px))] items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-950 shadow-md">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
        <span className="min-w-0 space-y-1 leading-snug">
          {problems.map((p) => (
            <span key={p.id} className="block">
              <b>{p.title}.</b> {p.id === "packages" ? "Components cannot be checked until they are." : "Lint findings are missing or out of date."}{" "}
              {p.command && (
                <>
                  Run <CopyCommand command={p.command} /> {p.where && <span>in {p.where}</span>}
                </>
              )}
            </span>
          ))}
        </span>
        <button onClick={() => setClosed(key)} aria-label="Dismiss" className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-amber-100">
          <X className="size-4" />
        </button>
      </div>
    </Notice>
  )
}
