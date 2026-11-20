/**
 * What a study run says, worked out from its log with no AI: each agent's path against the traced best path, where it
 * hesitated, what it misread, whether a problem looks like the agent's or the interface's (a guess, and labelled so),
 * and the problems two or more agents hit, which become findings (group logic, source study).
 */
import type { FindingSeverity } from "../../model/finding.ts"
import type { Flow } from "../flows/flows.ts"
import { type AgentRun, type Step, type StudyRun, ACTIONS, agentLabel } from "./run.ts"
import { pathMatches } from "./scenario.ts"

/* ───────────── Paths ───────────── */

/** The addresses an agent was on, in order, each once in a row. */
export function visited(a: AgentRun, start: string): string[] {
  const out = [start]
  for (const s of a.steps) if (s.url && s.url !== out[out.length - 1]) out.push(s.url)
  return out.map((u) => u.split("#")[0])
}

export type BestStep = { title: string; action?: string; path: string | null; /** presses from the flow's start to this screen */ presses: number }
type ScreenRoute = { id: string; route?: string; component?: string }

/** The traced flow as the best path: each screen, the action that leads to it, and its address when known. */
export function bestPath(flow: Flow | undefined, screens: ScreenRoute[]): BestStep[] {
  if (!flow) return []
  return flow.screens.map((s) => {
    const own = s.component ? screens.find((x) => x.component === s.component && x.route) : undefined
    const path = own?.route ?? screens.find((x) => x.id === s.base)?.route ?? null
    return { title: s.title, action: s.action, path, presses: s.drive.length }
  })
}

/** How the agent's path compares: the actions the best path takes, and how many more the agent took. */
export function compare(a: AgentRun, best: BestStep[]) {
  // the presses the traced flow makes (a screen's drive), or one per step when it does not say
  const presses = best.length ? best[best.length - 1].presses - best[0].presses : 0
  const ideal = presses > 0 ? presses : Math.max(0, best.length - 1)
  // addresses the best path never goes to: detours
  const bestPaths = best.map((b) => b.path).filter((p): p is string => !!p)
  const detours = [...new Set(a.steps.map((s) => s.url.split(/[?#]/)[0]))].filter((u) => bestPaths.length && !bestPaths.some((p) => pathMatches(p, u)))
  return { ideal, taken: a.actions, extra: ideal ? Math.max(0, a.actions - ideal) : 0, detours }
}

/* ───────────── Hesitations and misreads ───────────── */

export type Cause = "agent" | "interface" | "unclear"
export const CAUSE_LABEL: Record<Cause, string> = {
  agent: "Guess: the agent could not operate it",
  interface: "Guess: the interface was unclear",
  unclear: "Guess: can't tell whether the agent or the interface",
}

export type Hesitation = {
  agent: string
  step: number
  kind: "repeat" | "reversed" | "no-change" | "refused" | "long-note"
  url: string
  /** What it was about: the control's name, or the action. */
  target: string
  detail: string
  cause: Cause
  why: string
}
export const HESITATION_LABEL: Record<Hesitation["kind"], string> = {
  repeat: "Tried the same thing again",
  reversed: "Went back on what it just did",
  "no-change": "Nothing happened",
  refused: "Its action was refused",
  "long-note": "Thought about it for a long time",
}

const isAction = (s: Step) => ACTIONS.includes(s.tool)
const near = (a: Step, b: Step, px: number) => a.tool === "click" && b.tool === "click" && Math.hypot(Number(a.args.x) - Number(b.args.x), Number(a.args.y) - Number(b.args.y)) <= px
const words = (s?: Step) => (s?.think ? `${s.think.sees} ${s.think.expects} ${s.think.intends}` : (s?.said ?? "")).toLowerCase()
const noteLength = (s: Step) => (s.think ? s.think.sees.length + s.think.expects.length + s.think.intends.length : 0)

const OPERATE = /\b(miss(ed)?|slightly (off|above|below|left|right)|a (bit|little) (higher|lower|left|right|more)|imprecise|precise(ly)?|coordinates?|exact (spot|point)|hard to hit|tiny|too small to (click|tap|hit))\b/
const UNCLEAR = /\b(unclear|not sure|unsure|confus\w*|can'?t find|cannot find|could not find|couldn'?t find|where (is|are|do|can)|which one|ambiguous|disabled|greyed|grayed|nothing happen\w*|didn'?t (do|work|respond|change)|did not (do|work|respond|change)|unexpected\w*|surpris\w*|odd|strange|misleading|hidden|no (feedback|confirmation)|without (feedback|confirmation))\b/

/** Was it the agent's hand or the screen? A guess from what was under the click and the agent's own words. */
export function causeOf(a: AgentRun, s: Step): { cause: Cause; why: string } {
  const text = `${words(s)} ${words(a.steps[a.steps.indexOf(s) + 1])}`
  if (s.tool === "click" && s.hit && /^(canvas|svg|path|img|video)$/.test(s.hit.tag)) return { cause: "agent", why: `The click was on a ${s.hit.tag} element, which agents aim at poorly.` }
  if (s.tool === "click" && s.hit && !s.hit.interactive && !s.changed) {
    // a later click close by that did something: the control was there, the click missed it
    // (a step's url is where it ended up: the later click started where this one stayed)
    const later = a.steps.find((t, j) => j > a.steps.indexOf(s) && near(s, t, 48) && t.changed && a.steps[j - 1].url === s.url)
    if (later) return { cause: "agent", why: `The click landed beside the control (on a ${s.hit.tag}); a click ${Math.round(Math.hypot(Number(s.args.x) - Number(later.args.x), Number(s.args.y) - Number(later.args.y)))}px away worked.` }
    // it aimed at something that is not a control, expecting it to do something: it may look like one
    if (s.think?.expects && !OPERATE.test(text)) return { cause: "interface", why: `It pressed ${s.hit.name ? `“${s.hit.name.slice(0, 40)}”` : `a ${s.hit.tag}`}, which is not a control, expecting it to do something: it may look like one.` }
  }
  if (OPERATE.test(text)) return { cause: "agent", why: "The agent's own notes say it had trouble hitting the spot." }
  if (s.tool === "click" && s.hit?.interactive && !s.changed) return { cause: "interface", why: `It pressed ${s.hit.name ? `“${s.hit.name}”` : `a ${s.hit.tag}`}, a real control, and nothing visible happened.` }
  if (UNCLEAR.test(text)) return { cause: "interface", why: "The agent's own notes say the screen was unclear or surprising." }
  return { cause: "unclear", why: "Nothing in the log points either way." }
}

const targetOf = (s: Step) =>
  s.tool === "click" ? (s.hit?.name ? `“${s.hit.name}”` : `${s.hit?.tag ?? "a point"} at ${s.args.x},${s.args.y}`) : s.tool === "type" ? `typing “${String(s.args.text).slice(0, 30)}”` : s.tool === "key" ? `the ${s.args.name} key` : s.tool

/** Where the agent hesitated: the same thing again, going back on itself, actions that did nothing, long notes. */
export function hesitations(a: AgentRun): Hesitation[] {
  const out: Hesitation[] = []
  const steps = a.steps
  const lengths = steps.filter((s) => s.think).map(noteLength).sort((x, y) => x - y)
  const median = lengths.length ? lengths[Math.floor(lengths.length / 2)] : 0
  const add = (s: Step, kind: Hesitation["kind"], detail: string) => {
    const c = causeOf(a, s)
    out.push({ agent: a.id, step: s.n, kind, url: s.url, target: targetOf(s), detail, cause: c.cause, why: c.why })
  }
  const actions = steps.filter(isAction)
  actions.forEach((s, i) => {
    const prev = actions[i - 1]
    if (prev && prev.url === s.url && !prev.changed && (near(prev, s, 24) || (prev.tool === s.tool && s.tool !== "click" && s.tool !== "scroll" && JSON.stringify(prev.args) === JSON.stringify(s.args))))
      add(s, "repeat", `It tried ${targetOf(s)} again after it did nothing the first time.`)
    else if (prev && s.tool === "back" && prev.changed && prev.tool !== "back") add(s, "reversed", `It went back right after ${targetOf(prev)}.`)
    else if (prev?.tool === "scroll" && s.tool === "scroll" && Math.sign(Number(prev.args.dy)) === -Math.sign(Number(s.args.dy)) && Number(s.args.dy) !== 0) add(s, "reversed", "It scrolled back the way it came.")
    else if (s.changed === false) add(s, "no-change", `${targetOf(s)[0].toUpperCase()}${targetOf(s).slice(1)} changed nothing on the screen.`)
  })
  for (const s of steps) if (s.refused) out.push({ agent: a.id, step: s.n, kind: "refused", url: s.url, target: s.tool, detail: s.refused, cause: "agent", why: "The harness refused the call; this is about the agent, not the app." })
  for (const s of steps) if (s.think && median && noteLength(s) > Math.max(400, median * 2.2)) add(s, "long-note", `Its notes before ${targetOf(s)} were ${Math.round(noteLength(s) / Math.max(1, median))}× its usual length.`)
  return out.sort((x, y) => x.step - y.step)
}

export type Misread = { agent: string; step: number; url: string; expected: string; saw: string; cause: Cause; why: string }

// words that say an expectation failed (not words that only describe the screen, like "disabled")
const SURPRISE = /\b(still|instead|not what|didn'?t|did not|unexpected\w*|surpris\w*|hmm|wait|actually|wrong|failed|no change|unchanged|nothing happened|nothing changed)\b/

/** What the agent expected an action to do, and what the next screen showed instead (from its own notes). */
export function misreads(a: AgentRun): Misread[] {
  const out: Misread[] = []
  const steps = a.steps
  steps.forEach((s, i) => {
    if (!isAction(s) || !s.think?.expects) return
    const next = steps.slice(i + 1).find((t) => t.think || t.said)
    const nextSees = next?.think?.sees ?? next?.said ?? ""
    if (s.changed === false || SURPRISE.test(nextSees.toLowerCase())) {
      const c = causeOf(a, s)
      out.push({ agent: a.id, step: s.n, url: s.url, expected: s.think.expects, saw: s.changed === false ? `The screen did not change.${nextSees ? ` Then: “${nextSees}”` : ""}` : nextSees, cause: c.cause, why: c.why })
    }
  })
  return out
}

/* ───────────── Findings: problems two or more agents hit ───────────── */

export type StudyFinding = {
  rule: "study/dead-end" | "study/wrong-outcome" | "study/hesitation" | "study/misread"
  severity: FindingSeverity
  title: string
  detail: string
  url: string
  agents: string[]
  cause: Cause
  steps: Array<{ agent: string; step: number }>
}

/** "/booking?x=1" → "/booking": problems are grouped by page. */
const page = (u: string) => u.split(/[?#]/)[0] || "/"
const majority = (cs: Cause[]): Cause => {
  const n = (c: Cause) => cs.filter((x) => x === c).length
  return n("interface") > n("agent") ? "interface" : n("agent") > n("interface") ? "agent" : cs.includes("interface") ? "interface" : "unclear"
}

export function findings(run: StudyRun): StudyFinding[] {
  const agents = run.agents.filter((a) => a.outcome && a.outcome !== "setup")
  const out: StudyFinding[] = []
  const name = (id: string) => {
    const a = run.agents.find((x) => x.id === id)
    return a ? agentLabel(a) : id
  }
  // dead ends: two or more agents stopped short on the same page
  const stuck = new Map<string, AgentRun[]>()
  for (const a of agents.filter((x) => x.outcome === "gave-up")) {
    const last = page(a.steps[a.steps.length - 1]?.url ?? run.scenario.start)
    stuck.set(last, [...(stuck.get(last) ?? []), a])
  }
  for (const [url, list] of stuck)
    if (list.length >= 2)
      out.push({
        rule: "study/dead-end",
        severity: "issue",
        title: `${list.length} agents could not get past ${url}`,
        detail: list.map((a) => `${agentLabel(a)}: ${a.said ?? a.ended}`).join("\n"),
        url,
        agents: list.map((a) => a.id),
        cause: majority(list.flatMap((a) => hesitations(a).filter((h) => page(h.url) === url).map((h) => h.cause))),
        steps: list.map((a) => ({ agent: a.id, step: a.steps.length })),
      })
  const wrong = agents.filter((a) => a.outcome === "wrong-outcome")
  if (wrong.length >= 2)
    out.push({
      rule: "study/wrong-outcome",
      severity: "issue",
      title: `${wrong.length} agents thought they were done, but were not`,
      detail: wrong.map((a) => `${agentLabel(a)}: “${a.said ?? ""}”. ${a.verify?.detail ?? ""}`).join("\n"),
      url: page(wrong[0].steps[wrong[0].steps.length - 1]?.url ?? "/"),
      agents: wrong.map((a) => a.id),
      cause: "interface",
      steps: wrong.map((a) => ({ agent: a.id, step: a.steps.length })),
    })
  // hesitations and misreads at the same place (page + control), by two or more agents
  const group = <T extends { agent: string; step: number; url: string; cause: Cause }>(items: T[], key: (t: T) => string) => {
    const m = new Map<string, T[]>()
    for (const t of items) m.set(key(t), [...(m.get(key(t)) ?? []), t])
    return [...m.values()].filter((l) => new Set(l.map((t) => t.agent)).size >= 2)
  }
  const hs = agents.flatMap(hesitations).filter((h) => h.kind !== "refused" && h.kind !== "long-note")
  for (const l of group(hs, (h) => `${page(h.url)}|${h.target.startsWith("“") ? h.target : h.kind}`)) {
    const ids = [...new Set(l.map((h) => h.agent))]
    out.push({
      rule: "study/hesitation",
      severity: "warning",
      title: `${ids.length} agents hesitated on ${page(l[0].url)}: ${l[0].target.startsWith("“") ? l[0].target : HESITATION_LABEL[l[0].kind].toLowerCase()}`,
      detail: l.map((h) => `${name(h.agent)}, step ${h.step}: ${h.detail}`).join("\n"),
      url: page(l[0].url),
      agents: ids,
      cause: majority(l.map((h) => h.cause)),
      steps: l.map((h) => ({ agent: h.agent, step: h.step })),
    })
  }
  const ms = agents.flatMap(misreads)
  for (const l of group(ms, (m) => page(m.url))) {
    const ids = [...new Set(l.map((m) => m.agent))]
    out.push({
      rule: "study/misread",
      severity: "warning",
      title: `${ids.length} agents expected something else on ${page(l[0].url)}`,
      detail: l.map((m) => `${name(m.agent)}, step ${m.step}: expected “${m.expected}”. ${m.saw}`).join("\n"),
      url: page(l[0].url),
      agents: ids,
      cause: majority(l.map((m) => m.cause)),
      steps: l.map((m) => ({ agent: m.agent, step: m.step })),
    })
  }
  return out
}

/** "2 of 3 done": a run's result in a few words. */
export function tally(run: StudyRun) {
  const finished = run.agents.filter((a) => a.state === "finished")
  const done = finished.filter((a) => a.outcome === "done").length
  if (run.state === "setup-failed") return "Setup failure"
  if (run.state === "starting" || run.state === "running") return `Running: ${finished.length} of ${run.agents.length} finished`
  return `${done} of ${run.agents.length} done`
}
