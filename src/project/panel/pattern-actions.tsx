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
import { entriesByComponent, withFound } from "../canvases/flows/flows"
import { actionById } from "../specs/fixes"
import type { AgentRequest } from "./agent-panel"
import { AutofixTheme } from "./theme-align-panel"
import { Button } from "@/components/ui/button"

/** drafted: the rules changed what this pattern is about; other: they changed other things in it, not this; nothing: no change at all. */
type Outcome = { entry: string; title: string; result: "drafted" | "other" | "nothing" | "skipped" | "failed"; why?: string }
const WAITING_STATUS = new Set(["needs-fix", "regressed", undefined])

/**
 * Where a finding is fixed: the component that draws it (or, for how it uses a library component, the one that uses
 * it). A finding another component draws shows in this one's Checks under "Drawn by other components" and is fixed in
 * that one, so that is where the agent is asked. The entry to open there, and its name; null when the canvas has no
 * entry for it.
 */
export function whereFixed(project: Project, x: AuditIssue): { entry: string; title: string } | null {
  const o = x.ownership
  const target = o ? (o.scope === "usage" ? o.via : o.owner) : undefined
  if (!target || target.name === x.component) return { entry: x.entry, title: x.component }
  const e = entriesByComponent(project, withFound(project, project.manifest.pages))[target.name]
  return e ? { entry: e.id, title: e.title } : null
}

/** The places a group of findings is fixed, each once, in the group's order. */
export function placesToFix(project: Project, list: AuditIssue[]): Array<{ entry: string; title: string }> {
  const out = new Map<string, { entry: string; title: string }>()
  for (const x of list) {
    const at = whereFixed(project, x)
    if (at && !out.has(at.entry)) out.set(at.entry, at)
  }
  return [...out.values()]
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
    const places = placesToFix(project, list)
    if (places.length) askAgent(places[0].entry, { kind: issues[0]?.fix.type ?? OTHER.id, next: places.slice(1).map((p) => p.entry) })
  }
  const agent = actionById("agent")

  // what the rules could not change, and what they could not even run on (a file they cannot read, a screen that
  // does not load): the agent is asked about those, one at a time
  const failedIds = new Set(outcomes.filter((o) => o.result === "failed").map((o) => o.entry))
  const left = !running && route === "autofix" ? issues.filter((x) => (tried.has(x.entry) || failedIds.has(x.entry)) && x.status === "open") : []
  const drafted = outcomes.filter((o) => o.result === "drafted").length
  // where each is fixed: one component may draw what several show (a dialog's focus, drawn by the Sheet they all use)
  const todoAt = placesToFix(project, todo)
  const leftAt = placesToFix(project, left)
  const shown = (list: AuditIssue[]) => new Set(list.map((x) => x.entry)).size
  const askLabel = (at: Array<{ title: string }>, list: AuditIssue[]) =>
    at.length > 1 ? `${agent.label}: ${at[0].title} (1 of ${at.length})` : shown(list) > 1 ? `${agent.label}: ${at[0].title} (fixes all ${shown(list)})` : (agent.button ?? agent.label)
  const askTitle = (at: Array<{ title: string }>, list: AuditIssue[]) =>
    `${agent.hint}${at.length > 1 ? ` Opens ${at[0].title} first; “Next” on the canvas opens the other ${at.length - 1}, one at a time.` : shown(list) > 1 ? ` ${at[0].title} draws what all ${shown(list)} components show, so it is fixed there, once.` : ""}`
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
      {route === "agent" && todoAt.length > 0 && (
        <Button variant="outline" size="compact"
          onClick={(e) => (e.stopPropagation(), ask(todo))}
          title={askTitle(todoAt, todo)}
        >
          <Sparkles className="size-3.5" /> {askLabel(todoAt, todo)}
        </Button>
      )}
      {leftAt.length > 0 && (
        <Button variant="outline" size="compact"
          onClick={(e) => (e.stopPropagation(), ask(left))}
          title={`The rules could not change these. ${askTitle(leftAt, left)}`}
        >
          <Sparkles className="size-3.5" /> {agent.label} about the {shown(left)} left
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
