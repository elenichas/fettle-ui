/**
 * Journey fixes on the canvas: a Fix button on each finding (Autofix by rule, or AI with the whole flow as context),
 * the ghost each fix draws on the map until it is sent (magenta, dashed: a new arrow, a new step, a new label), and
 * the replay that clears it: the finding is open until Play has played a flow through the fix on the canvas.
 */
import { useCallback, useMemo, useState } from "react"
import { Loader2, Play, Sparkles, Undo2, Wand2 } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { LogicFinding } from "../flows/flow-logic"
import type { FixState, FindingActions } from "../flows/logic-panel"
import type { ScreenGraph } from "../map/map"
import type { Layout } from "../map/map-layout"
import type { Entry, ScreenControls } from "../../model/types"
import { useWorkspace, workspaceApi, type WorkspaceChange } from "../../model/workspace"
import { useStored } from "../../model/store"
import { autofix } from "../../model/draft-api"
import { Button } from "@/components/ui/button"
import { flowContext, journeyFixFor, precedentsFor, sayPrecedent } from "./journey-fix"
import type { Lens } from "./lens"

/** The screens a fix is on: a flow through all of them replays it. */
const ghostNodes = (j: NonNullable<WorkspaceChange["journey"]>) => (j.ghost.kind === "label" ? j.ghost.nodes.slice(0, 1) : [...new Set([j.ghost.from, j.ghost.to])])

/** A replay of a flow through a fix: passed or not, saved with the project (review/journey-replays.json). */
type Replay = { passed: boolean; flow: string; at: string; step?: number }

export function useJourneyFixes(project: Project, graph: ScreenGraph, o: { entries: Record<string, Entry>; live: Record<string, ScreenControls>; replayFlowThrough: (nodes: string[]) => void }) {
  const id = project.manifest.id
  const ws = useWorkspace(id)
  const changes = useMemo(() => ws.changes.filter((c): c is WorkspaceChange & { journey: NonNullable<WorkspaceChange["journey"]> } => !!c.journey), [ws.changes])
  const [replays, setReplays] = useStored<Record<string, Replay>>(id, "journey-replays", {})
  const [busy, setBusy] = useState<string | null>(null)
  const [said, setSaid] = useState<Record<string, string>>({})
  const [started, setStarted] = useState<Set<string>>(new Set())
  const changeOf = useCallback((fid: string) => changes.find((c) => c.journey.finding === fid), [changes])

  const fixState = useCallback(
    (fid: string): FixState | undefined => {
      const c = changeOf(fid)
      if (!c) return undefined
      const r = replays[c.id]
      const flow = (fl?: string) => project.flows.find((f) => f.id === fl)?.title ?? fl
      if (!r) return { state: "drafted", note: "Fixed on the canvas. Play a flow through it to check the fix." }
      return r.passed ? { state: "cleared", note: `Fixed on the canvas; ${flow(r.flow)} replayed clean.` } : { state: "failed", note: `Fixed on the canvas, but ${flow(r.flow)} stopped at step ${(r.step ?? 0) + 1} when replayed.` }
    },
    [changeOf, replays, project.flows],
  )

  /** After a flow played: the fixes on its path have been replayed. */
  const recordReplay = useCallback(
    (flow: string, lens: Lens, passed: boolean, step?: number) => {
      // a flow replays a fix when it goes through all of it (both ends of a new arrow or step; any screen relabelled)
      const on = changes.filter((c) => {
        const g = c.journey.ghost
        return g.kind === "label" ? g.nodes.some((n) => lens.nodes.has(n)) : lens.nodes.has(g.from) && lens.nodes.has(g.to)
      })
      if (!on.length) return
      setReplays((r) => ({ ...r, ...Object.fromEntries(on.map((c) => [c.id, { passed, flow, step, at: new Date().toISOString() }])) }))
    },
    [changes, setReplays],
  )

  const fixByRule = async (f: LogicFinding) => {
    const req = journeyFixFor(f, project, graph)
    if ("notAutofix" in req) return
    setBusy(f.id)
    try {
      const r = await fetch("/__canvas/journey-fix", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: id, ...req }) })
      const d = (await r.json()) as { ok?: boolean; ai?: string; error?: string; detail?: string }
      if (d.ok) {
        setSaid((s) => ({ ...s, [f.id]: `${d.detail}. Replaying…` }))
        await workspaceApi.load(id)
        // the screens reload with the fix: then replay a flow through it
        setTimeout(() => o.replayFlowThrough(ghostNodes(req.journey)), 2500)
      } else setSaid((s) => ({ ...s, [f.id]: d.ai ? `Autofix cannot do this one safely: ${d.ai}` : (d.error ?? "The fix failed.") }))
    } catch (e) {
      setSaid((s) => ({ ...s, [f.id]: (e as Error).message }))
    } finally {
      setBusy(null)
    }
  }

  const fixWithAi = async (f: LogicFinding) => {
    const node = graph.nodes.find((n) => n.id === f.node)
    const entry = node?.component ? o.entries[node.component] : undefined
    if (!entry) return
    setBusy(f.id)
    try {
      // (the draft's key, as every fix names it: a screen's id has a slash in it)
      await autofix.start({ project: id, entry: draftKey(entry.id), title: entry.title, where: entry.where, findings: [`${f.title}. ${f.detail}`], instruction: flowContext(project, graph, f, o.live), attempt: 1 })
      setStarted((s) => new Set(s).add(f.id))
      setSaid((s) => ({ ...s, [f.id]: `Claude is writing the fix in ${entry.title}. It is a draft like any other: it shows here and on the Components canvas when it is ready, and goes with Send to repo.` }))
    } catch (e) {
      setSaid((s) => ({ ...s, [f.id]: (e as Error).message }))
    } finally {
      setBusy(null)
    }
  }

  /** The buttons on a finding; `ai`: whether Claude can be asked here. */
  const actionsFor = (ai: boolean | null): FindingActions => (f) => {
    const c = changeOf(f.id)
    const st = fixState(f.id)
    if (c && st)
      return (
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn("text-xs", st.state === "failed" ? "text-danger" : st.state === "cleared" ? "text-success" : "text-primary")}>{st.note}</span>
          {st.state !== "cleared" && f.node && (
            <Button variant="quiet" size="inline" onClick={() => o.replayFlowThrough(ghostNodes(c.journey))}>
              <Play className="size-3" /> Replay
            </Button>
          )}
          <Button variant="quiet" size="inline" onClick={() => void workspaceApi.undo(id, c.id)} title="Undo this fix on the canvas">
            <Undo2 className="size-3" /> Undo
          </Button>
        </span>
      )
    if (f.source === "ai" && !f.node) return null
    const req = journeyFixFor(f, project, graph)
    // a way back or a confirmation follows how the app does it elsewhere: say which, with AI or without
    const prec = precedentsFor(f, graph, o.live)
    const like = prec?.list.slice(0, 2).map(sayPrecedent).join("; or ")
    const node = graph.nodes.find((n) => n.id === f.node)
    const entry = node?.component ? o.entries[node.component] : undefined
    const note = said[f.id]
    const running = busy === f.id
    return (
      <span className="flex flex-wrap items-center gap-2">
        {note && <span className="text-muted-foreground text-xs">{note}</span>}
        {!("notAutofix" in req) ? (
          <Button variant="outline" size="xs" disabled={running} onClick={() => void fixByRule(f)} title="Fix it by rule, no AI. It shows on the canvas at once, dashed, and goes with Send to repo.">
            {running ? <Loader2 className="animate-spin" /> : <Wand2 />} Autofix
          </Button>
        ) : entry && ai ? (
          // (once Claude is writing it, a second press would start a second fix)
          started.has(f.id) ? null : (
            <>
              {prec && !note && <span className="text-muted-foreground text-xs">{like ? `Made like the app's other ${prec.what === "way back" ? "ways back" : "confirmations"}: ${like}.` : `No screen checked so far shows how this app does a ${prec.what}: Claude looks for one in the code, and changes nothing if there is none.`}</span>}
              <Button variant="outline" size="xs" disabled={running} onClick={() => void fixWithAi(f)} title={`${req.notAutofix} Claude gets every flow through this screen, in order, with the code each step cites.`}>
                {running ? <Loader2 className="animate-spin" /> : <Sparkles />} Fix with AI
              </Button>
            </>
          )
        ) : prec && !note ? (
          // no AI: the same examples, to fix it by hand
          <span className="text-muted-foreground text-xs">{like ? `To fix it by hand, do it the way the app does elsewhere: ${like}.` : `Fix it by hand, the way the app does a ${prec.what} on its other screens (none checked so far shows one).`}</span>
        ) : ai && !note ? (
          // nothing to press: say why, so a finding without a button is not a mystery
          <span className="text-muted-foreground text-xs">{f.node ? "This step is not drawn by a component Fettle has on its canvas, so there is no code here to fix. Fix it in the component the step's screen uses." : "This finding is about the flow as a whole, not one screen, so there is no one component to fix."}</span>
        ) : null}
      </span>
    )
  }
  return { changes, fixState, recordReplay, actionsFor }
}

/** The fixes made on the canvas, drawn on the map until they are sent: dashed, in the canvas's own colour. */
export function Ghosts({ changes, laid, keyOf }: { changes: Array<WorkspaceChange & { journey: NonNullable<WorkspaceChange["journey"]> }>; laid: Layout; keyOf: (node: string) => string | undefined }) {
  const box = (n: string) => {
    const k = keyOf(n)
    return k ? laid.boxes[k] : undefined
  }
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height="100%" aria-hidden>
        {changes.map((c) => {
          const g = c.journey.ghost
          if (g.kind === "label") return null
          const a = box(g.from)
          const b = box(g.to)
          if (!a || !b) return null
          if (g.kind === "arrow") {
            // a way back: a loop above both screens, from the one fixed to the one before
            const p = { x: a.x + a.w * 0.4, y: a.y }
            const q = { x: b.x + b.w * 0.6, y: b.y }
            const top = Math.min(p.y, q.y) - 220
            return <path key={c.id} d={`M${p.x},${p.y} C${p.x},${top} ${q.x},${top} ${q.x},${q.y}`} fill="none" stroke="var(--primary)" strokeWidth="6" strokeDasharray="18 14" />
          }
          const m = { x: (a.x + a.w + b.x) / 2, y: (a.y + b.y + a.h) / 2 - 60 }
          return <path key={c.id} d={`M${a.x + a.w},${a.y + a.h * 0.5} L${m.x - 140},${m.y + 60} M${m.x + 140},${m.y + 60} L${b.x},${b.y + b.h * 0.5}`} fill="none" stroke="var(--primary)" strokeWidth="6" strokeDasharray="18 14" />
        })}
      </svg>
      {changes.map((c) => {
        const g = c.journey.ghost
        if (g.kind === "label")
          return g.nodes.map((n) => {
            const b = box(n)
            return b ? <GhostTag key={`${c.id}:${n}`} x={b.x} y={b.y + b.h + 40} text={`${g.from.map((x) => `“${x}”`).join(", ")} → “${g.to}”`} /> : null
          })
        const a = box(g.from)
        const b = box(g.to)
        if (!a || !b) return null
        if (g.kind === "arrow") return <GhostTag key={c.id} x={(a.x + b.x + a.w) / 2 - 120} y={Math.min(a.y, b.y) - 280} text={`New: ${g.label}`} />
        return <GhostTag key={c.id} x={(a.x + a.w + b.x) / 2 - 140} y={(a.y + b.y + a.h) / 2 - 60} text={`New step: ${g.label}`} box />
      })}
    </>
  )
}

function GhostTag({ x, y, text, box }: { x: number; y: number; text: string; box?: boolean }) {
  return (
    <div className={cn("text-primary border-primary bg-background/90 pointer-events-none absolute rounded-xl border-4 border-dashed px-5 py-3 text-3xl font-semibold", box && "grid h-30 w-70 place-items-center text-center")} style={{ left: x, top: y }}>
      {text}
    </div>
  )
}
