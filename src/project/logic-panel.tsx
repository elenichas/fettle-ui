/**
 * The logic checks on the Map and User flows canvases (see flow-logic.ts): a toolbar menu with every finding, a chip
 * on each screen, and a section in the screen's panel. Code finds them; Claude's review is optional and labelled.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Check, ChevronDown, CircleX, Info, Loader2, Signpost, Sparkles, TriangleAlert, Undo2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { ScreenGraph } from "./map"
import type { ScreenControls } from "./types"
import { LEVEL_ORDER, LOGIC_CHECKS, aiFindings, byNode, flowLogic, reviewContext, type AiReview, type LogicFinding, type LogicLevel } from "./flow-logic"

const SET_ASIDE = (project: string) => `motioncn:${project}:logic-set-aside`
const read = (k: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "[]")
  } catch {
    return []
  }
}

/**
 * Every logic finding for the project: the code's (map and live screens) and Claude's last review, minus the ones
 * set aside as fine. `live` is keyed by Map node id.
 */
export function useFlowLogic(project: Project, graph: ScreenGraph, live: Record<string, ScreenControls>) {
  const id = project.manifest.id
  const code = useMemo(() => flowLogic(project, graph, live), [project, graph, live])
  const [review, setReview] = useState<AiReview | null>(null)
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null)
  const [running, setRunning] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  useEffect(() => {
    fetch(`/__canvas/flow-review?project=${encodeURIComponent(id)}`)
      .then((r) => r.json())
      .then((d: { available: boolean; review: AiReview | null }) => (setAiAvailable(d.available), setReview(d.review)))
      .catch(() => setAiAvailable(false))
  }, [id])
  const runReview = useCallback(async () => {
    setRunning(true)
    setAiError(null)
    try {
      const r = await fetch("/__canvas/flow-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: id, context: reviewContext(project, graph, live, code) }) })
      const d = (await r.json()) as { review?: AiReview; error?: string }
      if (d.review) setReview(d.review)
      else setAiError(d.error === "claude-cli-missing" ? "Claude Code is not installed here." : (d.error ?? "The review failed."))
    } catch (e) {
      setAiError(String((e as Error).message))
    } finally {
      setRunning(false)
    }
  }, [id, project, graph, live, code])
  const [aside, setAside] = useState<string[]>(() => read(SET_ASIDE(id)))
  const toggleAside = (fid: string) => {
    const next = aside.includes(fid) ? aside.filter((x) => x !== fid) : [...aside, fid]
    setAside(next)
    try {
      localStorage.setItem(SET_ASIDE(id), JSON.stringify(next))
    } catch {
      // not remembered past this visit; it is still set aside now
    }
  }
  const all = useMemo(() => [...code, ...aiFindings(review, graph)], [code, review, graph])
  const open = useMemo(() => all.filter((f) => !aside.includes(f.id)), [all, aside])
  return {
    findings: open,
    setAside: all.filter((f) => aside.includes(f.id)),
    toggleAside,
    byNode: useMemo(() => byNode(open), [open]),
    checked: Object.keys(live).length,
    total: graph.nodes.filter((n) => !n.terminal).length,
    ai: { available: aiAvailable, review, running, error: aiError, run: runReview },
  }
}
export type FlowLogic = ReturnType<typeof useFlowLogic>

const worst = (fs: LogicFinding[]): LogicLevel | null => (fs.length ? fs.reduce((a, b) => (LEVEL_ORDER[b.level] < LEVEL_ORDER[a.level] ? b : a)).level : null)
const TONE: Record<LogicLevel, string> = { issue: "bg-red-500/15 text-red-700", warn: "bg-amber-500/15 text-amber-800", info: "bg-sky-500/10 text-sky-800" }
const ICON: Record<LogicLevel, typeof CircleX> = { issue: CircleX, warn: TriangleAlert, info: Info }
const SOURCE: Record<LogicFinding["source"], string> = { map: "From the map", screen: "On the live screen", ai: "AI suggestion" }

/** On a screen's frame: how many logic findings it has, coloured by the worst. */
export function LogicChip({ findings }: { findings?: LogicFinding[] }) {
  const w = worst(findings ?? [])
  if (!w || !findings) return null
  const Icon = ICON[w]
  return (
    <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold", TONE[w])} title={findings.map((f) => f.title).join("\n")}>
      <Icon className="size-3" /> {findings.length} logic
    </span>
  )
}

function FindingRow({ f, where, onGo, onAside, asideLabel = "Fine as it is" }: { f: LogicFinding; where?: string; onGo?: () => void; onAside?: () => void; asideLabel?: string }) {
  const Icon = ICON[f.level]
  return (
    <li className="rounded-lg px-2 py-2 hover:bg-zinc-500/5">
      <div className="flex items-start gap-2">
        <Icon className={cn("mt-0.5 size-3.5 shrink-0", f.level === "issue" ? "text-red-600" : f.level === "warn" ? "text-amber-600" : "text-sky-600")} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-snug font-medium">
            {f.title}
            {f.source === "ai" && <span className="ml-1.5 rounded bg-fuchsia-500/10 px-1 py-px align-[1px] text-[11px] font-semibold text-fuchsia-700">AI</span>}
          </p>
          <p className="text-muted-foreground mt-0.5 text-[12px] leading-snug">{f.detail}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px]">
            {where && onGo && (
              <button onClick={onGo} className="font-medium text-sky-700 hover:underline">
                On {where}
              </button>
            )}
            <span className="text-muted-foreground">{f.check === "ai-review" ? SOURCE.ai : `${LOGIC_CHECKS[f.check].label} · ${SOURCE[f.source].toLowerCase()}`}</span>
            {onAside && (
              <button onClick={onAside} className="text-muted-foreground hover:text-foreground ml-auto flex items-center gap-1" title="It is right as it is: hide it on this canvas (remembered in this browser)">
                {asideLabel === "Fine as it is" ? <Check className="size-3" /> : <Undo2 className="size-3" />} {asideLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </li>
  )
}

/** In a screen's panel: its logic findings. */
export function LogicSection({ findings, logic, live }: { findings?: LogicFinding[]; logic: FlowLogic; live: boolean }) {
  const h = "mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase"
  return (
    <section>
      <h3 className={h}>Logic · can the user get on and back</h3>
      {findings?.length ? (
        <ul className="-mx-2 space-y-0.5">
          {findings.map((f) => <FindingRow key={f.id} f={f} onAside={() => logic.toggleAside(f.id)} />)}
        </ul>
      ) : (
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-emerald-700">
          <Check className="size-3.5" /> {live ? "No logic problems found." : "Nothing found on the map. The live checks run once the screen has loaded."}
        </p>
      )}
    </section>
  )
}

/** The toolbar button and its menu: every finding, the optional AI review, and what is checked. */
export function LogicMenu({ logic, graph, onGo, hint }: { logic: FlowLogic; graph: ScreenGraph; onGo: (node: string) => void; hint: string }) {
  const [open, setOpen] = useState(false)
  const [showAside, setShowAside] = useState(false)
  const [showHow, setShowHow] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open])
  const { findings, checked, total, ai } = logic
  const code = findings.filter((f) => f.source !== "ai")
  const fromAi = findings.filter((f) => f.source === "ai")
  const w = worst(code)
  const title = (id?: string) => graph.nodes.find((n) => n.id === id)?.title
  const go = (id?: string) => id && (() => (setOpen(false), onGo(id)))
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="hover:bg-accent flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium" title="Logic checks: can the user get where they want, and back">
        <Signpost className="size-4" /> Logic
        <span className={cn("rounded-full px-1.5 text-[12px] font-semibold tabular-nums", w ? TONE[w] : "bg-emerald-500/15 text-emerald-700")}>{code.length}</span>
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full left-0 z-20 mt-2 flex max-h-[75vh] w-[min(36rem,calc(100vw-24px))] flex-col rounded-xl border whitespace-normal shadow-lg">
          <div className="border-b p-3">
            <p className="text-sm font-semibold">{code.length ? `${code.length} logic problem${code.length > 1 ? "s" : ""} to look at` : "No logic problems found"}</p>
            <p className="text-muted-foreground mt-0.5 text-xs leading-snug">
              Whether the user can get where they want and back, not how screens look. Found by code, no AI: the map's arrows, and what {checked} of {total} screens offer when they run. {checked < total && hint}
            </p>
          </div>
          <div className="flex-1 overflow-y-auto p-1.5">
            {!!code.length && (
              <ul className="space-y-0.5">
                {code.map((f) => <FindingRow key={f.id} f={f} where={title(f.node)} onGo={go(f.node) || undefined} onAside={() => logic.toggleAside(f.id)} />)}
              </ul>
            )}
            <div className="m-1.5 mt-3 rounded-lg border border-fuchsia-200 bg-fuchsia-50/50 p-2.5 dark:border-fuchsia-900 dark:bg-fuchsia-950/20">
              <div className="flex items-start gap-2">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-fuchsia-600" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold">Ask AI what code cannot judge</p>
                  <p className="text-muted-foreground mt-0.5 text-[12px] leading-snug">
                    Claude reads the flows' goals, what each checked screen offers and the findings above, and suggests missing steps and actions (a review before paying, a way to edit or undo). It can read the repo, changes nothing, and usually takes under a minute. Its suggestions are labelled AI.
                  </p>
                  {ai.available === false ? (
                    <p className="text-muted-foreground mt-1.5 text-[12px]">Claude Code is not installed here. The code checks above work without it.</p>
                  ) : (
                    <button onClick={() => void ai.run()} disabled={ai.running || ai.available === null} className="mt-2 flex h-7 items-center gap-1.5 rounded-md bg-fuchsia-600 px-2.5 text-[12px] font-medium text-white hover:bg-fuchsia-700 disabled:opacity-60">
                      {ai.running ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                      {ai.running ? "Claude is reviewing the flows…" : ai.review ? "Review again with AI" : "Review the flows with AI"}
                    </button>
                  )}
                  {ai.error && <p className="mt-1.5 text-[12px] text-red-600">{ai.error}</p>}
                  {ai.review && <p className="text-muted-foreground mt-1.5 text-[12px]">Last review {new Date(ai.review.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}: {ai.review.findings.length} suggestion{ai.review.findings.length === 1 ? "" : "s"}.</p>}
                </div>
              </div>
              {!!fromAi.length && (
                <ul className="mt-2 space-y-0.5">
                  {fromAi.map((f) => <FindingRow key={f.id} f={f} where={title(f.node)} onGo={go(f.node) || undefined} onAside={() => logic.toggleAside(f.id)} />)}
                </ul>
              )}
            </div>
            {!!logic.setAside.length && (
              <div className="m-1.5">
                <button onClick={() => setShowAside((s) => !s)} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-[12px] font-medium">
                  <ChevronDown className={cn("size-3.5 transition-transform", !showAside && "-rotate-90")} /> {logic.setAside.length} set aside as fine
                </button>
                {showAside && (
                  <ul className="mt-1 space-y-0.5 opacity-70">
                    {logic.setAside.map((f) => <FindingRow key={f.id} f={f} where={title(f.node)} onAside={() => logic.toggleAside(f.id)} asideLabel="Show again" />)}
                  </ul>
                )}
              </div>
            )}
            <div className="m-1.5">
              <button onClick={() => setShowHow((s) => !s)} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-[12px] font-medium">
                <ChevronDown className={cn("size-3.5 transition-transform", !showHow && "-rotate-90")} /> What is checked, and how
              </button>
              {showHow && (
                <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12px] leading-snug">
                  {Object.values(LOGIC_CHECKS).map((c) => (
                    <div key={c.label} className="contents">
                      <dt className="font-medium">{c.label}</dt>
                      <dd className="text-muted-foreground">
                        {c.how} <span className="italic">{c.source === "map" ? "From the map." : "From the live screens."}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
