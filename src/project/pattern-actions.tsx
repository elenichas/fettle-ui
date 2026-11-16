/**
 * Fixing a pattern at once: the same check in many components, fixed the same way everywhere. Autofix all or AI fix
 * all drafts a fix for each component that has none yet (following the project's policies); each fix is then checked
 * live on the canvas and approved there, one by one, like any other fix, and applied together (Branches › Apply all).
 * A draft counts as a fix for the pattern only when the rules changed what the pattern is about.
 */
import { useRef, useState } from "react"
import { LoaderCircle, Sparkles, Wand2 } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import type { AuditIssue } from "./audit"
import { autofix, autofixCodeApi } from "./draft-api"
import { ThemeAlign } from "./theme-align-panel"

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
  if (route !== "autofix" && route !== "ai") return null
  // what is off the theme is aligned across the whole app at once, not component by component
  if (issues[0]?.fix.type === "theme-drift") return <ThemeAlignButton project={project} check={issues[0].check} />
  const id = project.manifest.id
  const note = (o: Outcome) => setOutcomes((l) => [...l.filter((x) => x.entry !== o.entry), o])

  const runAutofix = async () => {
    for (const x of todo) {
      try {
        const r = await autofixCodeApi({ project: id, entry: draftKey(x.entry), where: x.where, title: x.entryTitle })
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
  const [by, setBy] = useState<"autofix" | "ai">(route === "ai" ? "ai" : "autofix")
  const aiList = useRef<AuditIssue[] | null>(null)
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
    <div className="flex max-w-full flex-wrap items-center justify-end gap-2 text-[12.5px]">
      {(todo.length > 0 || running) && <button
        onClick={(e) => (e.stopPropagation(), void start(route === "autofix" ? "autofix" : "ai"))}
        disabled={running || !todo.length}
        className="flex h-7 items-center gap-1.5 rounded-md border bg-white px-2 font-medium hover:bg-zinc-50 disabled:opacity-50"
        title={route === "autofix" ? "The rules fix each one the same way, following the project's policies. Nothing is approved for you." : "Claude drafts a fix for each one, two at a time, following the project's policies. Nothing is approved for you."}
      >
        {running ? <LoaderCircle className="size-3.5 animate-spin" /> : <Icon className="size-3.5" />}
        {running ? `${by === "autofix" ? "Autofixing" : "AI fixing"} ${Math.min(outcomes.length + 1, (aiList.current ?? todo).length)} of ${(aiList.current ?? todo).length}…` : `${route === "autofix" ? "Autofix" : "AI fix"}${issues.length > 1 ? ` all ${todo.length}` : ""}`}
      </button>}
      {left.length > 0 && (
        <button
          onClick={(e) => (e.stopPropagation(), (aiList.current = left), void start("ai"))}
          className="flex h-7 items-center gap-1.5 rounded-md border bg-white px-2 font-medium hover:bg-zinc-50"
          title="Claude drafts a fix for each component the rules could not change, two at a time. Nothing is approved for you."
        >
          <Sparkles className="size-3.5" /> AI fix the {left.length} left
        </button>
      )}
      {!todo.length && !outcomes.length && issues.length > 1 && <span className="text-muted-foreground">Every component here has a fix under way.</span>}

      {!running && outcomes.length > 0 && (
        <span className="text-muted-foreground basis-full text-right text-[12px] leading-snug">
          {drafted} fix{drafted === 1 ? "" : "es"} drafted for this problem
          {outcomes.some((o) => o.result === "other") && (
            <span title={outcomes.filter((o) => o.result === "other").map((o) => o.title).join(", ")}>
              , {outcomes.filter((o) => o.result === "other").length} where the rules changed other things but not this (see each one&apos;s Actions for what was left)
            </span>
          )}
          {outcomes.some((o) => o.result === "nothing") && `, ${outcomes.filter((o) => o.result === "nothing").length} with nothing the ${by === "autofix" ? "rules" : "AI"} could change`}
          {outcomes.some((o) => o.result === "failed") && (
            <span className="text-red-700" title={outcomes.filter((o) => o.result === "failed").map((o) => `${o.title}: ${o.why ?? "unknown"}`).join("\n")}>
              , {outcomes.filter((o) => o.result === "failed").length} could not be fixed by the rules ({outcomes.filter((o) => o.result === "failed").map((o) => `${o.title}: ${o.why ?? "unknown"}`).join("; ")})
            </span>
          )}
          {drafted > 0 && ". Check each on the Components canvas (show: Draft), then Branches › Apply all."}
        </span>
      )}
    </div>
  )
}

/** An Audit row of what is off the theme: Autofix opens its plan under the row, for this check only. */
function ThemeAlignButton({ project, check }: { project: Project; check: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-7 items-center gap-1 rounded-md bg-sky-500/10 px-2 text-[12px] font-medium text-sky-700" title="Shows what the rules would change across the app for this, as your policies say. Then one branch, no AI.">
        <Wand2 className="size-3.5" /> Autofix
      </button>
      {open && (
        <div className="basis-full">
          <ThemeAlign project={project} only={[check]} onClose={() => setOpen(false)} />
        </div>
      )}
    </>
  )
}
