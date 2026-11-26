/**
 * The logic checks on the Map and User flows canvases (see flow-logic.ts): a toolbar menu with every finding, a chip
 * on each screen, and a section in the screen's panel. Code finds them; Claude's review is optional and labelled.
 */
import { useCallback, useEffect, useMemo, useState } from "react"
import { Check, CheckCheck, ChevronDown, CircleX, Info, Loader2, Signpost, Sparkles, TriangleAlert, Undo2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { ScreenGraph } from "../map/map"
import type { ScreenControls } from "../../model/types"
import { LEVEL_ORDER, LOGIC_CHECKS, aiFindings, byNode, flowLogic, reviewContext, type AiReview, type LogicFinding, type LogicLevel } from "./flow-logic"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useStored } from "../../model/store"
import { SETTLE_HINT, SETTLE_LABEL, fromBrowser, settle, type LogicSettled } from "./logic-settle"
import type { SettleReason, Settled } from "../../model/finding"
import { storageKey } from "@/lib/storage"
import { RULES } from "../../model/rules"
import type { FindingFixBy } from "../../model/finding"

const FIX_LABEL: Record<FindingFixBy, string> = { autofix: "Autofix, no AI", ai: "AI fix", hand: "Fixed by hand", none: "Nothing to fix" }
/** Who fixes a check's findings, from the rule registry. */
const fixByOf = (check: string) => RULES.find((r) => r.id === `fettle/journey-${check}`)?.fixBy

/** Where "Fine as it is" was kept, in this browser only, before Settled (moved into the project once). */
const SET_ASIDE = (project: string) => storageKey(project, "logic-set-aside")

/**
 * Every logic finding for the project: the code's (map and live screens) and Claude's last review, minus the ones
 * settled (saved with the project). `live` is keyed by Map node id.
 */
/**
 * What a fix made on the canvas says about a finding (Journeys): cleared (its fix replayed clean, so it is not open),
 * or still open with a note (drafted, waiting for a replay; the replay failed).
 */
export type FixState = { state: "cleared" | "drafted" | "failed"; note: string }

export function useFlowLogic(project: Project, graph: ScreenGraph, live: Record<string, ScreenControls>, fixState?: (id: string) => FixState | undefined, extra?: LogicFinding[]) {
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
  const [settled, setSettled, loaded] = useStored<LogicSettled>(id, "logic-settled", {})
  // once: what "Fine as it is" kept in this browser moves into the project
  useEffect(() => {
    if (!loaded) return
    try {
      const moved = fromBrowser(localStorage.getItem(SET_ASIDE(id)), new Date().toISOString())
      if (Object.keys(moved).length) setSettled((s) => ({ ...moved, ...s }))
      localStorage.removeItem(SET_ASIDE(id))
    } catch {
      // nothing in this browser, or it cannot be read
    }
  }, [loaded, id, setSettled])
  const settleOne = useCallback((fid: string, s: Omit<Settled, "at"> | null) => setSettled((all) => settle(all, fid, s, new Date().toISOString())), [setSettled])
  const all = useMemo(() => [...code, ...(extra ?? []), ...aiFindings(review, graph)], [code, extra, review, graph])
  const open = useMemo(() => all.filter((f) => !settled[f.id] && fixState?.(f.id)?.state !== "cleared"), [all, settled, fixState])
  return {
    findings: open,
    settled: all.filter((f) => settled[f.id]).map((f) => ({ f, s: settled[f.id] })),
    settle: settleOne,
    /** Fixed on the canvas, and the replay passed: cleared until the fix is sent. */
    cleared: all.filter((f) => !settled[f.id] && fixState?.(f.id)?.state === "cleared"),
    byNode: useMemo(() => byNode(open), [open]),
    checked: Object.keys(live).length,
    total: graph.nodes.filter((n) => !n.terminal).length,
    ai: { available: aiAvailable, review, running, error: aiError, run: runReview },
  }
}
export type FlowLogic = ReturnType<typeof useFlowLogic>

const worst = (fs: LogicFinding[]): LogicLevel | null => (fs.length ? fs.reduce((a, b) => (LEVEL_ORDER[b.level] < LEVEL_ORDER[a.level] ? b : a)).level : null)
const TONE: Record<LogicLevel, "danger" | "warning" | "info"> = { issue: "danger", warn: "warning", info: "info" }
const ICON: Record<LogicLevel, typeof CircleX> = { issue: CircleX, warn: TriangleAlert, info: Info }
const SOURCE: Record<LogicFinding["source"], string> = { map: "From the map", screen: "On the live screen", ai: "AI suggestion" }

/** On a screen's frame: how many logic findings it has, coloured by the worst. */
export function LogicChip({ findings }: { findings?: LogicFinding[] }) {
  const w = worst(findings ?? [])
  if (!w || !findings) return null
  const Icon = ICON[w]
  return (
    <Badge variant={TONE[w]} title={findings.map((f) => f.title).join("\n")}>
      <Icon /> {findings.length} logic
    </Badge>
  )
}

/** Settle a finding: why it is set aside. The same three reasons everywhere. */
function SettleMenu({ onSettle }: { onSettle: (r: SettleReason) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="quiet" size="inline" title="Set it aside, with a reason. Saved with the project, for everyone.">
          <CheckCheck className="size-3" /> Settle
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(Object.keys(SETTLE_LABEL) as SettleReason[]).map((r) => (
          <DropdownMenuItem key={r} onSelect={() => onSettle(r)} title={SETTLE_HINT[r]}>
            {SETTLE_LABEL[r]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function FindingRow({ f, where, onGo, onSettle, settled, onReopen, extra, dense }: { f: LogicFinding; where?: string; onGo?: () => void; onSettle?: (r: SettleReason) => void; settled?: Settled; onReopen?: () => void; extra?: React.ReactNode; dense?: boolean }) {
  const Icon = ICON[f.level]
  // dense: the title alone, opened for the detail and what can be done
  const [open, setOpen] = useState(!dense)
  if (dense && !open)
    return (
      <li>
        <button type="button" onClick={() => setOpen(true)} aria-expanded={false} className="hover:bg-accent flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left">
          <Icon className={cn("mt-0.5 size-3.5 shrink-0", f.level === "issue" ? "text-danger" : f.level === "warn" ? "text-warning" : "text-info")} />
          <span className="text-ui min-w-0 flex-1 leading-snug">{f.title}</span>
          <ChevronDown className="text-muted-foreground mt-0.5 size-3.5 shrink-0" aria-hidden />
        </button>
      </li>
    )
  return (
    <li className="hover:bg-accent rounded-lg px-2 py-2">
      <div className="flex items-start gap-2">
        <Icon className={cn("mt-0.5 size-3.5 shrink-0", f.level === "issue" ? "text-danger" : f.level === "warn" ? "text-warning" : "text-info")} />
        <div className="min-w-0 flex-1">
          <p className="text-ui leading-snug font-medium">
            {dense ? (
              <button type="button" onClick={() => setOpen(false)} aria-expanded className="text-left">
                {f.title}
              </button>
            ) : (
              f.title
            )}
            {f.source === "ai" && (
              <span className="ml-1.5 inline-flex align-middle">
                <Badge variant="brand">AI</Badge>
              </span>
            )}
          </p>
          <p className="text-muted-foreground mt-0.5 text-xs leading-snug">{f.detail}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
            {where && onGo && (
              <Button variant="link" size="inline" onClick={onGo}>
                On {where}
              </Button>
            )}
            <span className="text-muted-foreground">{f.check === "ai-review" ? SOURCE.ai : `${LOGIC_CHECKS[f.check].label} · ${SOURCE[f.source].toLowerCase()}`}</span>
            {settled && <span className="text-muted-foreground">Settled: {SETTLE_LABEL[settled.reason].toLowerCase()}</span>}
            <span className="ml-auto flex items-center gap-2">
              {extra}
              {onSettle && <SettleMenu onSettle={onSettle} />}
              {onReopen && (
                <Button variant="quiet" size="inline" onClick={onReopen} title="Open it again">
                  <Undo2 className="size-3" /> Open again
                </Button>
              )}
            </span>
          </div>
        </div>
      </div>
    </li>
  )
}

/** In a screen's panel: its logic findings. */
/** What can be done about a finding besides settling it (Journeys: fix it, by rule or with AI). */
export type FindingActions = (f: LogicFinding) => React.ReactNode

/** `dense`: each finding is its title, opened for the rest (the journey card). */
export function LogicSection({ findings, logic, live, actions, dense }: { findings?: LogicFinding[]; logic: FlowLogic; live: boolean; actions?: FindingActions; dense?: boolean }) {
  return (
    <section>
      <h3 className="text-muted-foreground mb-1 text-2xs font-semibold tracking-wider uppercase">Issues{findings?.length ? ` · ${findings.length}` : ""}</h3>
      {findings?.length ? (
        <ul className="-mx-2 space-y-0.5">
          {findings.map((f) => <FindingRow key={f.id} f={f} dense={dense} onSettle={(reason) => logic.settle(f.id, { reason })} extra={actions?.(f)} />)}
        </ul>
      ) : (
        <p className="text-success flex items-center gap-1.5 text-ui font-medium">
          <Check className="size-3.5" /> {live ? "No logic problems found." : "Nothing found on the map. The live checks run once the screen has loaded."}
        </p>
      )}
    </section>
  )
}

/** A section of the menu that opens and closes. */
function Fold({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="m-1.5">
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="quiet" size="inline">
            <ChevronDown className="size-3.5 -rotate-90 transition-transform in-data-[state=open]:rotate-0" /> {label}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>{children}</CollapsibleContent>
      </Collapsible>
    </div>
  )
}

/** The toolbar button and its menu: every finding, the optional AI review, and what is checked. */
export function LogicMenu({ logic, graph, onGo, hint, actions }: { logic: FlowLogic; graph: ScreenGraph; onGo: (node: string) => void; hint: string; actions?: FindingActions }) {
  const [open, setOpen] = useState(false)
  const { findings, checked, total, ai } = logic
  const code = findings.filter((f) => f.source !== "ai")
  const fromAi = findings.filter((f) => f.source === "ai")
  const w = worst(code)
  const title = (id?: string) => graph.nodes.find((n) => n.id === id)?.title
  const go = (id?: string) => id && (() => (setOpen(false), onGo(id)))
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="toolbar" title="Logic checks: can the user get where they want, and back">
          <Signpost /> Logic
          <Badge variant={w ? TONE[w] : "success"}>{code.length}</Badge>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex max-h-below-toolbar w-144 max-w-viewport flex-col p-0 whitespace-normal">
        <div className="border-b p-3">
          <p className="text-sm font-semibold">{code.length ? `${code.length} logic problem${code.length > 1 ? "s" : ""} to look at` : "No logic problems found"}</p>
          <p className="text-muted-foreground mt-0.5 text-xs leading-snug">
            Whether the user can get where they want and back, not how screens look. Found by code, no AI: the map's arrows, and what {checked} of {total} screens offer when they run. {checked < total && hint}
          </p>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5">
          {!!code.length && (
            <ul className="space-y-0.5">
              {code.map((f) => <FindingRow key={f.id} f={f} where={title(f.node)} onGo={go(f.node) || undefined} onSettle={(reason) => logic.settle(f.id, { reason })} extra={actions?.(f)} />)}
            </ul>
          )}
          <div className="border-primary/20 bg-primary/5 m-1.5 mt-3 rounded-lg border p-2.5">
            <div className="flex items-start gap-2">
              <Sparkles className="text-primary mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-ui font-semibold">Ask AI what code cannot judge</p>
                <p className="text-muted-foreground mt-0.5 text-xs leading-snug">
                  Claude reads the flows' goals, what each checked screen offers and the findings above, and suggests missing steps and actions (a review before paying, a way to edit or undo). It can read the repo, changes nothing, and usually takes under a minute. Its suggestions are labelled AI.
                </p>
                {ai.available === false ? (
                  <p className="text-muted-foreground mt-1.5 text-xs">Claude Code is not installed here. The code checks above work without it.</p>
                ) : (
                  <div className="mt-2">
                    <Button size="compact" onClick={() => void ai.run()} disabled={ai.running || ai.available === null}>
                      {ai.running ? <Loader2 className="animate-spin" /> : <Sparkles />}
                      {ai.running ? "Claude is reviewing the flows…" : ai.review ? "Review again with AI" : "Review the flows with AI"}
                    </Button>
                  </div>
                )}
                {ai.error && <p className="text-danger mt-1.5 text-xs">{ai.error}</p>}
                {ai.review && <p className="text-muted-foreground mt-1.5 text-xs">Last review {new Date(ai.review.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}: {ai.review.findings.length} suggestion{ai.review.findings.length === 1 ? "" : "s"}.</p>}
              </div>
            </div>
            {!!fromAi.length && (
              <ul className="mt-2 space-y-0.5">
                {fromAi.map((f) => <FindingRow key={f.id} f={f} where={title(f.node)} onGo={go(f.node) || undefined} onSettle={(reason) => logic.settle(f.id, { reason })} />)}
              </ul>
            )}
          </div>
          {!!logic.cleared.length && (
            <Fold label={`${logic.cleared.length} fixed on the canvas, replay passed`}>
              <ul className="mt-1 space-y-0.5 opacity-70">
                {logic.cleared.map((f) => <FindingRow key={f.id} f={f} where={title(f.node)} extra={actions?.(f)} />)}
              </ul>
            </Fold>
          )}
          {!!logic.settled.length && (
            <Fold label={`${logic.settled.length} settled`}>
              <ul className="mt-1 space-y-0.5 opacity-70">
                {logic.settled.map(({ f, s }) => <FindingRow key={f.id} f={f} where={title(f.node)} settled={s} onReopen={() => logic.settle(f.id, null)} />)}
              </ul>
            </Fold>
          )}
          <Fold label="What is checked, and how">
            <dl className="mt-1.5 space-y-1.5 text-xs leading-snug">
              {Object.entries(LOGIC_CHECKS).map(([id, c]) => (
                <div key={c.label}>
                  <dt className="font-medium">{c.label}</dt>
                  <dd className="text-muted-foreground">
                    {c.how} <span className="italic">{c.source === "map" ? "From the map." : "From the live screens."}</span>
                    {fixByOf(id) && <span> Fix: {FIX_LABEL[fixByOf(id)!]}.</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </Fold>
        </div>
      </PopoverContent>
    </Popover>
  )
}
