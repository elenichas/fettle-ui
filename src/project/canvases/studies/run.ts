/**
 * A study run, as the server records it and the Studies canvas shows it: the scenario, where the app ran, and each
 * agent's actions with its think-aloud notes. Shared by server/studies (which writes it) and the canvas (which reads it).
 */
import type { Scenario } from "./scenario"

export type Effort = "low" | "medium" | "high" | "xhigh" | "max"
export type AgentSpec = { id: string; model: string; effort: Effort }

/** Models a study can use, and what they cost per million tokens (input, output, cache read), API prices. */
export const MODELS: Record<string, { label: string; price: [number, number, number] }> = {
  "claude-haiku-5-5": { label: "Haiku 5.5", price: [0.1, 0.5, 0.01] },
  "claude-sonnet-5-5": { label: "Sonnet 5.5", price: [2, 10, 0.1] },
  "claude-opus-5-5": { label: "Opus 5.5", price: [4, 20, 0.2] },
}
export const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"]
/** The default panel: three agents, from quick to careful. */
export const DEFAULT_PANEL: AgentSpec[] = [
  { id: "a1", model: "claude-haiku-5-5", effort: "low" },
  { id: "a2", model: "claude-sonnet-5-5", effort: "medium" },
  { id: "a3", model: "claude-opus-5-5", effort: "high" },
]
export const modelLabel = (m: string) => MODELS[m]?.label ?? m
export const agentLabel = (a: AgentSpec) => `${modelLabel(a.model)} · ${a.effort}`

/** What the agent says before every action: the think-aloud a person would say in a usability test. */
export type Think = { sees: string; expects: string; intends: string }
export type ToolName = "screenshot" | "click" | "type" | "key" | "scroll" | "back" | "done" | "give_up"
export const ACTIONS: ToolName[] = ["click", "type", "key", "scroll", "back"]

/** The element under a click, read from the page by the harness (never shown to the agent), for the report. */
export type Hit = { tag: string; role?: string; name?: string; interactive: boolean }

export type Step = {
  n: number
  at: string
  /** Since the agent started. */
  ms: number
  tool: ToolName
  args: Record<string, string | number>
  think?: Think
  /** done / give_up: what the agent said. */
  said?: string
  /** The page's path (and query) after the action. */
  url: string
  /** The screenshot after the action: a file in the run's shots/ folder. */
  shot?: string
  /** Whether the action changed the screen or the address. */
  changed?: boolean
  hit?: Hit
  /** The call was refused (a missing think-aloud, a point off the screen) and nothing happened. */
  refused?: string
}

/** Why an agent stopped: it said so, or the harness stopped it. */
export type AgentEnd = "done" | "give_up" | "budget" | "patience" | "timeout" | "error" | "lockdown" | "stopped"
/** The result, after the verifier has looked at the page. */
export type Outcome = "done" | "gave-up" | "wrong-outcome" | "setup"
export const OUTCOME_LABEL: Record<Outcome, string> = { done: "Done", "gave-up": "Gave up", "wrong-outcome": "Wrong outcome", setup: "Setup failure" }
export const END_LABEL: Record<AgentEnd, string> = {
  done: "said it was done",
  give_up: "gave up",
  budget: "ran out of actions",
  patience: "ran out of patience",
  timeout: "ran out of time",
  error: "stopped with an error",
  lockdown: "was stopped: it had tools other than the screen",
  stopped: "was stopped by you",
}

export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }
export type AgentRun = AgentSpec & {
  state: "queued" | "running" | "finished"
  startedAt?: string
  endedAt?: string
  ended?: AgentEnd
  /** The done summary or give-up reason. */
  said?: string
  steps: Step[]
  /** Actions taken (screenshots not counted). */
  actions: number
  verify?: { ok: boolean; detail: string }
  outcome?: Outcome
  note?: string
  costUsd?: number
  tokens?: Tokens
  /** The tools the agent's session had, as Claude Code reported them: the lockdown's evidence. */
  tools?: string[]
  error?: string
}

export type StudyRun = {
  id: string
  project: string
  scenario: Scenario
  source: "dev" | "build" | "link"
  /** Where the app ran. */
  where?: string
  /** The commit tested, when it can be known. */
  commit?: string
  startedAt: string
  endedAt?: string
  state: "starting" | "running" | "finished" | "setup-failed" | "stopped"
  step?: string
  setup?: { ok: boolean; detail: string }
  agents: AgentRun[]
  concurrency: number
  estimate: Estimate
  viewport: { width: number; height: number }
}

/** What the verifier makes of the agent's stop and the page it stopped on. */
export function outcomeOf(ended: AgentEnd, verify: { ok: boolean } | undefined): { outcome: Outcome; note?: string } {
  if (ended === "error" || ended === "lockdown" || !verify) return { outcome: "setup" }
  if (ended === "done") return verify.ok ? { outcome: "done" } : { outcome: "wrong-outcome", note: "It said it was done, but the check on the page fails." }
  if (verify.ok) return { outcome: "gave-up", note: "The check passes: it got there without seeing that it had." }
  return { outcome: "gave-up" }
}

/* ───────────── Cost and time, before a run ───────────── */

export type Estimate = { usd: [number, number]; minutes: [number, number]; calls: number }
/** Tokens a screenshot costs: width × height / 750. */
export const shotTokens = (v: { width: number; height: number }) => Math.ceil((v.width * v.height) / 750)

/**
 * A rough range. Each action is one model call; every call reads the conversation so far (mostly from cache) plus the
 * new screenshot, and writes a short think-aloud. Low end: the agent finishes in a third of its budget.
 */
export function estimate(agents: AgentSpec[], budget: number, viewport = { width: 1024, height: 768 }, concurrency = 3): Estimate {
  const shot = shotTokens(viewport)
  const cost = (a: AgentSpec, calls: number) => {
    const [inp, out, cached] = MODELS[a.model]?.price ?? MODELS["claude-opus-5-5"].price
    const think = { low: 250, medium: 500, high: 900, xhigh: 1400, max: 2000 }[a.effort]
    let usd = 0
    for (let i = 1; i <= calls; i++) {
      const history = 3000 + (i - 1) * (shot + 300)
      usd += (history * cached + (shot + 300) * inp * 1.25 + (think + 120) * out) / 1e6
    }
    return usd
  }
  const lo = agents.reduce((s, a) => s + cost(a, Math.max(2, Math.ceil(budget / 3))), 0)
  const hi = agents.reduce((s, a) => s + cost(a, budget + 2), 0)
  const perCall = (a: AgentSpec) => ({ low: 4, medium: 7, high: 12, xhigh: 18, max: 25 })[a.effort] + (a.model.includes("opus") ? 3 : 0)
  const slowest = Math.max(1, ...agents.map(perCall))
  const waves = Math.ceil(agents.length / Math.max(1, concurrency))
  return {
    usd: [round(lo), round(hi)],
    minutes: [Math.max(1, Math.round((waves * slowest * Math.ceil(budget / 3)) / 60)), Math.max(1, Math.round((waves * slowest * (budget + 2)) / 60))],
    calls: agents.length * (budget + 2),
  }
}
const round = (n: number) => (n < 0.1 ? Math.round(n * 1000) / 1000 : Math.round(n * 100) / 100)

/** The actual cost, from the tokens Claude Code reported, when it did not say the cost itself. */
export function costOf(model: string, t: Tokens) {
  const [inp, out, cached] = MODELS[model]?.price ?? MODELS["claude-opus-5-5"].price
  return (t.input * inp + t.cacheWrite * inp * 1.25 + t.cacheRead * cached + t.output * out) / 1e6
}
