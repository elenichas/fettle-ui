/**
 * Fixing a pattern: the same check in many components. Autofix all drafts a fix for each component that has none yet,
 * by rule, following the project's policies; each fix is then checked live on the canvas, like any other fix, and goes
 * to the repo with your next Send to repo. A draft counts as a fix for the pattern only when the rules changed what the
 * pattern is about.
 * Where no rule fixes it (an agent kind, or what Autofix left), the app asks the design agent, as the fix spec says:
 * the first component opens on its Agent tab with the request ready, and the canvas offers the next one from there.
 * Nothing is drafted without the person seeing the request first.
 */
import { useState } from "react"
import { LoaderCircle, Sparkles, Wand2 } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import type { AuditIssue } from "../canvases/audit/audit"
import { autofixCodeApi } from "../model/draft-api"
import { OTHER } from "../fixes/issues"
import { actionById } from "../specs/fixes"
import type { AgentRequest } from "./agent-panel"
import { AutofixTheme } from "./theme-align-panel"
import { Button } from "@/components/ui/button"

/** drafted: the rules changed what this pattern is about; other: they changed other things in it, not this; nothing: no change at all. */
type Outcome = { entry: string; title: string; result: "drafted" | "other" | "nothing" | "skipped" | "failed"; why?: string }
const WAITING_STATUS = new Set(["needs-fix", "regressed", undefined])

/**
 * Whether this component is where the finding is fixed: the component that draws it (or, for how it uses a library
 * component, the one that uses it). A finding another component draws is fixed there, and shows under "Drawn by other
 * components" in this one's Checks, so the agent is not asked about it here.
 */
export const fixedHere = (x: AuditIssue) => {
  const o = x.ownership
  const target = o ? (o.scope === "usage" ? o.via : o.owner) : undefined
  return !target || target.name === x.component
}

export function PatternActions({ project, issues, askAgent }: { project: Project; issues: AuditIssue[]; /** open a component on its Agent tab with this request ready */ askAgent: (entry: string, ask: AgentRequest) => void }) {
  const route = issues[0]?.fix.route
  const [running, setRunning] = useState(false)
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  // still waiting for a fix, and not already tried by the rules with nothing to change (the agent is asked about those)
  const tried = new Set(outcomes.filter((o) => o.result === "nothing" || o.result === "other").map((o) => o.entry))
  const todo = issues.filter((x) => x.status === "open" && WAITING_STATUS.has(x.entryStatus as string | undefined) && (running || !tried.has(x.entry)))
  // (every hook comes before the first return: a row's route can change while the checks run)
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
  const start = async () => {
    setRunning(true)
    setOutcomes([])
    await runAutofix()
    setRunning(false)
  }
  /** One component at a time on its Agent tab, the request about this kind ready; the canvas offers the next. */
  const ask = (list: AuditIssue[]) => {
    // the components where it is fixed (a finding drawn by another component is fixed there, often first in the list)
    const entries = [...new Set(list.filter(fixedHere).map((x) => x.entry))]
    if (entries.length) askAgent(entries[0], { kind: issues[0]?.fix.type ?? OTHER.id, next: entries.slice(1) })
  }
  const agent = actionById("agent")

  // what the rules could not change, and what they could not even run on (a file they cannot read, a screen that
  // does not load): the agent is asked about those, one at a time
  const failedIds = new Set(outcomes.filter((o) => o.result === "failed").map((o) => o.entry))
  const left = !running && route === "autofix" ? issues.filter((x) => (tried.has(x.entry) || failedIds.has(x.entry)) && x.status === "open") : []
  const drafted = outcomes.filter((o) => o.result === "drafted").length
  // (only where it is fixed: a finding another component draws is asked about there)
  const components = (list: AuditIssue[]) => new Set(list.filter(fixedHere).map((x) => x.entry)).size
  const first = (list: AuditIssue[]) => list.find(fixedHere)?.component
  return (
    <div className="flex max-w-full flex-wrap items-center justify-end gap-2 text-xs">
      {route === "autofix" && (todo.length > 0 || running) && <Button variant="outline" size="compact"
        onClick={(e) => (e.stopPropagation(), void start())}
        disabled={running || !todo.length}
        title="The rules fix each one the same way, following the project's policies. Each one waits in Send to repo, where you can discard it."
      >
        {running ? <LoaderCircle className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />}
        {running ? `Fettling ${Math.min(outcomes.length + 1, todo.length)} of ${todo.length}…` : `Autofix${issues.length > 1 ? ` all ${todo.length}` : ""}`}
      </Button>}
      {route === "agent" && components(todo) > 0 && (
        <Button variant="outline" size="compact"
          onClick={(e) => (e.stopPropagation(), ask(todo))}
          title={`${agent.hint}${components(todo) > 1 ? ` Opens ${first(todo)} first; the canvas offers the next of the ${components(todo)} from there.` : ""}`}
        >
          <Sparkles className="size-3.5" /> {components(todo) > 1 ? `${agent.label}: ${first(todo)} (1 of ${components(todo)})` : agent.button ?? agent.label}
        </Button>
      )}
      {components(left) > 0 && (
        <Button variant="outline" size="compact"
          onClick={(e) => (e.stopPropagation(), ask(left))}
          title={`The rules could not change these. ${agent.hint} Opens ${first(left)} first; the canvas offers the next from there.`}
        >
          <Sparkles className="size-3.5" /> {agent.label} about the {components(left)} left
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
          {outcomes.some((o) => o.result === "nothing") && `, ${outcomes.filter((o) => o.result === "nothing").length} with nothing the rules could change`}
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
