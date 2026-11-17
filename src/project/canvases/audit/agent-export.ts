/**
 * The agent export: the audit as files an agent can read, verify and file tickets from (exports/<id>/agent/).
 * Built in the browser, because only the browser has the live check results; the dev server writes the files.
 * Pure: the same input gives the same files.
 */
import type { Project } from "@/projects"
import type { DecisionRecord } from "../../model/decisions"
import { IMPACT_LABEL, type AuditIssue, type Pattern, type Triage } from "./audit"
import { SCREEN_KIND_LABEL, type ScreenGraph } from "../map/map"
import type { FamilyChoices } from "./families"

export const EXPORT_SCHEMA = 1

export type ExportInput = {
  project: Project
  issues: AuditIssue[]
  patterns: Pattern[]
  /** The journey map, when the project has flows. */
  graph?: ScreenGraph
  decisions: Record<string, DecisionRecord>
  triage: Record<string, Triage>
  /** How many components had live check results when the export was made. */
  live: { checked: number; total: number; unseen?: number; widths?: Record<string, number>; themes?: Record<string, number> }
  exportedAt: string
  /**
   * Review state that was not saved when the export was made (a failed save, or state that could not be read), when
   * the person chose to export anyway: the export then says it is a local snapshot, not the project's saved state.
   */
  unsaved?: string[]
  /** Earlier decisions the canvas cannot place on one issue (see reconcileTriage): their issues may look open. */
  unmatched?: Array<{ key: string; triage: Triage; candidates: AuditIssue[] }>
  /** Decisions per consistency family (families.ts). */
  families?: FamilyChoices
}

const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n"
/**
 * Where an issue's ticket goes. An issue id can hold characters a file name may not (a component shown in place is
 * "field~place-…"), so the name keeps the safe ones; when anything had to change it ends with a short hash of the
 * real id, so two ids never share a file. The ticket itself says the real id.
 */
export function ticketPath(id: string) {
  let name = id.replace(/[^\w.-]+/g, "-").replace(/^[^\w]+/, "").slice(0, 120)
  if (name !== id || !name) name = `${name.replace(/[.-]+$/, "") || "issue"}--${hashOf(id)}`
  return `tickets/${name}.md`
}
const hashOf = (text: string) => {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h.toString(16).padStart(8, "0")
}

export function buildAgentExport(o: ExportInput): Record<string, string> {
  const { project, issues, patterns } = o
  const id = project.manifest.id
  const open = issues.filter((x) => x.status === "open")
  const count = (level: string) => open.filter((x) => x.priority.level === level).length
  const meta = {
    schema: EXPORT_SCHEMA,
    project: id,
    name: project.manifest.name,
    repo: project.config.repo,
    commit: project.scan.commit,
    scannedAt: project.scan.scannedAt,
    exportedAt: o.exportedAt,
    live: { included: o.live.checked > 0, entries: o.live.checked, of: o.live.total, notOnAnyScreen: o.live.unseen ?? 0, widths: o.live.widths ?? {}, themes: o.live.themes ?? {} },
    counts: { issues: issues.length, open: open.length, P1: count("P1"), P2: count("P2"), P3: count("P3"), P4: count("P4"), patterns: patterns.length },
    /** "saved": every decision in it is saved in the project. "local-unsaved": some are only in the exporter's browser. */
    state: o.unsaved?.length ? ("local-unsaved" as const) : ("saved" as const),
    ...(o.unsaved?.length ? { unsaved: o.unsaved } : {}),
    ...(o.unmatched?.length ? { unmatchedDecisions: o.unmatched.map((u) => ({ savedAs: u.key, ...u.triage, mayBelongTo: u.candidates.map((c) => c.id) })) } : {}),
  }
  const warning = o.unsaved?.length
    ? [`> **Not the project's saved state.** When this was exported, these were not saved: ${o.unsaved.join("; ")}. Decisions (intentional, filed, settled) in it may not be what the project has. Check the canvas before acting on them.`, ""]
    : []
  if (o.unmatched?.length)
    warning.push(
      `> **${o.unmatched.length === 1 ? "One earlier decision is" : `${o.unmatched.length} earlier decisions are`} not attached to an issue** (saved before same-named components were told apart). Until someone reattaches ${o.unmatched.length === 1 ? "it" : "them"} on the canvas, ${o.unmatched.length === 1 ? "its issues show" : "their issues show"} as open: ${o.unmatched.map((u) => `${u.triage.state}${u.triage.url ? ` (${u.triage.url})` : ""} may belong to ${u.candidates.map((c) => c.id).join(" or ")}`).join("; ")}. Do not file those again: see \`meta.unmatchedDecisions\`.`,
      "",
    )
  const scan = project.scan as unknown as { lint?: { ran: boolean; tool: string; version?: string; reason?: string; findings: unknown[] }; consistency?: { families: unknown[]; deviations: unknown[] } }
  const files: Record<string, string> = {}

  files["llms.txt"] = [
    `# ${project.manifest.name}: design and accessibility issues`,
    "",
    `> Issues found by the Fettle UI project canvas in ${project.config.repo} at commit ${meta.commit}, exported ${meta.exportedAt}.`,
    ...warning,
    `> ${meta.counts.open} open (P1 ${meta.counts.P1}, P2 ${meta.counts.P2}, P3 ${meta.counts.P3}, P4 ${meta.counts.P4}). Live checks were included for ${meta.live.entries} of ${meta.live.of} components${meta.live.entries < meta.live.of ? "; the rest carry review and scan findings only" : ""}${Object.keys(meta.live.widths).length ? ` (checked at ${Object.entries(meta.live.widths).map(([w, n]) => `${w}: ${n}`).join(", ")})` : ""}.`,
    "",
    "## Start here",
    "- README.md: what the files are, and how to work through them",
    "- issues-index.json: one row per issue (id, priority, title, component, status, ticket file), highest priority first",
    "- tickets/<id>.md: one ready-to-file ticket per issue",
    "",
    "## Data",
    "- issues.json / issues.jsonl: every issue with evidence, ownership, screens, reproduce steps, fix and acceptance",
    "- patterns.json: issues that recur across components, as suggested epics",
    ...(o.graph ? ["- screens.json: every screen of the app (the journey map), its kind, and how to reach it", "- journeys.json: the user flows, step by step, with the code that moves the user"] : []),
    "- decisions.json: what reviewers decided on the canvas, and issues already triaged (intentional or filed)",
    ...(scan.lint || scan.consistency ? ["- code-checks.json: every finding of the design-system linter (@shadcn/lint) and the consistency check, file and line, including files not on the canvas"] : []),
    "",
  ].join("\n")

  files["README.md"] = [
    `# Agent export: ${project.manifest.name}`,
    "",
    `Exported from the Fettle UI project canvas (\`/p/${id}\`) on ${meta.exportedAt}. Repo \`${project.config.repo}\` at commit \`${meta.commit}\`.`,
    "",
    ...warning,
    "## How to work through it",
    "",
    "1. Read `issues-index.json`. It is sorted by priority: P1 first, then the issues that reach most uses and screens.",
    "2. For each open issue, read its ticket in `tickets/`. Verify it before filing: follow its steps, and check the cited file and line still say what the evidence says. The repo may have moved on since the scan.",
    "3. Search your tracker for its `dedupeKey` before filing. The same issue always has the same key, across exports.",
    "4. File it with the ticket's text, or fix it if you were asked to. Issues in a pattern (`patterns.json`) are best fixed together, the same way.",
    "5. Skip issues whose status is `intentional` or `filed`: a person already decided them.",
    "",
    "## Priority",
    "",
    "| Impact | high | medium | low |",
    "|---|---|---|---|",
    "| Breaks a task, Accessibility | P1 | P2 | P3 |",
    "| Consistency | P2 | P3 | P4 |",
    "| Cosmetic | P3 | P4 | P4 |",
    "",
    "Severity comes from the finding: a failed check or an issue is high, a warning (check by eye) is medium.",
    "",
    "## Fix routes",
    "",
    "- Autofix: the canvas's rules can fix it, following the project's policies.",
    "- AI fix: it changes how code behaves, or needs a choice the rules cannot make.",
    "- Consolidate: copies of a library component; decide a plan, then apply it as one change.",
    "- Check by eye: only a person can tell (text over a photo).",
    "",
    "## Coverage",
    "",
    meta.live.included
      ? `Live accessibility checks ran in the browser for ${meta.live.entries} of ${meta.live.of} components. Components without live results carry their review notes and scan findings only.`
      : "No live accessibility checks were included: the export was made before the canvas checked any component. Findings come from the review and the scanner only.",
    "",
  ].join("\n")

  // the scan's code checks in full: the design-system linter and the consistency check, also in files the canvas does
  // not show (pages, helpers), so nothing they found is lost on the way to an agent
  if (scan.lint || scan.consistency) {
    files["code-checks.json"] = json({
      meta: { project: id, commit: meta.commit },
      lint: scan.lint ? { tool: scan.lint.tool, version: scan.lint.version ?? null, ran: scan.lint.ran, reason: scan.lint.reason ?? null, findings: scan.lint.findings } : null,
      consistency: scan.consistency ?? null,
      // one decision for a whole family: align (Autofix), keep (intended), or make it a named variant
      familyDecisions: o.families ?? {},
    })
  }
  const row = (x: AuditIssue) => ({ id: x.id, priority: x.priority.level, impact: x.impact, title: x.title, component: x.component, where: x.where ?? null, status: x.status, patterns: x.patterns, ticket: ticketPath(x.id), dedupeKey: x.dedupeKey })
  files["issues-index.json"] = json({ meta, issues: issues.map(row) })
  const record = (x: AuditIssue) => ({ ...x, ticket: ticketPath(x.id) })
  files["issues.json"] = json({ meta, issues: issues.map(record) })
  files["issues.jsonl"] = issues.map((x) => JSON.stringify(record(x))).join("\n") + (issues.length ? "\n" : "")
  files["patterns.json"] = json({ meta, patterns })
  if (o.graph) {
    const g = o.graph
    files["screens.json"] = json({
      meta,
      coverage: g.coverage,
      screens: g.nodes.map((n) => ({ id: n.id, title: n.title, kind: n.kind, kindGuessed: n.kindGuessed, component: n.component ?? null, onCanvas: !n.terminal, start: n.terminal ? null : { preview: n.base, presses: n.drive }, flows: n.at })),
      edges: g.edges.map((e) => ({ from: e.from, to: e.to, action: e.action, state: e.state, code: e.vias, flows: e.flows })),
      gaps: g.gaps,
    })
    files["journeys.json"] = json({ meta, flows: project.flows.map((f) => ({ ...f, screens: f.screens.map((s) => ({ ...s, node: g.byScreen[`${f.id}/${s.id}`] })) })) })
  }
  files["decisions.json"] = json({ meta, decisions: o.decisions, triage: o.triage })
  for (const x of issues) files[ticketPath(x.id)] = ticket(x, o.graph)
  return files
}

/** One issue as a ticket to file: what, where, how to see it, how to fix it, when it is done. */
export function ticket(x: AuditIssue, graph?: ScreenGraph): string {
  const kind = (key: string) => {
    const n = graph?.nodes.find((n) => n.id === graph.byScreen[key])
    return n ? ` (${SCREEN_KIND_LABEL[n.kind].toLowerCase()})` : ""
  }
  const own = x.ownership
  const owner =
    own?.scope === "usage" && own.via
      ? `Where it is used: ${own.via.name} (${own.via.file}:${own.via.line}) overrides ${own.owner?.name ?? "a library component"}. Fix it there.`
      : own?.owner
        ? `In the component: ${own.owner.name} (${own.owner.file}:${own.owner.line}). Every use gets the fix.`
        : null
  return [
    `# ${x.title}`,
    "",
    `- **Priority:** ${x.priority.level} (${x.priority.rationale})`,
    `- **Impact:** ${IMPACT_LABEL[x.impact]} · **Severity:** ${x.severity}`,
    `- **Status:** ${x.status}${x.triage?.url ? ` (${x.triage.url})` : ""}${x.triage?.note ? ` (“${x.triage.note}”)` : ""}`,
    `- **dedupeKey:** \`${x.dedupeKey}\``,
    `- **Issue id:** \`${x.id}\`${x.patterns.length ? ` · part of ${x.patterns.map((p) => `\`${p}\``).join(", ")}` : ""}`,
    "",
    "## Summary",
    "",
    x.summary,
    "",
    `## Evidence (${x.evidenceType === "live-check" ? "live check in the browser" : "review and scan"})`,
    "",
    ...x.evidence.map((e) => `- ${e}`),
    "",
    "## Where",
    "",
    `- Component: ${x.component}${x.where ? ` (\`${x.where}\`)` : ""}`,
    ...(owner ? [`- ${owner}`] : []),
    `- Reach: ${x.reach.uses} use${x.reach.uses === 1 ? "" : "s"} in the repo, on ${x.reach.screens} screen${x.reach.screens === 1 ? "" : "s"}`,
    "",
    "## Affected screens",
    "",
    ...(x.screens.length ? x.screens.map((s) => `- ${s.title}${kind(s.key)}, in “${s.flow}”`) : ["- Not on a mapped screen (shown on its own on the Components canvas)."]),
    "",
    "## Steps to see it",
    "",
    ...x.reproduce.map((s, i) => `${i + 1}. ${s}`),
    "",
    `## Fix (${x.fix.label})`,
    "",
    x.fix.hypothesis,
    "",
    "## Acceptance criteria",
    "",
    ...x.acceptance.map((a) => `- [ ] ${a}`),
    "",
    "## Verify before filing",
    "",
    "- [ ] Follow the steps: the problem is still there on the current main.",
    `- [ ] ${x.where ? `\`${x.where}\` still holds the code the evidence describes.` : "The component still exists and looks as described."}`,
    `- [ ] No open ticket already has the dedupeKey \`${x.dedupeKey}\`.`,
    "- [ ] It is not intended: no note in the design system or the repo says it should be this way.",
    "",
  ].join("\n")
}
