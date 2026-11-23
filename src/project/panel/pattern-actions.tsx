/**
 * Fixing a pattern at once: the same check in many components, fixed the same way everywhere. Autofix all or AI fix
 * all drafts a fix for each component that has none yet (following the project's policies); each fix is then checked
 * live on the canvas, like any other fix, and go to the repo together with your next Send to repo.
 * A draft counts as a fix for the pattern only when the rules changed what the pattern is about.
 */
import { useRef, useState } from "react"
import { LoaderCircle, Sparkles, Wand2 } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import type { AuditIssue } from "../canvases/audit/audit"
import { autofix, autofixCodeApi } from "../model/draft-api"
import { AutofixTheme } from "./theme-align-panel"
import { Button } from "@/components/ui/button"

/** drafted: the rules changed what this pattern is about; other: they changed other things in it, not this; nothing: no change at all. */
type Outcome = { entry: string; title: string; result: "drafted" | "other" | "nothing" | "skipped" | "failed"; why?: string }
const WAITING_STATUS = new Set(["needs-fix", "regressed", undefined])

export function PatternActions({ project, issues }: { project: Project; issues: AuditIssue[] }) {
  const route = issues[0]?.fix.route
  const [running, setRunning] = useState(false)
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  // still waiting for a fix, and not already tried by the rules with nothing to change (AI fix is the way for those)
  const tried = new Set(outcomes.filter((o) => o.result === "nothing" || o.result === "other").map((o) => o.entry))
  const todo = issues.filter((x) => x.status === "open" && WAITING_STATUS.has(x.entryStatus as string | undefined) && (running || !tried.has(x.entry)))
  // every hook before the first return: a row's route can change while the checks run (No automatic fix to the agent)
  const [by, setBy] = useState<"autofix" | "ai">(route === "agent" ? "ai" : "autofix")
  const aiList = useRef<AuditIssue[] | null>(null)
  if (route !== "autofix" && route !== "agent") return null
  // what is off the theme is aligned across the whole app at once, not component by component
  if (issues[0]?.fix.type === "theme-drift") return <ThemeAlignButton project={project} check={issues[0].check} />
  const id = project.manifest.id
  const note = (o: Outcome) => setOutcomes((l) => [...l.filter((x) => x.entry !== o.entry), o])

  const runAutofix = async () => {
    for (const x of todo) {
      try {
        // this kind's rules only: Autofix all for one problem fixes that problem, nothing else in the component
        const r = await autofixCodeApi({ project: id, entry: draftKey(x.entry), where: x.where, title: x.entryTitle, ...(x.fix.policies?.length ? { policies: x.fix.policies } : {}) })
        // a fix counts for this pattern only when a change followed one of its policies: fixing other things in the
        // component is not fixing this
        const pols = new Set(x.fix.policies ?? [])
        const here = r.changes.filter((c) => !pols.size || (c.policy && pols.has(c.policy))).length
        note({ entry: x.entry, title: x.component, result: here ? "drafted" : r.changes.length ? "other" : "nothing" })
      } catch (e) {
        note({ entry: x.entry, title: x.component, result: "failed", why: String((e as Error).message).slice(0, 160) })
      }
    }
  }
  const runAi = async (list: AuditIssue[] = todo) => {
    // two at a time: each is a Claude run of a minute or so
    const queue = [...list]
    const one = async (x: AuditIssue) => {
      const key = draftKey(x.entry)
      try {
        await autofix.start({ project: id, entry: key, title: x.entryTitle, where: x.where, findings: x.findings, attempt: 1 })
      } catch (e) {
        return note({ entry: x.entry, title: x.component, result: "failed", why: String((e as Error).message).slice(0, 160) })
      }
      for (;;) {
        await new Promise((r) => setTimeout(r, 4000))
        const { job } = await autofix.status(id, key)
        if (!job || job.state === "running") continue
        return note(job.state === "done" ? { entry: x.entry, title: x.component, result: /^No changes made/.test(job.summary ?? "") ? "nothing" : "drafted" } : { entry: x.entry, title: x.component, result: "failed", why: (job.error ?? "").slice(0, 160) })
      }
    }
    await Promise.all(Array.from({ length: 2 }, async () => { for (let x = queue.shift(); x; x = queue.shift()) await one(x) }))
  }
  const start = async (how: "autofix" | "ai") => {
    setBy(how)
    setRunning(true)
    setOutcomes([])
    await (how === "autofix" ? runAutofix() : runAi(aiList.current ?? todo))
    aiList.current = null
    setRunning(false)
  }
  // what the rules could not change: one press to give those to AI fix
  // (and what the rules could not even run on: a file they cannot read, a screen that does not load)
  const failedIds = new Set(outcomes.filter((o) => o.result === "failed").map((o) => o.entry))
  const left = !running && by === "autofix" ? issues.filter((x) => (tried.has(x.entry) || failedIds.has(x.entry)) && x.status === "open") : []
  const drafted = outcomes.filter((o) => o.result === "drafted").length
  const Icon = by === "autofix" ? Wand2 : Sparkles
  return (
    <div className="flex max-w-full flex-wrap items-center justify-end gap-2 text-xs">
      {(todo.length > 0 || running) && <Button variant="outline" size="compact"
        onClick={(e) => (e.stopPropagation(), void start(route === "autofix" ? "autofix" : "ai"))}
        disabled={running || !todo.length}
        
        title={route === "autofix" ? "The rules fix each one the same way, following the project's policies. Each one waits in Send to repo, where you can discard it." : "Claude drafts a fix for each one, two at a time, following the project's policies. Each one waits in Send to repo, where you can discard it."}
      >
        {running ? <LoaderCircle className="size-3.5 animate-spin" /> : <Icon className="size-3.5" />}
        {running ? `${by === "autofix" ? "Fettling" : "AI fixing"} ${Math.min(outcomes.length + 1, (aiList.current ?? todo).length)} of ${(aiList.current ?? todo).length}…` : `${route === "autofix" ? "Autofix" : "AI fix"}${issues.length > 1 ? ` all ${todo.length}` : ""}`}
      </Button>}
      {left.length > 0 && (
        <Button variant="outline" size="compact"
          onClick={(e) => (e.stopPropagation(), (aiList.current = left), void start("ai"))}
          
          title="Claude drafts a fix for each component the rules could not change, two at a time. Each one waits in Send to repo, where you can discard it."
        >
          <Sparkles className="size-3.5" /> AI fix the {left.length} left
        </Button>
      )}
      {!todo.length && !outcomes.length && issues.length > 1 && <span className="text-muted-foreground">Every component here has a fix under way.</span>}

      {!running && outcomes.length > 0 && (
        <span className="text-muted-foreground basis-full text-right text-xs leading-snug">
          {drafted} fix{drafted === 1 ? "" : "es"} drafted for this problem
          {outcomes.some((o) => o.result === "other") && (
            <span title={outcomes.filter((o) => o.result === "other").map((o) => o.title).join(", ")}>
              , {outcomes.filter((o) => o.result === "other").length} where the rules changed other things but not this (see each one&apos;s Actions for what was left)
            </span>
          )}
          {outcomes.some((o) => o.result === "nothing") && `, ${outcomes.filter((o) => o.result === "nothing").length} with nothing the ${by === "autofix" ? "rules" : "AI"} could change`}
          {outcomes.some((o) => o.result === "failed") && (
            <span className="text-danger" title={outcomes.filter((o) => o.result === "failed").map((o) => `${o.title}: ${o.why ?? "unknown"}`).join("\n")}>
              , {outcomes.filter((o) => o.result === "failed").length} could not be fixed by the rules ({outcomes.filter((o) => o.result === "failed").map((o) => `${o.title}: ${o.why ?? "unknown"}`).join("; ")})
            </span>
          )}
          {drafted > 0 && ". Check each on the Components canvas (show: Draft), then Branches › Apply all."}
        </span>
      )}
    </div>
  )
}

/** An Audit row of what is off the theme: Autofix for this part of the theme, across the app. */
function ThemeAlignButton({ project, check }: { project: Project; check: string }) {
  return <AutofixTheme project={project} only={[check]} />
}
