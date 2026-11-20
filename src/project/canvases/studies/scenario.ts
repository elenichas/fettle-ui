/**
 * Studies: a scenario is what one agent is asked to do in the onboarded app, written as a small Markdown file in
 * src/projects/<id>/studies/<slug>.md. Front matter says who the persona is, the goal, where it starts, how to tell it
 * is done, and how many actions it may take; the body is extra context for the persona.
 *
 * ---
 * title: Reserve a stay
 * persona: Someone booking a weekend away on their laptop
 * experience: new
 * patience: 3
 * goal: Reserve the Harbour Loft, agreeing to the house rules
 * start: /
 * done-when: path /profile
 * budget: 20
 * flow: reserve-stay
 * ---
 *
 * Pure functions, no imports with side effects: the server (server/studies) and the canvas both use them.
 */
import type { Flow } from "../flows/flows.ts"

/** How to tell the goal was reached, checked on the live page after the agent stops (never by the agent). */
export type DoneWhen =
  /** The page's path is this one. `*` matches any part of one segment: /stays/* */
  | { kind: "path"; value: string }
  /** This text shows on the page (ignoring case and spacing). */
  | { kind: "text"; value: string }
  /** An element matching this selector is on the page and visible (CSS, or Playwright's role=… / text=…). */
  | { kind: "element"; value: string }
export const DONE_KINDS = ["path", "text", "element"] as const

export type Experience = "new" | "some" | "expert"
export const EXPERIENCE_LABEL: Record<Experience, string> = { new: "New to apps like this", some: "Has used apps like this", expert: "Uses apps like this every day" }

export type Scenario = {
  /** The file name without .md: letters, digits and dashes. */
  slug: string
  title: string
  persona: string
  experience: Experience
  /** Gives up after this many tries in a row that change nothing on the screen. */
  patience: number
  goal: string
  /** A path in the app: "/", "/booking". */
  start: string
  doneWhen: DoneWhen
  /** At most this many actions (clicks, typing, keys, scrolls, back). */
  budget: number
  /** The traced flow this scenario follows, for its best path. */
  flow?: string
  /** Extra context for the persona (the Markdown body). */
  notes: string
}

export const DEFAULTS = { experience: "some" as Experience, patience: 3, budget: 20, start: "/" }
export const LIMITS = { patience: [1, 10], budget: [3, 60] } as const

const clamp = (n: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, Math.round(n)))

export const slugOf = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "scenario"

export const isSlug = (s: string) => /^[a-z0-9][a-z0-9-]{0,59}$/.test(s)

/** "path /profile" → { kind, value }. Null when the kind is not one of the three. */
export function parseDoneWhen(s: string): DoneWhen | null {
  const m = s.trim().match(/^(path|text|element)\s*[:=]?\s+(.+)$/i)
  if (!m) return null
  let value = m[2].trim()
  if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1)
  if (!value) return null
  return { kind: m[1].toLowerCase() as DoneWhen["kind"], value }
}
const doneWhenText = (d: DoneWhen) => `${d.kind} ${d.value}`
export const describeDoneWhen = (d: DoneWhen) =>
  d.kind === "path" ? `the page is ${d.value}` : d.kind === "text" ? `“${d.value}” shows on the page` : `the page has ${d.value}`

export type Parsed = { scenario: Scenario; problems: string[] }

/** A scenario file → the scenario, and what was wrong with it (each wrong or missing field falls back to a default). */
export function parseScenario(slug: string, source: string): Parsed {
  const problems: string[] = []
  const m = source.replace(/^﻿/, "").match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/)
  if (!m) problems.push("It has no front matter (a block between two --- lines at the top).")
  const fields: Record<string, string> = {}
  for (const line of (m?.[1] ?? "").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue
    const kv = line.match(/^([\w-]+)\s*:\s*(.*)$/)
    if (!kv) {
      problems.push(`This line is not "name: value": ${line.trim().slice(0, 60)}`)
      continue
    }
    let v = kv[2].trim()
    if (/^(["']).*\1$/.test(v)) v = v.slice(1, -1)
    fields[kv[1].toLowerCase()] = v
  }
  const num = (key: string, fallback: number, range: readonly [number, number]) => {
    if (fields[key] === undefined || fields[key] === "") return fallback
    const n = Number(fields[key])
    if (!Number.isFinite(n)) {
      problems.push(`${key} is not a number: ${fields[key]}`)
      return fallback
    }
    if (n < range[0] || n > range[1]) problems.push(`${key} is kept between ${range[0]} and ${range[1]}.`)
    return clamp(n, range)
  }
  const goal = fields.goal ?? ""
  if (!goal) problems.push("It has no goal.")
  const experience = (["new", "some", "expert"] as const).find((e) => e === fields.experience) ?? DEFAULTS.experience
  if (fields.experience && experience !== fields.experience) problems.push(`experience is new, some or expert, not ${fields.experience}.`)
  let start = fields.start || DEFAULTS.start
  if (!start.startsWith("/")) {
    problems.push(`start is a path in the app and begins with /: ${start}`)
    start = `/${start}`
  }
  const dw = fields["done-when"] ? parseDoneWhen(fields["done-when"]) : null
  if (!dw) problems.push(fields["done-when"] ? `done-when is "path …", "text …" or "element …", not: ${fields["done-when"]}` : "It has no done-when, so nothing can tell whether it worked.")
  return {
    scenario: {
      slug,
      title: fields.title || goal || slug,
      persona: fields.persona || "Someone using the app for the first time",
      experience,
      patience: num("patience", DEFAULTS.patience, LIMITS.patience),
      goal,
      start,
      doneWhen: dw ?? { kind: "path", value: "/__not-set__" },
      budget: num("budget", DEFAULTS.budget, LIMITS.budget),
      flow: fields.flow || undefined,
      notes: (m?.[2] ?? source).trim(),
    },
    problems,
  }
}

/** One line of front matter: kept on one line, so a value cannot start a new field. */
const one = (s: string) => s.replace(/\s*\r?\n\s*/g, " ").trim()

/** The scenario as its file. parseScenario(serializeScenario(s)) gives s back. */
export function serializeScenario(s: Scenario): string {
  const lines = [
    "---",
    `title: ${one(s.title)}`,
    `persona: ${one(s.persona)}`,
    `experience: ${s.experience}`,
    `patience: ${s.patience}`,
    `goal: ${one(s.goal)}`,
    `start: ${one(s.start)}`,
    `done-when: ${one(doneWhenText(s.doneWhen))}`,
    `budget: ${s.budget}`,
    ...(s.flow ? [`flow: ${one(s.flow)}`] : []),
    "---",
    "",
  ]
  return lines.join("\n") + (s.notes.trim() ? `${s.notes.trim()}\n` : "")
}

const trimSlash = (s: string) => (s.length > 1 ? s.replace(/\/+$/, "") : s)
/** "/stays/*" matches "/stays/12"; a trailing slash does not matter; the query is ignored. */
export function pathMatches(pattern: string, path: string): boolean {
  const p = trimSlash(pattern.split(/[?#]/)[0])
  const re = new RegExp(`^${p.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")}$`)
  return re.test(trimSlash(path.split(/[?#]/)[0]))
}

/* ───────────── Draft from flows (no AI) ───────────── */

type ScreenRoute = { id: string; route?: string; component?: string }

/** A route with parameters (/stays/:id) as a path check: each parameter matches any one segment. */
const routePattern = (route: string) => route.replace(/:[\w]+\??/g, "*").replace(/\(.*?\)/g, "")

/**
 * The path a flow screen is on: the route whose page is the screen's component, or else the route of the screen it
 * starts from. Null when neither is known (a sheet or modal shares its page's path).
 */
function pathOf(screen: Flow["screens"][number], screens: ScreenRoute[]): string | null {
  const own = screen.component ? screens.find((s) => s.component === screen.component && s.route) : undefined
  if (own?.route) return own.route
  return screens.find((s) => s.id === screen.base)?.route ?? null
}

/**
 * One scenario per traced flow: the goal from the flow's goal (or title), the start from its first screen, done-when
 * from its last screen. A last screen on the same path as the first (a sheet, a modal) is checked by its title showing.
 */
export function draftFromFlows(flows: Flow[], screens: ScreenRoute[], taken: string[] = []): Scenario[] {
  const used = new Set(taken)
  const out: Scenario[] = []
  for (const f of flows) {
    if (!f.screens.length) continue
    const first = f.screens[0]
    const last = f.screens[f.screens.length - 1]
    const start = pathOf(first, screens) ?? "/"
    const end = pathOf(last, screens)
    const doneWhen: DoneWhen = end && (end !== start || f.screens.length === 1) ? { kind: "path", value: routePattern(end) } : { kind: "text", value: last.title }
    let slug = slugOf(f.id || f.title)
    for (let n = 2; used.has(slug); n++) slug = `${slugOf(f.id || f.title)}-${n}`
    used.add(slug)
    out.push({
      slug,
      title: f.title,
      persona: "Someone using the app for the first time",
      experience: DEFAULTS.experience,
      patience: DEFAULTS.patience,
      goal: f.goal || f.title,
      start: routePattern(start).includes("*") ? "/" : start,
      doneWhen,
      // the traced path's length, with room for a person's detours
      budget: clamp(Math.max(8, (f.screens.length - 1) * 4 + 6), LIMITS.budget),
      flow: f.id,
      notes: `Drafted from the traced flow “${f.title}”. Check the goal and done-when: they come from the flow's first and last screens.`,
    })
  }
  return out
}
