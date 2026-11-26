/**
 * Logic checks on the journey: not how a screen looks (the Components canvas and the Audit do that) but whether the
 * user can get where they want and back. Code only, no AI:
 *   - from the map (every flow merged, see map.ts): an action that goes two places, a destructive step with no
 *     confirmation, an overlay opened on an overlay, a screen buried deep, an exit to a screen no flow has;
 *   - from each live screen (what the running app shows after the presses, see src/preview/controls.ts): no way back
 *     or out, nothing to press, controls that do nothing, fields with no way to submit them, links named alike that
 *     go to different places;
 *   - across the screens checked: an action with no counterpart anywhere (Sign in but no Sign out).
 * Each finding points at a Map node; the User flows canvas shows it on every flow screen that is that node.
 */
import type { Project } from "@/projects"
import { screenKey, type ScreenKind } from "./flows"
import { SCREEN_KIND_LABEL, type MapNode, type ScreenGraph } from "../map/map"
import type { ScreenControls } from "../../model/types"
import { EXPERIENCE_CHECKS, type ExperienceCheck } from "./experience"

export type LogicCheck =
  | "no-way-back"
  | "dead-end"
  | "inert"
  | "no-submit"
  | "same-name"
  | "ambiguous"
  | "no-confirm"
  | "stacked"
  | "deep"
  | "broken-exit"
  | "no-counterpart"
  | "inconsistent-label"
  | ExperienceCheck
export type LogicLevel = "issue" | "warn" | "info"
export type LogicFinding = {
  /** Stable, for keys and for settling one. */
  id: string
  /** "ai-review": a suggestion from Claude's review, not a check code ran. */
  check: LogicCheck | "ai-review"
  level: LogicLevel
  /** The Map node it is on (none: the whole app). */
  node?: string
  title: string
  detail: string
  /** "map": the flows' graph; "screen": the running screen; "ai": Claude's review (suggestions, labelled). */
  source: "map" | "screen" | "ai"
  /** Labels that say the same thing differently: each as written, once per screen that has it, and those screens. */
  labels?: { said: string[]; nodes: string[] }
  /** The flow it is about, when it is about a whole flow (friction, no progress, inconsistent steps). */
  flow?: string
}

/** More presses than this from the nearest flow start is "buried". */
const DEEP = 5

/** The checks, for the list that says what is checked and how. */
type BaseCheck = Exclude<LogicCheck, ExperienceCheck>
const BASE_CHECKS: Record<BaseCheck, { label: string; how: string; source: "map" | "screen" }> = {
  "no-way-back": { label: "No way back", how: "A sheet, modal or drawer with no Close, Cancel or Back control; a page reached by pressing with no Back, Home or navigation bar.", source: "screen" },
  "dead-end": { label: "Dead end", how: "A screen with nothing to press and nothing to fill in.", source: "screen" },
  inert: { label: "Does nothing", how: "A button with no handler on it or around it (React apps): pressing it does nothing.", source: "screen" },
  "no-submit": { label: "Can't submit", how: "Fields to fill in, but no Save, Continue or submit button, and no form that submits on Enter.", source: "screen" },
  "same-name": { label: "Same name, different place", how: "Two links with the same name that go to different places.", source: "screen" },
  ambiguous: { label: "One action, two places", how: "The same action on a screen leads to different screens in different flows.", source: "map" },
  "no-confirm": { label: "No confirmation", how: "Delete, remove, discard, sign out and the like go straight to the result, with no confirmation step.", source: "map" },
  stacked: { label: "Overlay on overlay", how: "A sheet or modal opened on top of another sheet or modal.", source: "map" },
  deep: { label: "Buried deep", how: `A screen that takes more than ${DEEP} presses to reach, not counting a wizard's Continue and Next.`, source: "map" },
  "broken-exit": { label: "Exit to nowhere", how: "A flow's exit points at a flow screen that does not exist.", source: "map" },
  "inconsistent-label": { label: "Inconsistent labels", how: "The same action named differently on different screens: Back on one, Go back or Return on another; Close on one, Dismiss on another.", source: "screen" },
  "no-counterpart": { label: "No way to undo", how: "An action whose usual counterpart is on none of the screens checked (Sign in but no Sign out, Add but no Remove).", source: "screen" },
}

/** Every check, the experience checks (experience.ts) among them. */
export const LOGIC_CHECKS: Record<LogicCheck, { label: string; how: string; source: "map" | "screen" }> = { ...BASE_CHECKS, ...EXPERIENCE_CHECKS }

/** Steps through a wizard: they do not make a screen harder to find. */
const WIZARD = /^(continue|next|done|ok|save|skip\b.*|back)$/i
const OVERLAY: ScreenKind[] = ["sheet", "modal", "drawer"]
export const DESTRUCTIVE = /\b(delete|remove|discard|erase|destroy|deactivate|unsubscribe|sign ?out|log ?out|clear (all|everything|history|data)|cancel (my |the |this )?(booking|order|subscription|plan|reservation|stay|trip|account)|close (my |the )?account)\b/i
const norm = (s: string) => s.replace(/[“”"'‘’]/g, "").replace(/\s+/g, " ").trim().toLowerCase()
const quote = (s: string) => `“${s}”`
const kindName = (k: ScreenKind) => SCREEN_KIND_LABEL[k].toLowerCase()

/** Presses from the nearest flow start to each node, over the map's arrows. */
export function depths(graph: ScreenGraph): Record<string, number> {
  const out: Record<string, number> = {}
  const queue = graph.starts.filter((s) => graph.nodes.some((n) => n.id === s))
  for (const s of queue) out[s] = 0
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]
    for (const e of graph.edges) if (e.from === cur && out[e.to] === undefined) (out[e.to] = out[cur] + 1), queue.push(e.to)
  }
  return out
}

/** Checks on the map itself: the flows as written, merged. */
export function mapLogic(project: Project, graph: ScreenGraph): LogicFinding[] {
  const out: LogicFinding[] = []
  const node = (id: string) => graph.nodes.find((n) => n.id === id)
  const title = (id: string) => node(id)?.title ?? id

  // one action, two destinations: the user cannot know where it goes
  const byAction = new Map<string, Set<string>>()
  for (const e of graph.edges) {
    if (!e.action.trim() || node(e.to)?.terminal) continue
    const k = `${e.from}\u0001${norm(e.action)}`
    byAction.set(k, new Set([...(byAction.get(k) ?? []), e.to]))
  }
  for (const [k, tos] of byAction) {
    if (tos.size < 2) continue
    const [from, action] = k.split("\u0001")
    const label = graph.edges.find((e) => e.from === from && norm(e.action) === action)!.action
    out.push({ id: `ambiguous:${from}:${action}`, check: "ambiguous", level: "warn", node: from, source: "map", title: `${quote(label)} goes to ${tos.size} different screens`, detail: `On ${title(from)}, the same action leads to ${[...tos].map(title).join(" and ")} in different flows. If both are right, name them apart so the user knows which is which; if not, one flow is traced wrong.` })
  }

  for (const e of graph.edges) {
    const to = node(e.to)
    const from = node(e.from)
    if (!to || !from) continue
    // destructive with no confirmation: straight from the press to the result
    if (DESTRUCTIVE.test(e.action) && !to.terminal && !["modal", "confirmation", "sheet", "drawer"].includes(to.kind) && !/\b(sure|confirm)\b/i.test(to.title))
      out.push({ id: `no-confirm:${e.id}`, check: "no-confirm", level: "warn", node: e.from, source: "map", title: `${quote(e.action)} has no confirmation`, detail: `${e.action} on ${from.title} goes straight to ${to.title}. Destructive steps usually ask first (a modal: “Are you sure?”) or offer Undo. If ${to.title} does either, set its kind to "confirmation" on the flow screen.` })
    // a sheet on a modal, a modal on a sheet: two layers to back out of
    if (OVERLAY.includes(from.kind) && OVERLAY.includes(to.kind) && !to.terminal)
      out.push({ id: `stacked:${e.id}`, check: "stacked", level: "info", node: e.to, source: "map", title: `A ${kindName(to.kind)} opens on top of a ${kindName(from.kind)}`, detail: `${to.title} opens from ${from.title}, which is already a ${kindName(from.kind)}. Stacked overlays are easy to get lost in: closing one may leave the user unsure where they are. Consider replacing the first, or a page.` })
  }

  // buried: many presses to get there. A wizard's Continue and Next are the task itself, not getting around: not counted.
  for (const n of graph.nodes) {
    if (n.terminal) continue
    const presses = n.drive.filter((s) => !/^(see|maybe|drag):/.test(s) && !WIZARD.test(s.replace(/^tab:/, ""))).length
    if (presses > DEEP) out.push({ id: `deep:${n.id}`, check: "deep", level: "info", node: n.id, source: "map", title: `${presses} presses to reach`, detail: `Getting to ${n.title} takes ${presses} presses (not counting Continue and Next): ${n.drive.join(" › ")}. If people come here often, a shortcut (a tab, a link on the start screen) saves them the trip.` })
  }

  // exits written to a flow screen that no flow has: screenGraph shows them as "not on the canvas"
  const keys = new Set(project.flows.flatMap((f) => f.screens.map((s) => screenKey(f.id, s.id))))
  for (const f of project.flows)
    for (const x of f.exits ?? []) {
      if (!x.toScreen || keys.has(x.toScreen)) continue
      const from = graph.byScreen[screenKey(f.id, x.from)]
      out.push({ id: `broken-exit:${f.id}:${x.from}:${x.toScreen}`, check: "broken-exit", level: "warn", node: from, source: "map", title: `${quote(x.label)} points at a screen no flow has`, detail: `The exit in ${f.title} names ${x.toScreen}, which is not a flow screen (renamed or removed?). The map shows it as a place off the canvas. Fix toScreen in flows.ts.` })
    }
  return out
}

/** Checks on one live screen: what the running app lets the user do there. */
export function screenLogic(n: MapNode, graph: ScreenGraph, live: ScreenControls): LogicFinding[] {
  if (n.terminal || n.kind === "toast") return []
  const out: LogicFinding[] = []
  const usable = live.controls.filter((c) => !c.disabled)
  const where = live.dialog ? "in the dialog" : "on the screen"
  const f = (check: LogicCheck, level: LogicLevel, title: string, detail: string, key = "") => out.push({ id: `${check}:${n.id}${key}`, check, level, node: n.id, source: "screen", title, detail })

  if (!usable.length && !live.fields) {
    f("dead-end", "issue", "Nothing to press here", `The running app shows nothing to press or fill in ${where} on ${n.title}. Unless it moves on by itself, the user is stuck: add a way forward or back.`)
    return out
  }

  const overlay = live.dialog || OVERLAY.includes(n.kind)
  const isStart = graph.starts.includes(n.id)
  // the map's own arrows count as a way out when they lead to a screen nearer the start (an exit back to Details)
  const d = depths(graph)
  const mapBack = graph.edges.some((e) => e.from === n.id && d[e.to] !== undefined && d[n.id] !== undefined && d[e.to] < d[n.id])
  const back = usable.some((c) => c.back) || mapBack
  if (overlay && n.kind !== "menu" && !back)
    f("no-way-back", "issue", `No way to close this ${live.dialog && !OVERLAY.includes(n.kind) ? "dialog" : kindName(n.kind)}`, `${n.title} has no Close, Cancel, Done or Back control. Escape or tapping outside may close it, but people who do not know that are stuck, and screen reader users need a control to find.`)
  else if (!overlay && !isStart && n.kind === "page" && !back && !live.nav && n.drive.length)
    f("no-way-back", "warn", "No way back", `Nothing on ${n.title} leads back: no Back, Close or Home control, and no navigation bar. In a web browser the Back button may work; in an app, or after a refresh, the user has no way out but forward.`)

  // buttons with nothing behind them (React only: elsewhere the canvas cannot tell)
  const inert = usable.filter((c) => c.handler === false)
  if (inert.length) {
    const names = [...new Set(inert.map((c) => c.name || "(no name)"))]
    f("inert", "warn", `${inert.length} control${inert.length > 1 ? "s" : ""} seem${inert.length > 1 ? "" : "s"} to do nothing`, `${names.slice(0, 5).map(quote).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}: no handler on ${inert.length > 1 ? "them" : "it"} or around ${inert.length > 1 ? "them" : "it"}, so pressing does nothing. A placeholder left in, or a handler that was lost.`)
  }

  if (live.fields && !live.submit)
    f("no-submit", "warn", `${live.fields} field${live.fields > 1 ? "s" : ""} and no way to submit`, `${n.title} asks the user to fill in ${live.fields > 1 ? "fields" : "a field"}, but has no Save, Continue or submit button ${where}, and no form that sends on Enter.`)

  // links named alike that go to different places
  const hrefs = new Map<string, Set<string>>()
  for (const c of usable) if (c.role === "link" && c.href && c.name && !c.href.startsWith("#")) hrefs.set(norm(c.name), new Set([...(hrefs.get(norm(c.name)) ?? []), c.href.replace(/[?#].*$/, "")]))
  for (const [name, set] of hrefs)
    if (set.size > 1) f("same-name", "info", `${set.size} links named ${quote(usable.find((c) => norm(c.name) === name)!.name)} go to different places`, `${[...set].slice(0, 4).join(", ")}. A screen reader lists links by name, so people hear the same link twice. Name each for where it goes.`, `:${name}`)
  return out
}

/** Pairs: an action, and the counterpart a user expects somewhere in the app. */
const PAIRS: Array<{ has: RegExp; wants: RegExp; label: string; missing: string }> = [
  { has: /\b(sign|log) ?in\b/i, wants: /\b(sign|log) ?out\b/i, label: "Sign in", missing: "Sign out" },
  { has: /\b(subscribe|upgrade|start (a |your )?(free )?trial)\b/i, wants: /\b(unsubscribe|cancel (my |your |the )?(plan|subscription|trial)|downgrade|manage (plan|subscription|billing)|billing)\b/i, label: "Subscribe or upgrade", missing: "way to cancel or manage it" },
  { has: /^(add|create|new)\b/i, wants: /\b(delete|remove|archive|trash)\b/i, label: "Add or create", missing: "Delete or Remove" },
  { has: /^follow\b/i, wants: /\bunfollow\b/i, label: "Follow", missing: "Unfollow" },
  { has: /\b(book|reserve)\b/i, wants: /\b(cancel|change|manage|modify|edit)\b/i, label: "Book", missing: "way to cancel or change a booking" },
]

/**
 * Across every screen checked so far: an action whose counterpart is nowhere (Sign in, no Sign out). Only the
 * screens that have reported count, so it says how many; the map's arrows count as actions too.
 */
export function appLogic(graph: ScreenGraph, live: Record<string, ScreenControls>): LogicFinding[] {
  const said: Array<{ node: string; name: string }> = []
  for (const [node, c] of Object.entries(live)) for (const x of c.controls) x.name && said.push({ node, name: x.name })
  for (const e of graph.edges) e.action && said.push({ node: e.from, name: e.action.replace(/^(press|tap|click|open|choose|select)\s+(the\s+)?/i, "") })
  const checked = Object.keys(live).length
  if (!checked) return []
  const out: LogicFinding[] = []
  for (const p of PAIRS) {
    const at = said.find((s) => p.has.test(s.name))
    if (!at || said.some((s) => p.wants.test(s.name))) continue
    out.push({ id: `no-counterpart:${p.label}`, check: "no-counterpart", level: "info", node: at.node, source: "screen", title: `${p.label}, but no ${p.missing}`, detail: `${quote(at.name)} is on ${graph.nodes.find((n) => n.id === at.node)?.title ?? at.node}, but no ${p.missing} was found on the ${checked} screen${checked > 1 ? "s" : ""} checked so far, nor on any arrow on the map. It may be on a screen no flow reaches yet: trace it, or add it.` })
  }
  return out
}

/** Words for one action: a control named with any of them is that action. */
const SAME_ACTION: Array<{ id: string; words: RegExp }> = [
  { id: "back", words: /^(back|go back|return|previous|prev)$/i },
  { id: "close", words: /^(close|dismiss)$/i },
]

/** The same action named differently across the screens checked (Back here, Go back there). */
export function labelLogic(graph: ScreenGraph, live: Record<string, ScreenControls>): LogicFinding[] {
  const out: LogicFinding[] = []
  for (const a of SAME_ACTION) {
    const said: Array<{ node: string; name: string }> = []
    for (const [node, c] of Object.entries(live)) for (const name of new Set(c.controls.filter((x) => !x.disabled && a.words.test(x.name.trim())).map((x) => x.name.trim()))) said.push({ node, name })
    const names = [...new Set(said.map((s) => s.name))]
    if (names.length < 2) continue
    const title = (id: string) => graph.nodes.find((n) => n.id === id)?.title ?? id
    const where = names.map((n) => `${quote(n)} on ${[...new Set(said.filter((s) => s.name === n).map((s) => title(s.node)))].join(", ")}`).join("; ")
    out.push({ id: `inconsistent-label:${a.id}`, check: "inconsistent-label", level: "warn", node: said[said.length - 1].node, source: "screen", title: `One action, ${names.length} names: ${names.map(quote).join(", ")}`, detail: `${where}. The same action should say the same thing on every step, so people know it does the same.`, labels: { said: said.map((s) => s.name), nodes: [...new Set(said.map((s) => s.node))] } })
  }
  return out
}

export const LEVEL_ORDER: Record<LogicLevel, number> = { issue: 0, warn: 1, info: 2 }

/**
 * Every logic finding: the map's, each live screen's, and the app-wide pairs. `live` is keyed by Map node id (the
 * User flows canvas maps its screens through graph.byScreen first).
 */
export function flowLogic(project: Project, graph: ScreenGraph, live: Record<string, ScreenControls>): LogicFinding[] {
  const screens = graph.nodes.flatMap((n) => (live[n.id] ? screenLogic(n, graph, live[n.id]) : []))
  return [...screens, ...mapLogic(project, graph), ...appLogic(graph, live), ...labelLogic(graph, live)].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level])
}

/** The findings on each node, worst first. */
export function byNode(findings: LogicFinding[]): Record<string, LogicFinding[]> {
  const out: Record<string, LogicFinding[]> = {}
  for (const f of findings) if (f.node) (out[f.node] ??= []).push(f)
  return out
}

/* ───────────── the optional AI review ───────────── */

/** What Claude reads for the review: the flows, what each live screen offers, and what code already found. */
export function reviewContext(project: Project, graph: ScreenGraph, live: Record<string, ScreenControls>, found: LogicFinding[]): string {
  const lines: string[] = ["FLOWS"]
  project.flows.forEach((f, i) => {
    lines.push(`${i + 1}. ${f.title}. Goal: ${f.goal}`)
    f.screens.forEach((s, j) => {
      const id = graph.byScreen[screenKey(f.id, s.id)]
      const n = graph.nodes.find((x) => x.id === id)
      lines.push(`   ${j + 1}. [${id}] ${s.title}${n && n.kind !== "page" ? ` (${kindName(n.kind)})` : ""}${j ? ` ← ${s.action ?? "next"}` : " (start)"}`)
    })
    for (const x of f.exits ?? []) lines.push(`   exit from ${x.from}: ${x.label} → ${x.to}`)
  })
  lines.push("", "WHAT CAN BE PRESSED ON EACH SCREEN CHECKED LIVE")
  for (const n of graph.nodes) {
    const c = live[n.id]
    if (!c) continue
    const names = [...new Set(c.controls.map((x) => `${x.name || "(no name)"}${x.disabled ? " (disabled)" : ""}`))].slice(0, 40)
    lines.push(`- [${n.id}] ${n.title}${c.dialog ? " (dialog open)" : ""}: ${names.join(", ") || "nothing"}${c.fields ? ` · ${c.fields} field${c.fields > 1 ? "s" : ""}` : ""}${c.nav ? " · navigation bar" : ""}`)
  }
  lines.push("", "ALREADY FOUND BY CODE (do not repeat)")
  for (const f of found.filter((x) => x.source !== "ai")) lines.push(`- ${f.node ? `[${f.node}] ` : ""}${f.title}`)
  return lines.join("\n")
}

export type AiReview = { at: string; findings: Array<{ screen: string; level: "warn" | "info"; title: string; detail: string }> }

/** Claude's suggestions as findings, on the screens it named (an unknown screen: the whole app). */
export function aiFindings(review: AiReview | null, graph: ScreenGraph): LogicFinding[] {
  return (review?.findings ?? []).map((f, i) => ({ id: `ai:${i}:${f.title}`, check: "ai-review" as const, level: f.level, node: graph.nodes.some((n) => n.id === f.screen) ? f.screen : undefined, title: f.title, detail: f.detail, source: "ai" as const }))
}
