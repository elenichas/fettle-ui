/**
 * Experience checks on the journey, beside the logic checks (flow-logic.ts): code and live, no AI.
 *   - Missing states: a step that fetches or submits, with no loading, empty or error state in its code. (Not the
 *     component's own missing-state note, which is a design finding on the component: this is the step in the journey.)
 *   - No feedback: a press that changed nothing the user can see, when Play pressed it.
 *   - Inconsistent steps: a flow's main button says different things on different steps (Continue, then Next).
 *   - No progress: a flow with three or more form steps and no step or progress indicator on them.
 *   - Unreached screens: pages of the app no flow reaches.
 *   - Friction: presses and fields to fill per flow; a flow far longer than the others is a warning.
 */
import type { Project } from "@/projects"
import { screenKey, type Flow } from "./flows"
import type { LogicFinding } from "./flow-logic"
import type { ScreenGraph } from "../map/map"
import type { ScreenControls } from "../../model/types"
import type { StateSignals } from "./state-signals"

export type ExperienceCheck = "missing-states" | "no-feedback" | "inconsistent-steps" | "no-progress" | "unreached" | "friction"

export const EXPERIENCE_CHECKS: Record<ExperienceCheck, { label: string; how: string; source: "map" | "screen" }> = {
  "missing-states": { label: "Missing states", how: "A step whose code fetches or submits, with no loading, empty or error state in it: the user waits, or meets a failure, with nothing on screen to say so.", source: "map" },
  "no-feedback": { label: "No feedback", how: "A press that changed nothing the user can see when Play pressed it: no new screen, no dialog, no message.", source: "screen" },
  "inconsistent-steps": { label: "Inconsistent steps", how: "A flow's main button says different things on different steps (Continue on one, Next on the next).", source: "map" },
  "no-progress": { label: "No progress", how: "A flow with three or more form steps and no step or progress indicator on them (Step 2 of 4, a progress bar).", source: "screen" },
  unreached: { label: "Unreached screens", how: "A page of the app (one of its routes) that no flow reaches: nothing on the canvas plays or checks it.", source: "map" },
  friction: { label: "Friction", how: "Presses and fields to fill in each flow, compared across flows: one far longer than the others is a warning.", source: "map" },
}

/* ───────────── missing states: what a screen's code does ───────────── */

/** Steps whose screen fetches or submits with a state missing. `signals` is by repo file. */
export function missingStates(project: Project, graph: ScreenGraph, signals: Record<string, StateSignals>): LogicFinding[] {
  const out: LogicFinding[] = []
  for (const n of graph.nodes) {
    if (n.terminal || !n.component) continue
    const file = project.scan.components.find((c) => c.name === n.component)?.file
    const s = file ? signals[file] : undefined
    if (!s || (!s.fetches && !s.submits)) continue
    const missing = [!s.loading && "loading", s.fetches && !s.empty && "empty", !s.error && "error"].filter((x): x is string => !!x)
    if (!missing.length) continue
    const does = s.fetches && s.submits ? "fetches and submits" : s.fetches ? "fetches data" : "submits"
    out.push({ id: `missing-states:${n.id}`, check: "missing-states", level: "warn", node: n.id, source: "map", title: `No ${missing.join(", ")} state`, detail: `${n.title} ${does} (${file}), but its code has no ${missing.join(" or ")} state: while it waits, finds nothing or fails, the user sees nothing to say so.` })
  }
  return out
}

/* ───────────── no feedback: what Play saw ───────────── */

/** What Play saw at a step: each press and what it changed (play.ts › StepResult, kept small here). */
export type PlayedStep = { index: number; ok: boolean; presses: Array<{ step: string; change: { kind: string } }>; broken?: { why: string; step?: string } }

export function noFeedback(flow: Flow, graph: ScreenGraph, played: PlayedStep[]): LogicFinding[] {
  const out: LogicFinding[] = []
  for (const r of played) {
    const s = flow.screens[r.index]
    // the press before this step's screen: it is on the screen the user was on
    const on = graph.byScreen[screenKey(flow.id, flow.screens[Math.max(0, r.index - 1)].id)]
    const silent = r.presses.filter((p) => p.change.kind === "none").map((p) => p.step)
    if (r.broken?.why === "no-change" && r.broken.step) silent.push(r.broken.step)
    for (const step of new Set(silent))
      out.push({ id: `no-feedback:${on}:${step}`, check: "no-feedback", level: r.broken ? "issue" : "warn", node: on, source: "screen", title: `Pressing “${step.replace(/^tab:/, "")}” shows nothing`, detail: `When Play pressed “${step}” in ${flow.title} (on the way to ${s.title}), nothing on screen changed: no new screen, no dialog, no message. The user cannot tell it worked.` })
  }
  return out
}

/* ───────────── inconsistent steps, no progress ───────────── */

/** A flow's main button: the press that moves a wizard on. */
const ADVANCE = /^(continue|next|next step|proceed|go on|forward|save and continue)$/i
const strip = (s: string) => s.replace(/^(tab|maybe|see):/, "")

/** The press that moves each step on (the last press of the step), where it is a wizard's main button. */
function advances(flow: Flow): Array<{ index: number; name: string }> {
  return flow.screens.flatMap((s, i) => {
    if (!i) return []
    const last = strip(s.drive[s.drive.length - 1] ?? "")
    return ADVANCE.test(last) ? [{ index: i, name: last }] : []
  })
}

export function inconsistentSteps(flow: Flow, graph: ScreenGraph): LogicFinding[] {
  const a = advances(flow)
  const names = [...new Set(a.map((x) => x.name))]
  if (names.length < 2) return []
  // each name once per step that presses it, on the screen it is pressed on
  const nodes = a.map((x) => graph.byScreen[screenKey(flow.id, flow.screens[x.index - 1].id)])
  return [{ id: `inconsistent-steps:${flow.id}`, check: "inconsistent-steps", level: "warn", node: nodes[nodes.length - 1], flow: flow.id, source: "map", title: `The main button changes name: ${names.map((n) => `“${n}”`).join(", ")}`, detail: `In ${flow.title}, ${a.map((x) => `step ${x.index} says “${x.name}”`).join(", ")}. A wizard's main button should say the same on every step, in the same place.`, labels: { said: a.map((x) => x.name), nodes: [...new Set(nodes)] } }]
}

export function noProgress(flow: Flow, graph: ScreenGraph, live: Record<string, ScreenControls>): LogicFinding[] {
  const steps = flow.screens.map((s) => graph.byScreen[screenKey(flow.id, s.id)])
  const forms = steps.filter((n) => (live[n]?.fields ?? 0) > 0)
  if (new Set(forms).size < 3) return []
  if (forms.some((n) => live[n]?.progress)) return []
  return [{ id: `no-progress:${flow.id}`, check: "no-progress", level: "warn", node: forms[0], flow: flow.id, source: "screen", title: `${new Set(forms).size} form steps, no progress shown`, detail: `${flow.title} asks the user to fill in ${new Set(forms).size} screens in a row, and none of them says how far along they are (Step 2 of 4, a progress bar). People give up on forms that seem endless.` }]
}

/* ───────────── unreached screens ───────────── */

export function unreached(project: Project): LogicFinding[] {
  const reached = new Set(project.flows.flatMap((f) => f.screens.map((s) => s.component)).filter(Boolean))
  const bases = new Set(project.flows.flatMap((f) => f.screens.map((s) => s.base)))
  return (project.setup?.screens ?? [])
    .filter((s) => (s.component ? !reached.has(s.component) : !bases.has(s.id)))
    .map((s) => {
      const name = s.title ?? s.route ?? s.id
      return { id: `unreached:${s.id}`, check: "unreached" as const, level: "info" as const, source: "map" as const, title: `No flow reaches ${name}`, detail: `${name}${s.route ? ` (${s.route})` : ""} is a page of the app, but no flow goes there, so nothing plays or checks it. Record a flow to it (Record, on a screen), or trace one.` }
    })
}

/* ───────────── friction ───────────── */

export type Friction = { flow: string; presses: number; fields: number; steps: number }

/** Presses (not counting waits) and fields to fill, per flow. Fields count once Play or the live screens have seen them. */
export function friction(project: Project, graph: ScreenGraph, live: Record<string, ScreenControls>): Friction[] {
  return project.flows.map((f) => {
    const last = f.screens[f.screens.length - 1]
    const presses = (last?.drive ?? []).filter((d) => !/^(see|maybe):/.test(d)).length
    const fields = f.screens.reduce((n, s) => n + (live[graph.byScreen[screenKey(f.id, s.id)]]?.fields ?? 0), 0)
    return { flow: f.id, presses, fields, steps: f.screens.length }
  })
}

/** A flow far longer than the others: more than twice the median effort, and at least four more. */
export function frictionLogic(project: Project, graph: ScreenGraph, all: Friction[]): LogicFinding[] {
  if (all.length < 3) return []
  const effort = (x: Friction) => x.presses + x.fields
  const sorted = all.map(effort).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  return all
    .filter((x) => effort(x) > median * 2 && effort(x) >= median + 4)
    .map((x) => {
      const f = project.flows.find((y) => y.id === x.flow)!
      return { id: `friction:${x.flow}`, check: "friction" as const, level: "warn" as const, flow: x.flow, node: graph.byScreen[screenKey(f.id, f.screens[0].id)], source: "map" as const, title: `${f.title} takes ${effort(x)} presses and fields`, detail: `${x.presses} presses and ${x.fields} fields to fill, where a flow here usually takes ${median}. Look for steps to merge, fields to drop or fill in for the user, or a shortcut.` }
    })
}

/** Every experience finding for the project, from what is known now. */
export function experienceLogic(project: Project, graph: ScreenGraph, live: Record<string, ScreenControls>, o: { signals: Record<string, StateSignals>; played: Record<string, PlayedStep[]> }): LogicFinding[] {
  return [
    ...missingStates(project, graph, o.signals),
    ...project.flows.flatMap((f) => [...noFeedback(f, graph, o.played[f.id] ?? []), ...inconsistentSteps(f, graph), ...noProgress(f, graph, live)]),
    ...unreached(project),
    ...frictionLogic(project, graph, friction(project, graph, live)),
  ]
}
