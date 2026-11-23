/**
 * The fix spec (specs/fixes.json), typed: every kind of problem the canvas knows, the actions it offers for each, the
 * explanations shown under findings and the fix policies. The app reads these from here and nowhere else:
 * fixes/issues.ts (issue types and routes), model/rules/explain.ts (why and how to fix), fixes/policies.ts (policies),
 * the Audit's plain words and the Specs canvas. Its schema is specs/fixes.schema.json; npm run specs:check checks it.
 */
import raw from "../../../specs/fixes.json" with { type: "json" }
import type { FindingFixBy, FindingGroup, FindingSeverity } from "../model/finding.ts"

export type ActionId = "autofix" | "agent" | "edit" | "name" | "consolidate" | "check-by-eye" | "by-hand" | "settle"
export type Tone = "info" | "brand" | "neutral" | "warning"

export type Implementation = { id: string; fn?: string; file?: string; route?: string; runBy: string; policies?: string[]; does: string }

export type SpecAction = {
  id: ActionId
  label: string
  /** The button's words when they differ from the label. */
  button?: string
  by: "rules" | "agent" | "person"
  ai: boolean
  fixBy: FindingFixBy
  tone: Tone
  icon: string
  hint: string
  about: string
  /** Said in place of an explanation's Autofix sentences when this action is offered instead. */
  insteadOfAutofix?: string
  rulesActHint?: string
  rulesCannotActHint?: string
  /** The words explanations use for it. */
  mentionedAs: string[]
  implementation: Implementation[]
}

export type Matcher = { rule?: string; check?: string; level?: "issue" | "warn" | "info"; text?: string | string[] }
export type Offer = { action: ActionId; if?: "rules-cannot-act"; policies?: string[]; steps?: string[]; when: string }
export type Explanation = { why: string; fix: string }
export type Example = { rule: string; level: "issue" | "warn" | "info"; check?: string; text: string }

export type SpecIssueType = {
  id: string
  group?: FindingGroup
  subtype: string
  title: string
  about: string
  fallback?: true
  shownIn?: "checks" | "journeys" | "studies"
  severity: FindingSeverity
  rules: string[]
  /** What its rules are measured against: "WCAG 1.4.3 AA", "best practice", "theme", "journey". */
  measuredAgainst: string[]
  match: Matcher[]
  recommended: { action: ActionId; policy?: string; text?: string }
  actions: Offer[]
  says?: Array<{ if?: Record<string, string>; text: string }>
  explanations: Record<string, Explanation>
  examples: Example[]
}

export type PolicyOption = { id: string; label: string; rule: string; /** The rule for a project styled with plain CSS, when it differs. */ css?: string }
/** How a project writes its styles (config.autofix.styling; Tailwind when not set). */
export type Styling = "tailwind" | "css-in-js" | "css"
export type Policy = {
  id: string
  area: "Accessibility" | "Theme" | "Consolidation" | "Behaviour"
  title: string
  /** The problem it covers, as findings describe it. */
  problem: string
  options: PolicyOption[]
  /** The option used when the project has not chosen one. */
  default: string
  /** Autofix's rules carry it out; otherwise it guides the agent and Send to repo only. */
  autofix: boolean
  /** Only meaningful for this styling (Tailwind's opacity and glass utilities, say); left out for other projects. */
  only?: Styling
}

export type FixSpec = { version: 1; actions: SpecAction[]; issueTypes: SpecIssueType[]; policies: Policy[] }

export const SPEC = raw as unknown as FixSpec

const ACTION_BY_ID = new Map(SPEC.actions.map((a) => [a.id, a]))
export const actionById = (id: ActionId): SpecAction => {
  const a = ACTION_BY_ID.get(id)
  if (!a) throw new Error(`The fix spec has no action "${id}" (specs/fixes.json)`)
  return a
}

/** "/source/flags", as the spec writes a regular expression. */
export function regexOf(s: string): RegExp {
  const m = /^\/(.+)\/([gimsuy]*)$/s.exec(s)
  if (!m) throw new Error(`Not a /regex/ in the fix spec: ${s}`)
  return new RegExp(m[1], m[2])
}

type Testable = { rule?: string; check?: string; level: string; text: string }
/** A matcher as one test: every key given must hold. */
export function compileMatcher(m: Matcher): (n: Testable) => boolean {
  const rule = m.rule ? regexOf(m.rule) : null
  const check = m.check ? regexOf(m.check) : null
  const texts = (m.text === undefined ? [] : Array.isArray(m.text) ? m.text : [m.text]).map(regexOf)
  return (n) => (!rule || rule.test(n.rule ?? "")) && (!check || check.test(n.check ?? "")) && (!m.level || n.level === m.level) && texts.every((re) => re.test(n.text))
}

/** The action a type's findings take: the first offered without a condition. */
export const routeOf = (t: SpecIssueType): Offer => t.actions.find((a) => !a.if) ?? t.actions[0]
/** What is offered instead when the rules have nothing to change for it. */
export const fallbackOf = (t: SpecIssueType): Offer | undefined => t.actions.find((a) => a.if === "rules-cannot-act")

/** Whether a type's first action runs the rules, so what it offers depends on whether they can act. */
export const runsRules = (t: SpecIssueType) => routeOf(t).action === "autofix" || routeOf(t).action === "check-by-eye"

/**
 * The buttons a type's findings get, in order (the first is the group's button), as the spec says: its offers without
 * a condition; when its rules cannot act, those for that case instead. Settle is on every finding and not listed.
 */
export const offersFor = (t: SpecIssueType, rulesCanAct: boolean): Offer[] =>
  t.actions.filter((o) => o.action !== "settle" && (runsRules(t) && !rulesCanAct ? o.if === "rules-cannot-act" : !o.if))

/** Every rule's explanation, by rule id. */
export const EXPLANATIONS: Record<string, Explanation> = Object.assign({}, ...SPEC.issueTypes.map((t) => t.explanations))

