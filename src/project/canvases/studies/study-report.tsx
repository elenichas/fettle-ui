/**
 * A study run's report: each agent's result, its path against the traced best path, where it hesitated, what it
 * misread, a timeline of screenshots, and the problems two or more agents hit. While it runs, each agent's latest
 * screen and notes.
 */
import { useMemo, useState } from "react"
import { AlertTriangle, ArrowLeft, Bot, CircleStop, Hand, Lightbulb, LoaderCircle, MousePointerClick, RotateCcw, Trash2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { confirmDialog } from "@/components/confirm"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ruleById } from "../../model/rules"
import { screenGraph } from "../map/map"
import { PathOverlay, nodesForAddresses } from "./path-overlay"
import { CAUSE_LABEL, HESITATION_LABEL, type Cause, bestPath, compare, findings, hesitations, misreads, tally, visited } from "./report"
import { type AgentRun, type Step, type StudyRun, END_LABEL, OUTCOME_LABEL, agentLabel } from "./run"
import { describeDoneWhen } from "./scenario"
import { shotUrl, studiesApi, useRun } from "./studies-api"

const secs = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)}s` : `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`)
const money = (n?: number) => (n === undefined ? "—" : n < 0.01 ? "under $0.01" : `$${n.toFixed(2)}`)
const durationOf = (a: { startedAt?: string; endedAt?: string }) => (a.startedAt ? (a.endedAt ? Date.parse(a.endedAt) : Date.now()) - Date.parse(a.startedAt) : 0)
export const OUTCOME_STYLE: Record<string, string> = {
  done: "bg-success/10 text-success",
  "gave-up": "bg-warning/10 text-warning",
  "wrong-outcome": "bg-danger/10 text-danger",
  setup: "bg-muted text-muted-foreground",
}
const CAUSE_STYLE: Record<Cause, string> = { agent: "bg-muted text-muted-foreground", interface: "bg-warning/10 text-warning", unclear: "bg-muted text-muted-foreground" }

export function StudyReport({ project, id, close, rerun, canRun, runBlocked }: { project: Project; id: string; close: () => void; rerun: (slug: string) => void; canRun: boolean; runBlocked: string }) {
  const { run, missing } = useRun(project.manifest.id, id)
  if (missing)
    return (
      <div className="pt-6">
        <BackButton close={close} />
        <p className="text-muted-foreground mt-4 text-ui">This report is not on this machine any more.</p>
      </div>
    )
  if (!run)
    return (
      <p className="text-muted-foreground flex items-center gap-2 pt-6 text-ui">
        <LoaderCircle className="size-4 animate-spin" /> Loading the report…
      </p>
    )
  return <Report project={project} run={run} close={close} rerun={rerun} canRun={canRun} runBlocked={runBlocked} />
}

function BackButton({ close }: { close: () => void }) {
  return (
    <span className="-ml-2 block">
      <Button variant="ghost" size="sm" onClick={close}>
        <ArrowLeft className="size-3.5" /> Studies
      </Button>
    </span>
  )
}

function Report({ project, run, close, rerun, canRun, runBlocked }: { project: Project; run: StudyRun; close: () => void; rerun: (slug: string) => void; canRun: boolean; runBlocked: string }) {
  const pid = project.manifest.id
  const going = run.state === "starting" || run.state === "running"
  const flow = project.flows.find((f) => f.id === run.scenario.flow)
  const screens = project.setup?.screens ?? []
  const best = useMemo(() => bestPath(flow, screens), [flow, screens])
  const found = useMemo(() => (going ? [] : findings(run)), [run, going])
  const cost = run.agents.reduce((s, a) => s + (a.costUsd ?? 0), 0)
  const remove = async () => {
    if (!(await confirmDialog({ title: "Delete this report?", description: "Its log and screenshots are deleted from this machine.", action: "Delete", destructive: true }))) return
    await studiesApi.deleteRun(pid, run.id)
    close()
  }
  return (
    <div className="space-y-5 pt-1">
      <header className="space-y-1">
        <BackButton close={close} />
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{run.scenario.title}</h1>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", going ? "bg-info/10 text-info" : run.state === "setup-failed" ? "bg-danger/10 text-danger" : "bg-muted")}>{tally(run)}</span>
          <span className="ml-auto flex gap-2">
            {going ? (
              <Button variant="outline" size="sm" onClick={() => void studiesApi.stop(pid, run.id)}>
                <CircleStop className="size-3.5" /> Stop
              </Button>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => rerun(run.scenario.slug)} disabled={!canRun} title={runBlocked || "Run this scenario again, with the panel set on Studies"}>
                  <RotateCcw className="size-3.5" /> Run again
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label="Delete this report" onClick={() => void remove()}>
                  <Trash2 className="size-3.5" />
                </Button>
              </>
            )}
          </span>
        </div>
        <p className="text-muted-foreground text-ui leading-snug">
          Goal: {run.scenario.goal} · done when {describeDoneWhen(run.scenario.doneWhen)}
          <span className="block text-xs">
            {run.source === "link" ? "Build link" : run.source === "build" ? "Local build" : "Local dev"}
            {run.where ? ` at ${run.where}` : ""}
            {run.commit ? ` · commit ${run.commit}` : run.source === "link" ? " · commit not known (a link)" : ""} · {new Date(run.startedAt).toLocaleString()}
            {run.endedAt ? ` · took ${secs(Date.parse(run.endedAt) - Date.parse(run.startedAt))}` : ""} · {going ? "estimated" : "cost"} {going ? `${money(run.estimate.usd[0])}–${money(run.estimate.usd[1])}` : money(cost)}
            {!going && ` (estimated ${money(run.estimate.usd[0])}–${money(run.estimate.usd[1])})`}
          </span>
        </p>
        {run.step && (
          <p className="flex items-center gap-2 text-ui text-info">
            <LoaderCircle className="size-4 animate-spin" /> {run.step}
          </p>
        )}
      </header>

      {run.state === "setup-failed" && (
        <section role="alert" className="border-danger/30 bg-danger/5 rounded-xl border p-4">
          <p className="flex items-center gap-2 font-semibold text-danger">
            <AlertTriangle className="size-4" /> Setup failed: the app could not be tested
          </p>
          <p className="text-muted-foreground mt-1 text-ui">This says nothing about the app&apos;s usability: the agents never started. Check where the app runs on Studies, then run again.</p>
          <pre className="bg-background mt-2 max-h-60 overflow-auto rounded-md border p-2 font-mono text-xs whitespace-pre-wrap">{run.setup?.detail}</pre>
        </section>
      )}

      <AgentsTable run={run} />

      {going && <LiveView run={run} project={pid} />}

      {!going && run.state !== "setup-failed" && (
        <section aria-label="Problems two or more agents hit" className="bg-background rounded-xl border shadow-sm">
          <div className="border-b p-4">
            <h2 className="text-md font-semibold">Problems two or more agents hit</h2>
            <p className="text-muted-foreground text-ui leading-snug">These are findings (logic, from a study). Each says whether it looks like the agents could not operate the screen or the interface was unclear: a guess from the log and their own notes. One agent&apos;s trouble is in its own tab below.</p>
          </div>
          {found.length ? (
            <ul className="divide-y">
              {found.map((f, i) => (
                <li key={i} className="px-4 py-3 text-ui">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className={cn("rounded px-1.5 text-2xs font-semibold uppercase", f.severity === "issue" ? "bg-danger/10 text-danger" : "bg-warning/10 text-warning")}>{f.severity === "issue" ? "Issue" : "Warning"}</span>
                    <b>{f.title}</b>
                    <span className={cn("rounded-full px-2 text-xs", CAUSE_STYLE[f.cause])}>{CAUSE_LABEL[f.cause]}</span>
                  </p>
                  <p className="text-muted-foreground text-xs">{ruleById(f.rule)?.label}</p>
                  <pre className="text-muted-foreground mt-1 font-sans text-xs whitespace-pre-wrap">{f.detail}</pre>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground p-4 text-ui">None: no problem was hit by two agents or more.</p>
          )}
        </section>
      )}

      {run.agents.some((a) => a.steps.length) && (
        <div className="bg-background rounded-xl border p-4 shadow-sm">
        <Tabs defaultValue={run.agents.find((a) => a.steps.length)?.id}>
          <TabsList>
            {run.agents.map((a) => (
              <TabsTrigger key={a.id} value={a.id} disabled={!a.steps.length}>
                {agentLabel(a)}
              </TabsTrigger>
            ))}
          </TabsList>
          {run.agents.map((a) => (
            <TabsContent key={a.id} value={a.id}>
              <div className="space-y-5 pt-3">
                <AgentDetail project={project} run={run} a={a} best={best} />
              </div>
            </TabsContent>
          ))}
        </Tabs>
        </div>
      )}

      <p className="text-muted-foreground text-xs leading-snug">
        What agents can tell you: blockers, labels that mislead, dead ends and recovery that does not work. What they cannot: real people&apos;s hesitation, trust and taste. Agents take tidier paths than people do. Treat this report as hypotheses to check with people.
      </p>
    </div>
  )
}

function AgentsTable({ run }: { run: StudyRun }) {
  return (
    <section aria-label="Agents" className="bg-background overflow-x-auto rounded-xl border shadow-sm">
      <table className="w-full text-left text-ui">
        <thead className="text-muted-foreground text-xs">
          <tr>
            <th className="px-4 py-2 font-medium">Agent</th>
            <th className="px-2 py-2 font-medium">Result</th>
            <th className="px-2 py-2 font-medium">What happened</th>
            <th className="px-2 py-2 text-right font-medium">Actions</th>
            <th className="px-2 py-2 text-right font-medium">Time</th>
            <th className="px-4 py-2 text-right font-medium">Cost</th>
          </tr>
        </thead>
        <tbody>
          {run.agents.map((a) => (
            <tr key={a.id} className="border-t align-top">
              <td className="px-4 py-2 font-medium whitespace-nowrap">
                <Bot className="text-muted-foreground mr-1.5 inline size-3.5" />
                {agentLabel(a)}
              </td>
              <td className="px-2 py-2">
                {a.outcome ? <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap", OUTCOME_STYLE[a.outcome])}>{OUTCOME_LABEL[a.outcome]}</span> : <span className="text-xs text-info">{a.state === "running" ? "Running" : "Waiting"}</span>}
              </td>
              <td className="text-muted-foreground px-2 py-2 text-xs leading-snug">
                {a.ended && <span className="text-foreground">It {END_LABEL[a.ended]}. </span>}
                {a.said && <span>“{a.said}” </span>}
                {a.verify && <span className={a.verify.ok ? "text-success" : "text-danger"}>Check: {a.verify.detail} </span>}
                {a.note && <span>{a.note} </span>}
                {a.error && <span className="text-danger">{a.error}</span>}
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{a.actions}</td>
              <td className="px-2 py-2 text-right tabular-nums">{a.startedAt ? secs(durationOf(a)) : "—"}</td>
              <td className="px-4 py-2 text-right tabular-nums">{money(a.costUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** While it runs: each agent's latest screen, and its latest notes. */
function LiveView({ run, project }: { run: StudyRun; project: string }) {
  return (
    <section aria-label="Live" className="grid gap-4 md:grid-cols-3">
      {run.agents.map((a) => {
        const shot = [...a.steps].reverse().find((s) => s.shot)
        const notes = a.steps.filter((s) => s.think || s.said).slice(-4).reverse()
        return (
          <div key={a.id} className="bg-background overflow-hidden rounded-xl border shadow-sm">
            <p className="flex items-center gap-1.5 border-b px-3 py-2 text-ui font-medium">
              {a.state === "running" && <LoaderCircle className="size-3.5 animate-spin text-info" />}
              {agentLabel(a)}
              <span className="text-muted-foreground ml-auto text-xs">{a.state === "queued" ? "waiting" : `${a.actions} action${a.actions === 1 ? "" : "s"}`}</span>
            </p>
            {shot ? <img src={shotUrl(project, run.id, shot.shot!)} alt={`${agentLabel(a)}'s screen at step ${shot.n}`} className="bg-muted aspect-4/3 w-full object-cover object-top" /> : <div className="bg-muted aspect-4/3 w-full" />}
            <ol className="space-y-1.5 p-3 text-xs leading-snug">
              {notes.map((s) => (
                <li key={s.n}>
                  <b>{s.n}.</b> {s.think ? `${s.think.sees} → ${s.think.intends}` : s.said}
                </li>
              ))}
            </ol>
          </div>
        )
      })}
    </section>
  )
}

function AgentDetail({ project, run, a, best }: { project: Project; run: StudyRun; a: AgentRun; best: ReturnType<typeof bestPath> }) {
  const pid = project.manifest.id
  const addresses = visited(a, run.scenario.start)
  const cmp = compare(a, best)
  const hs = useMemo(() => hesitations(a), [a])
  const ms = useMemo(() => misreads(a), [a])
  const graph = useMemo(() => (project.flows.length ? screenGraph(project) : null), [project])
  const overlay = useMemo(() => {
    if (!graph) return null
    const screens = project.setup?.screens ?? []
    const v = nodesForAddresses(graph, screens, addresses, run.scenario.flow)
    const b = nodesForAddresses(graph, screens, best.map((x) => x.path).filter((p): p is string => !!p), run.scenario.flow).nodes
    return { ...v, best: b }
  }, [graph, project, addresses, best, run.scenario.flow])
  const [zoom, setZoom] = useState<Step | null>(null)
  return (
    <>
      <section aria-label="Path" className="space-y-2">
        <h3 className="font-semibold">Path</h3>
        {best.length > 0 && (
          <p className="text-ui">
            <span className="text-muted-foreground">Best path (the traced flow): </span>
            {best.map((b, i) => (
              <span key={i}>
                {i > 0 && <span className="text-muted-foreground"> → {b.action ? <i>{b.action}</i> : null} → </span>}
                <code className="font-mono text-xs">{b.path ?? b.title}</code>
              </span>
            ))}
            <span className="text-muted-foreground"> · {cmp.ideal} action{cmp.ideal === 1 ? "" : "s"}</span>
          </p>
        )}
        <p className="text-ui">
          <span className="text-muted-foreground">This agent: </span>
          {addresses.map((u, i) => (
            <span key={i}>
              {i > 0 && <span className="text-muted-foreground"> → </span>}
              <code className={cn("font-mono text-xs", cmp.detours.includes(u.split(/[?#]/)[0]) && "text-warning")}>{u}</code>
            </span>
          ))}
          <span className="text-muted-foreground">
            {" "}
            · {cmp.taken} action{cmp.taken === 1 ? "" : "s"}
            {best.length > 0 && cmp.extra > 0 ? `, ${cmp.extra} more than the best path` : ""}
            {cmp.detours.length ? ` · went where the best path does not: ${cmp.detours.join(", ")}` : ""}
          </span>
        </p>
        {graph && overlay && (
          <div className="bg-canvas rounded-lg border p-2">
            <PathOverlay graph={graph} visits={overlay.nodes} best={overlay.best} label={`${agentLabel(a)}'s path over the app's screens`} className="max-h-80" />
            {overlay.off.length > 0 && <p className="text-muted-foreground px-2 text-xs">Also went to screens the flows do not cover: {overlay.off.join(", ")}</p>}
          </div>
        )}
      </section>

      <section aria-label="Where it hesitated" className="space-y-1.5">
        <h3 className="flex items-center gap-1.5 font-semibold">
          <Hand className="size-4" /> Where it hesitated
        </h3>
        {hs.length ? (
          <ul className="space-y-1.5 text-ui">
            {hs.map((h, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                <button className="text-primary font-mono text-xs underline-offset-2 hover:underline" onClick={() => setZoom(a.steps[h.step - 1])}>
                  step {h.step}
                </button>
                <b>{HESITATION_LABEL[h.kind]}</b>
                <span className="text-muted-foreground">
                  on <code className="font-mono text-xs">{h.url}</code>: {h.detail}
                </span>
                <span className={cn("rounded-full px-2 text-xs", CAUSE_STYLE[h.cause])} title={h.why}>
                  {CAUSE_LABEL[h.cause]}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-ui">No repeated or reversed actions, no actions that did nothing, no long pauses.</p>
        )}
      </section>

      <section aria-label="What it misread" className="space-y-1.5">
        <h3 className="flex items-center gap-1.5 font-semibold">
          <Lightbulb className="size-4" /> What it misread
        </h3>
        {ms.length ? (
          <ul className="space-y-1.5 text-ui">
            {ms.map((m, i) => (
              <li key={i}>
                <button className="text-primary mr-2 font-mono text-xs underline-offset-2 hover:underline" onClick={() => setZoom(a.steps[m.step - 1])}>
                  step {m.step}
                </button>
                Expected: <i>{m.expected}</i>
                <span className="text-muted-foreground block pl-14 text-xs">
                  {m.saw} <span className={cn("ml-1 rounded-full px-2", CAUSE_STYLE[m.cause])} title={m.why}>{CAUSE_LABEL[m.cause]}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-ui">Every action did what it expected.</p>
        )}
      </section>

      <section aria-label="Timeline" className="space-y-1.5">
        <h3 className="flex items-center gap-1.5 font-semibold">
          <MousePointerClick className="size-4" /> Timeline
        </h3>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {a.steps.map((s) => (
            <li key={s.n} className={cn("bg-card overflow-hidden rounded-lg border text-xs", s.changed === false && "border-warning/50", s.refused && "border-danger/50")}>
              {s.shot ? (
                <button onClick={() => setZoom(s)} className="block w-full" aria-label={`Step ${s.n}: see the screen larger`}>
                  <img src={shotUrl(pid, run.id, s.shot)} alt={`Step ${s.n}, after ${stepTitle(s)}`} loading="lazy" className="bg-muted aspect-4/3 w-full object-cover object-top" />
                </button>
              ) : null}
              <div className="space-y-0.5 p-2 leading-snug">
                <p className="flex items-center gap-1.5">
                  <b>{s.n}.</b> <span className="font-medium">{stepTitle(s)}</span>
                  <span className="text-muted-foreground ml-auto font-mono">{secs(s.ms)}</span>
                </p>
                <p className="text-muted-foreground font-mono">{s.url}{s.changed === false ? " · nothing changed" : ""}</p>
                {s.think && (
                  <>
                    <p><span className="text-muted-foreground">Sees:</span> {s.think.sees}</p>
                    <p><span className="text-muted-foreground">Expects:</span> {s.think.expects}</p>
                    <p><span className="text-muted-foreground">Does:</span> {s.think.intends}</p>
                  </>
                )}
                {s.said && <p>“{s.said}”</p>}
                {s.refused && <p className="text-danger">Refused: {s.refused}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {zoom && (
        <Dialog open onOpenChange={(o) => !o && setZoom(null)}>
          <DialogContent className="sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>
                Step {zoom.n}: {stepTitle(zoom)}
              </DialogTitle>
              <DialogDescription>{zoom.think ? `${zoom.think.sees} Expects: ${zoom.think.expects}` : (zoom.said ?? zoom.url)}</DialogDescription>
            </DialogHeader>
            {zoom.shot && <img src={shotUrl(pid, run.id, zoom.shot)} alt={`The screen after step ${zoom.n}`} className="w-full rounded-md border" />}
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

function stepTitle(s: Step) {
  if (s.tool === "click") return `Click at ${s.args.x},${s.args.y}${s.hit?.name ? ` (“${s.hit.name}”)` : ""}`
  if (s.tool === "type") return `Type “${s.args.text}”`
  if (s.tool === "key") return `Press ${s.args.name}`
  if (s.tool === "scroll") return `Scroll ${s.args.dy ? `${Number(s.args.dy) > 0 ? "down" : "up"} ${Math.abs(Number(s.args.dy))}` : ""}${s.args.dx ? ` sideways ${s.args.dx}` : ""}`
  if (s.tool === "back") return "Back"
  if (s.tool === "done") return "Said it was done"
  if (s.tool === "give_up") return "Gave up"
  return "Looked at the screen"
}
