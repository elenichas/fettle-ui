/**
 * The audit: every open finding on the canvas as an issue someone can triage and file. An issue is one check on one
 * component (all the elements that fail it, at every width), with an id that does not change between scans, an
 * impact, a priority, the screens it shows on and the presses that get there.
 *
 * Built on what the canvas already has: the review's notes and the live checks (findings), issue types and their
 * fix routes (issues.ts), finding kinds (review-model.ts), how far a component reaches (flows.ts), and the settled
 * findings (decisions.ts), which are not issues.
 */
import type { Project } from "@/projects"
import type { Entry, Level, Note, Ownership } from "../../model/types"
import type { A11yResult } from "../../frames/project-frame"
import { OTHER_ROUTE, ROUTE, issueOf, type Route } from "../../fixes/issues"
import { POLICIES } from "../../fixes/policies"
import { KIND_LABEL, kindOf, type FindingKind, type Status } from "../../model/review-model"
import { componentOf, reachOf, type Reach } from "../flows/flows"
import { screenGraph, slug, type ScreenGraph } from "../map/map"
import { choiceBrief, familyOfCheck, type FamilyChoices } from "./families"
import { SOFT, SOLID } from "@/lib/tones"

export type Impact = "broken-task" | "accessibility" | "consistency" | "cosmetic"
export type Severity = "high" | "medium" | "low"
export type Priority = "P1" | "P2" | "P3" | "P4"
/** entry: the component entry it was decided on (recorded since a legacy id could stop naming one entry). */
export type Triage = { state: "intentional" | "filed"; note?: string; url?: string; at: string; entry?: string; /** settled by a decision for its whole family (families.ts), not on its own */ by?: "family" }

export type AuditIssue = {
  /** "<component>.<check>": stays the same when only counts or values in the finding change. */
  id: string
  /** For trackers: the same issue filed twice has the same key. */
  dedupeKey: string
  title: string
  summary: string
  /** Each finding behind the issue, as the canvas words it. */
  evidence: string[]
  /** The findings exactly as the canvas keys them (to settle them: Intentional is the canvas's Settle). */
  findings: string[]
  evidenceType: "review" | "live-check"
  check: string
  kind: FindingKind
  impact: Impact
  severity: Severity
  priority: { level: Priority; rationale: string }
  /** The entry on the Components canvas, and the component it shows. */
  entry: string
  entryTitle: string
  component: string
  where?: string
  ownership?: Ownership
  reach: { uses: number; screens: number }
  /** The screens it shows on, each once (as on the Map): one of its flow screens, the quickest to reach. */
  screens: Array<{ key: string; title: string; flow: string }>
  /** Human steps to see it: open, press, look. */
  reproduce: string[]
  fix: { route: Route | "other"; label: string; hypothesis: string; /** the fix policies it follows (policies.ts ids) */ policies?: string[]; /** its issue type (issues.ts) */ type?: string }
  acceptance: string[]
  status: "open" | "intentional" | "filed"
  triage?: Triage
  /** The entry's status on the Components canvas (needs fix, fix drafted, in branch…), when known. */
  entryStatus?: Status
  patterns: string[]
}

export type Pattern = { id: string; title: string; goal: string; doneWhen: string[]; children: string[]; priority: Priority; kind: "check" | "consolidation" }

/* ───────────────────────── check ids ───────────────────────── */

/** The scanner's findings, by what they say. Their counts and values change between scans; these ids do not. */
const KNOWN: Array<{ id: string; title: string; test: RegExp }> = [
  // the Theme entry's findings (scripts/theme.mjs) carry their own check ids: these give them their titles
  { id: "theme-type-sizes", title: "Text sizes off the type scale", test: /^Text sizes off the theme's type scale/ },
  { id: "theme-radii", title: "Corner radii off the radius scale", test: /^Corner radii off the theme's radius scale/ },
  { id: "theme-colours", title: "Colours outside the theme", test: /^Colours outside the theme/ },
  { id: "theme-button-corners", title: "Buttons with other corners than the library's", test: /^Buttons with other corners than the library's/ },
  { id: "hard-coded-colours", title: "Hard-coded colours", test: /hard-coded colou?rs?/i },
  { id: "other-theme-colours", title: "Another theme's colours", test: /another theme's colou?rs/i },
  { id: "off-theme-colours", title: "Colours not in the theme", test: /colou?rs? not in the .* theme/i },
  { id: "no-tokens", title: "No theme tokens", test: /uses none of the .*(tokens|variables)/i },
  { id: "inline-styles", title: "Inline styles", test: /inline style/i },
  { id: "own-font", title: "Own font", test: /sets its own font/i },
  { id: "small-text", title: "Text under the minimum size", test: /under the \d+px minimum/i },
  { id: "off-scale-type", title: "Sizes off the type scale", test: /to the type scale/i },
  { id: "clickable-div", title: "Clickable divs", test: /clickable div/i },
  { id: "img-alt", title: "Images without alt text", test: /without alt text/i },
  { id: "no-library", title: "Not built from the library", test: /imports nothing from the component library/i },
  { id: "unused-css", title: "Leftover CSS", test: /probably left over/i },
  { id: "hand-written-buttons", title: "Hand-written buttons", test: /buttons? written by hand/i },
]

const LIVE = /^Accessibility: /
/** A finding's check id: its own, a known scanner finding, or its kind plus the gist of its words without numbers. */
export function checkOf(n: Note): string {
  if (n.check) return slug(n.check)
  const known = KNOWN.find((k) => k.test.test(n.text))
  if (known) return known.id
  const gist = n.text
    .replace(LIVE, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/#[0-9a-f]{3,8}\b/gi, " ")
    .replace(/[“"][^”"]*[”"]/g, " ")
    .replace(/\d+(\.\d+)?(px|%|:1)?/g, " ")
    .split(/[.:;]/)[0]
    .split(/\s+/)
    .filter((w) => w && !/^(a|an|the|of|and|or|to|in|on|at|is|are|it|its|this|that|with|for|by)$/i.test(w))
    .slice(0, 5)
    .join(" ")
  return `${kindOf(n)}-${slug(gist)}`
}
const checkTitle = (id: string, fallback: string) => KNOWN.find((k) => k.id === id)?.title ?? fallback

/** A live check's issue, said as the problem (the check's own name says what was measured, not what is wrong). */
const PROBLEM: Record<string, string> = {
  "Text contrast": "Text contrast too low",
  "Graphic contrast": "Graphics contrast too low",
  "Accessible name": "No accessible name",
  "Target size": "Tap target too small",
  Keyboard: "Not usable by keyboard",
  Focus: "Focus not moved into the dialog",
  "ARIA structure": "Broken tab or list structure",
  Font: "Font off the theme",
  "Button fill": "Button has no fill",
}
/** An issue's title, for people: the problem, then the component it is in. */
export function issueTitle(check: string, component: string, entryId: string) {
  // a group of hand-written buttons is named by where they are ("Others · 6 hand-written, 5 looks")
  const who = entryId.startsWith("buttons~") ? `hand-written buttons (${component.split(" · ")[0]})` : component
  if (check === "Renders") return `${who} doesn't render`
  // the group's own consolidation issue: "Hand-written buttons: hand-written buttons (Others)" says it twice
  if (entryId.startsWith("buttons~") && /^hand-written buttons$/i.test(check)) return `Hand-written buttons to consolidate (${component.split(" · ")[0]})`
  return `${PROBLEM[check] ?? check}: ${who}`
}

/* ───────────────────────── priority (D3) ───────────────────────── */

export const IMPACT_LABEL: Record<Impact, string> = { "broken-task": "Breaks a task", accessibility: "Accessibility", consistency: "Consistency", cosmetic: "Cosmetic" }

/** What a finding costs the user, from its kind: a11y blocks people; layout and missing states at issue level break tasks. */
export function impactOf(kind: FindingKind, severity: Severity): Impact {
  if (kind === "a11y") return "accessibility"
  if (kind === "layout" || kind === "states") return severity === "high" ? "broken-task" : "consistency"
  if (kind === "tokens" || kind === "duplicate" || kind === "structure") return "consistency"
  return "cosmetic"
}
const GRID: Record<Impact, Record<Severity, Priority>> = {
  "broken-task": { high: "P1", medium: "P2", low: "P3" },
  accessibility: { high: "P1", medium: "P2", low: "P3" },
  consistency: { high: "P2", medium: "P3", low: "P4" },
  cosmetic: { high: "P3", medium: "P4", low: "P4" },
}
export const priorityOf = (impact: Impact, severity: Severity): Priority => GRID[impact][severity]
const SEVERITY: Record<string, Severity> = { issue: "high", fail: "high", warn: "medium", info: "low" }

/** Highest priority first; then the one that reaches further (uses, then screens). */
export function byPriority(a: AuditIssue, b: AuditIssue) {
  return a.priority.level.localeCompare(b.priority.level) || b.reach.uses - a.reach.uses || b.reach.screens - a.reach.screens || a.id.localeCompare(b.id)
}

/* ───────────────────────── reproduce ───────────────────────── */

/** One press of a flow's drive, as a person would do it. */
function pressStep(p: string): string {
  const [verb, ...rest] = p.split(":")
  const what = rest.join(":")
  if (verb === "see") return `Wait until “${what.replace(/^tab:/, "")}” shows`
  if (verb === "maybe") return `Press “${what}” if it is there (it is on narrow screens)`
  if (verb === "tab") return `Press the “${what}” tab`
  if (verb === "drag") return "Drag on the map, as the flow describes"
  return `Press “${p}”`
}

function reproduceSteps(project: Project, entry: Entry, screens: AuditIssue["screens"], component: string): string[] {
  const occ = screens
    .map((s) => {
      const [flow, id] = s.key.split("/")
      const screen = project.flows.find((f) => f.id === flow)?.screens.find((x) => x.id === id)
      return screen && { s, screen }
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.screen.drive.length - b.screen.drive.length)[0]
  if (!occ) return [`Open the project canvas (/p/${project.manifest.id}) and select “${entry.title}” on the Components canvas.`, "Look at its Checks tab."]
  return [`Open the app at its “${occ.screen.base}” start (on the canvas: User flows › ${occ.s.flow}).`, ...occ.screen.drive.map(pressStep), `You are on “${occ.s.title}”. Look at ${component}.`]
}

/* ───────────────────────── issues ───────────────────────── */

export type AuditInput = {
  project: Project
  /** Every entry on the Components canvas. */
  entries: Entry[]
  /** The last live check of each entry's current version (from /__canvas/results). */
  results: Record<string, A11yResult | undefined>
  /** What a reviewer settled a finding as (on the canvas, or Intentional here): not an open issue. */
  settled?: (entry: string, text: string, owner?: string) => { state: string; note: string; at?: string } | undefined
  triage?: Record<string, Triage>
  /** Decisions per family of the consistency check (families.ts). */
  families?: FamilyChoices
  /** Entries whose fix is merged: their review notes describe code that is gone. */
  reviewClosed?: (entry: string) => boolean
  statusOf?: (entry: Entry) => Status
}

type Item = { text: string; level: string; ownership?: Ownership; viewports?: string[]; settled?: { state: string; note: string; at?: string }; /** a typed check (lint-…, consistency-…) */ check?: string; /** its rule, when its source says (axe, the live checks): issue types that recognise a finding by its rule need it */ rule?: string }

/** The kind of a finding whose check is typed (the linter's, the consistency check's): not guessed from its words. */
/** A consistency finding names its family and what differs ("Card uses: border differs"), so two of them on a screen read apart. */
function familyTitle(n: { check?: string; text: string }): string | undefined {
  if (!n.check?.startsWith("consistency-")) return
  const m = /^Consistency: (.+?): this one has .* for its (\w+);/.exec(n.text)
  return m ? `${m[1]}: ${m[2]} differs from the family` : undefined
}
function typedKind(n: { check?: string }): FindingKind | null {
  if (n.check === "lint-no-restyle") return "structure"
  if (n.check?.startsWith("lint-")) return "tokens"
  if (n.check?.startsWith("consistency-")) return "duplicate"
  return null
}

export function issuesOf(i: AuditInput): AuditIssue[] {
  const { project } = i
  const out: AuditIssue[] = []
  const taken = new Set<string>()
  // the same screen in several flows is one screen (the Map's nodes)
  const graph = project.flows.length ? screenGraph(project) : null
  const presses = (key: string) => {
    const [flow, id] = key.split("/")
    return project.flows.find((f) => f.id === flow)?.screens.find((s) => s.id === id)?.drive.length ?? 0
  }
  const distinct = (list: Reach["screens"]) => {
    const byNode = new Map<string, Reach["screens"][number]>()
    for (const s of list) {
      const n = graph?.byScreen[s.key] ?? s.key
      const prev = byNode.get(n)
      if (!prev || presses(s.key) < presses(prev.key)) byNode.set(n, s)
    }
    return [...byNode.values()]
  }
  // An issue's id must never move to another component, whatever else is added, removed or reordered (a filed ticket
  // and its tracker key would follow it). The plain name belongs only to the entry whose own id is that name (entry ids
  // are unique, so there is at most one); every other entry adds its entry id, from the outset.
  // Ids from the earlier scheme (a unique name alone) are still read, so their filed tickets keep matching.
  const compact = (x: string) => x.replace(/[^a-z0-9]/g, "")
  const named = new Map<string, number>()
  for (const e of i.entries) {
    const n = slug(componentOf(project, e) ?? e.id)
    named.set(n, (named.get(n) ?? 0) + 1)
  }
  for (const entry of i.entries) {
    const component = componentOf(project, entry) ?? entry.title.replace(/ · new$/, "")
    const name = slug(componentOf(project, entry) ?? entry.id)
    const base = compact(slug(entry.id)) === compact(name) ? name : `${name}~${slug(entry.id)}`
    const legacy = (named.get(name) ?? 0) > 1 ? `${name}~${slug(entry.id)}` : name
    if (taken.has(base)) continue
    taken.add(base)

    // the review's notes, and the live checks (one finding per element and check, whatever the width)
    const groups = new Map<string, { live: boolean; title: string; items: Item[] }>()
    const add = (check: string, live: boolean, title: string, item: Item) => {
      const g = groups.get(check) ?? { live, title, items: [] }
      g.items.push(item)
      groups.set(check, g)
    }
    if (!i.reviewClosed?.(entry.id))
      for (const n of entry.findings ?? []) {
        if (n.level === "info") continue
        const check = checkOf(n)
        add(check, false, familyTitle(n) ?? checkTitle(check, issueOf(n)?.title ?? KIND_LABEL[typedKind(n) ?? kindOf(n)]), { text: n.text, level: n.level, settled: i.settled?.(entry.id, n.text, component), check: n.check, ...(n.rule ? { rule: n.rule } : {}) })
      }
    const live = new Map<string, Item & { check: string }>()
    for (const f of i.results[entry.id]?.findings ?? []) {
      if (f.level !== "fail" && f.level !== "warn") continue
      const text = `Accessibility: ${f.check} ${f.value} on ${f.what}`
      const prev = live.get(text)
      const vp = f.viewport && f.viewport !== "Frame" ? [f.viewport] : []
      live.set(text, { text, check: f.check, ...(f.rule ? { rule: f.rule } : {}), settled: i.settled?.(entry.id, text, f.owner?.name ?? component), level: prev?.level === "fail" || f.level === "fail" ? "fail" : "warn", ownership: prev?.ownership ?? (f.scope ? { owner: f.owner, via: f.via, scope: f.scope, why: f.why } : undefined), viewports: [...(prev?.viewports ?? []), ...vp] })
    }
    for (const it of live.values()) add(slug(it.check), true, it.check, it)

    if (!groups.size) continue
    const reach = componentOf(project, entry) ? reachOf(project, component) : { uses: 0, usedIn: [], parts: [], screens: [] }
    const screens = distinct(reach.screens)
    for (const [check, all] of groups) {
      const id = `${base}.${check}`
      // what is still open makes the issue; when everything in it was settled, it is an intentional one, with the reason
      const open = all.items.filter((x) => !x.settled)
      const settledAs = open.length ? undefined : all.items.find((x) => x.settled)?.settled
      const g = { ...all, items: open.length ? open : all.items }
      const severity: Severity = g.items.some((x) => SEVERITY[x.level] === "high") ? "high" : g.items.some((x) => SEVERITY[x.level] === "medium") ? "medium" : "low"
      const kind = typedKind(g.items[0]) ?? kindOf({ level: "issue", text: g.items[0].text })
      const impact = impactOf(kind, severity)
      const level = priorityOf(impact, severity)
      const first = g.items[0]
      // typed as the Checks tab types it: by its rule when it has one (axe-core's), else by its check and words
      const type = issueOf({ level: (first.level === "fail" ? "issue" : first.level) as Level, text: first.text, check: first.check, ...(first.rule ? { rule: first.rule } : {}) })
      // a consistency finding whose family was decided: kept (settled below), aligned (Autofix), or made a variant (AI)
      const famKey = familyOfCheck(first.check ? slug(first.check) : undefined)
      const famChoice = famKey ? i.families?.[famKey] : undefined
      const famBrief = famChoice ? choiceBrief(famChoice, first.text.replace(/^Consistency: /, "").split(":")[0]) : ""
      const route = famChoice?.choice === "variant" ? "agent" : famChoice?.choice === "align" ? "autofix" : (type?.route ?? OTHER_ROUTE)
      const policies = (type?.policies ?? []).map((p) => POLICIES.find((x) => x.id === p)?.title).filter(Boolean)
      const evidence = g.items.map((x) => (x.viewports?.length ? `${x.text.replace(LIVE, "")} (${[...new Set(x.viewports)].join(", ")})` : x.text.replace(LIVE, "")))
      // (an Intentional saved before it was the canvas's Settle still counts)
      const triage: Triage | undefined = famChoice?.choice === "keep" ? { state: "intentional", note: famChoice.note || "Kept for the whole family", at: famChoice.at, by: "family" } : settledAs ? { state: "intentional", note: settledAs.note, at: settledAs.at ?? "" } : (i.triage?.[id] ?? legacyTriage(i.triage, `${legacy}.${check}`, `${name}.${check}`, entry.id))
      const ownership = g.items.find((x) => x.ownership)?.ownership
      out.push({
        id,
        // kept as it was before the rename: issues already filed elsewhere carry this key
        dedupeKey: `motioncn:${project.manifest.id}:${id}`,
        title: issueTitle(g.title, component, entry.id),
        summary: g.live ? `${g.items.length === 1 ? "One element" : `${g.items.length} elements`} in ${component} ${severity === "high" ? (g.items.length === 1 ? "fails" : "fail") : g.items.length === 1 ? "needs a look for" : "need a look for"} the ${g.title} check.` : g.items[0].text,
        evidence,
        findings: [...g.items.map((x) => x.text), ...(famChoice?.choice === "variant" ? [famBrief] : [])],
        evidenceType: g.live ? "live-check" : "review",
        check,
        kind,
        impact,
        severity,
        priority: { level, rationale: `${IMPACT_LABEL[impact]}, ${severity} severity${reach.uses ? `; used ${reach.uses} time${reach.uses > 1 ? "s" : ""}` : ""}${screens.length ? `, on ${screens.length} screen${screens.length > 1 ? "s" : ""}` : ""}` },
        entry: entry.id,
        entryTitle: entry.title,
        component,
        where: entry.where,
        ...(ownership ? { ownership } : {}),
        reach: { uses: reach.uses, screens: screens.length },
        screens,
        reproduce: reproduceSteps(project, entry, screens, component),
        fix: { route, label: ROUTE[route].label, policies: famChoice ? ["consistency"] : (type?.policies ?? []), type: famChoice ? "consistency" : type?.id, hypothesis: famChoice ? (famChoice.choice === "keep" ? famBrief : `${famBrief} ${ROUTE[route].hint}`) : `${ROUTE[route].hint}${policies.length ? ` Policies: ${policies.join("; ")}.` : ""}` },
        acceptance: g.live
          ? [`The ${g.title} check passes on ${component} at phone, tablet and desktop widths.`, ...(screens.length ? [`It passes on every screen that shows it (${screens.length}).`] : []), "No other check on it starts failing."]
          : [`A rescan (npm run scan ${project.manifest.id}) no longer reports this on ${component}.`, "Its live checks on the canvas still pass.", ...(reach.uses > 1 ? [`Its ${reach.uses} uses still look right.`] : [])],
        status: triage?.state ?? "open",
        ...(triage ? { triage } : {}),
        ...(i.statusOf ? { entryStatus: i.statusOf(entry) } : {}),
        patterns: [],
      })
    }
  }
  return out.sort(byPriority)
}

/**
 * A decision saved under an earlier id. Its own id is read first. A plain-name record also stays with the entry it
 * names, after a same-named component was added. A plain-name record that names no entry is not guessed: once its
 * name is shared, reconcileTriage lists it for someone to reattach.
 */
function legacyTriage(triage: Record<string, Triage> | undefined, legacy: string, plain: string, entry: string): Triage | undefined {
  if (!triage) return undefined
  if (legacy !== plain) {
    const t = triage[plain]
    return triage[legacy] ?? (t?.entry === entry ? t : undefined)
  }
  const t = triage[legacy]
  return t && (!t.entry || t.entry === entry) ? t : undefined
}

/**
 * Saved decisions against the issues. migrate: records found under an earlier id, to save under the issue's own
 * id (with its entry) while the match is still certain. unmatched: records whose issue may still exist under a
 * new id (same name and check), so a person can reattach them. A record whose issue is gone (fixed) is kept quietly.
 */
export function reconcileTriage(issues: AuditIssue[], triage: Record<string, Triage>) {
  const ids = new Set(issues.map((x) => x.id))
  const migrate: Array<{ from: string; to: string; entry: string }> = []
  const unmatched: Array<{ key: string; triage: Triage; candidates: AuditIssue[] }> = []
  for (const [key, t] of Object.entries(triage)) {
    if (ids.has(key)) continue
    const owner = issues.find((x) => x.triage === t)
    if (owner) {
      if (!triage[owner.id]) migrate.push({ from: key, to: owner.id, entry: owner.entry })
      continue
    }
    const dot = key.indexOf(".")
    const [name, check] = [key.slice(0, dot).split("~")[0], key.slice(dot + 1)]
    const candidates = issues.filter((x) => x.check === check && x.id.split(".")[0].split("~")[0] === name && !triage[x.id])
    if (candidates.length) unmatched.push({ key, triage: t, candidates })
  }
  return { migrate, unmatched }
}

/* ───────────────────────── patterns ───────────────────────── */

/** How many components share a check before it is a pattern, worth one fix across all of them. */
export const PATTERN_MIN = 3

/**
 * Issues that recur roll up into patterns: the same check in PATTERN_MIN or more components (one epic, one policy),
 * and the hand-written buttons the consolidation groups. Sets `patterns` on the issues it rolls up.
 */
export function patternsOf(issues: AuditIssue[]): Pattern[] {
  const out: Pattern[] = []
  const top = (list: AuditIssue[]) => list.map((x) => x.priority.level).sort()[0] ?? "P4"
  const byCheck = new Map<string, AuditIssue[]>()
  for (const x of issues) if (!x.entry.startsWith("buttons~")) byCheck.set(x.check, [...(byCheck.get(x.check) ?? []), x])
  for (const [check, list] of byCheck) {
    const components = new Set(list.map((x) => x.component))
    if (components.size < PATTERN_MIN) continue
    // the check, without the component the first issue names ("Raw palette colours: Login" → "Raw palette colours")
    const name = list[0].title.replace(new RegExp(`:\\s*${list[0].component.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "").split(" · ")[0]
    out.push({
      id: `pattern.${check}`,
      kind: "check",
      title: `${name} in ${components.size} components`,
      goal: `Fix ${name.toLowerCase()} once, the same way everywhere, instead of one component at a time.`,
      doneWhen: [`No component on the canvas reports ${name.toLowerCase()}.`, "The fix follows the project's policies, so new components get it right."],
      children: list.map((x) => x.id),
      priority: top(list),
    })
  }
  const buttons = issues.filter((x) => x.entry.startsWith("buttons~"))
  const groups = new Set(buttons.map((x) => x.entry)).size
  if (buttons.length)
    out.push({
      id: "pattern.hand-written-buttons",
      kind: "consolidation",
      title: `Hand-written buttons · ${groups} group${groups > 1 ? "s" : ""}`,
      goal: "Replace buttons written by hand with library variants, following the consolidation plan decided on the canvas.",
      doneWhen: ["Each group's plan is confirmed on the canvas and applied in the repo.", "A rescan finds no hand-written buttons the plan did not keep."],
      children: buttons.map((x) => x.id),
      priority: top(buttons),
    })
  for (const p of out) for (const x of issues) if (p.children.includes(x.id)) x.patterns.push(p.id)
  return out.sort((a, b) => a.priority.localeCompare(b.priority) || b.children.length - a.children.length)
}

/* ───────────────────────── filters ───────────────────────── */

export type AuditFilter = { priority?: Priority[]; impact?: Impact | ""; kind?: FindingKind | ""; status?: AuditIssue["status"] | "all"; q?: string }

export function filterIssues(issues: AuditIssue[], f: AuditFilter): AuditIssue[] {
  const q = f.q?.trim().toLowerCase()
  return issues.filter(
    (x) =>
      (!f.priority?.length || f.priority.includes(x.priority.level)) &&
      (!f.impact || x.impact === f.impact) &&
      (!f.kind || x.kind === f.kind) &&
      ((f.status ?? "open") === "all" || x.status === (f.status ?? "open")) &&
      (!q || `${x.title} ${x.component} ${x.where ?? ""} ${x.id}`.toLowerCase().includes(q)),
  )
}

/** Issues per priority, for the filter chips. */
export const countBy = <K extends string>(issues: AuditIssue[], key: (x: AuditIssue) => K) => issues.reduce((m, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {} as Partial<Record<K, number>>)

/* ───────────────────────── on screens ───────────────────────── */

/** The highest open priority on each Map node (or flow screen), and how many open issues show there. */
export function prioritiesOn(issues: AuditIssue[], toKey: (screenKey: string) => string | undefined = (k) => k) {
  const out: Record<string, { level: Priority; count: number }> = {}
  for (const x of issues) {
    if (x.status !== "open") continue
    for (const k of new Set(x.screens.map((s) => toKey(s.key)).filter((k): k is string => !!k))) {
      const prev = out[k]
      out[k] = { level: !prev || x.priority.level < prev.level ? x.priority.level : prev.level, count: (prev?.count ?? 0) + 1 }
    }
  }
  return out
}
export const nodePriorities = (issues: AuditIssue[], graph: ScreenGraph) => prioritiesOn(issues, (k) => graph.byScreen[k])

export const PRIORITY_STYLE: Record<Priority, string> = {
  P1: SOLID.danger,
  P2: SOFT.warning,
  P3: "text-muted-foreground ring-1 ring-border ring-inset",
  P4: SOFT.neutral,
}
