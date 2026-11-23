/**
 * The issue types the canvas fixes in a component's or screen's Checks, and the one route each takes. All of it comes
 * from the fix spec (specs/fixes.json, read by src/project/specs/fixes.ts): what each type is, how its findings are
 * recognised, the actions it offers and their words. It covers a few types well rather than everything loosely:
 * anything else is a note to settle or to change with written instructions (the spec's fallback type).
 *
 * Routes are the spec's action ids: autofix, agent (AI fix), edit, name, consolidate, check-by-eye.
 */
import type { Note } from "../model/types"
import { SOFT } from "@/lib/tones"
import { SPEC, actionById, compileMatcher, fallbackOf, routeOf, type ActionId, type SpecIssueType } from "../specs/fixes"

export type Route = Exclude<ActionId, "settle" | "by-hand">
export type IssueType = {
  id: string
  title: string
  route: Route
  policies: string[]
  /** when the rules cannot act: a small visual change a person makes in the Edit tab, not a job for AI */
  byHand?: boolean
  match: (n: Note) => boolean
  /** Everything the spec says about it. */
  spec: SpecIssueType
}

const toIssue = (t: SpecIssueType): IssueType => {
  const route = routeOf(t)
  const tests = t.match.map(compileMatcher)
  return { id: t.id, title: t.title, route: route.action as Route, policies: route.policies ?? [], ...(route.action === "autofix" && fallbackOf(t)?.action === "edit" ? { byHand: true } : {}), match: (n) => tests.some((m) => m(n)), spec: t }
}

/** The types a component's or screen's Checks group findings by, in the order they are tried. */
export const ISSUES: IssueType[] = SPEC.issueTypes.filter((t) => !t.fallback && (t.shownIn ?? "checks") === "checks").map(toIssue)

/** Each rule the spec lists under exactly one Checks type: that type (a rule listed under two is told apart by its matchers). */
const BY_RULE = new Map(
  [...new Set(ISSUES.flatMap((i) => i.spec.rules))].flatMap((r) => {
    const types = ISSUES.filter((i) => i.spec.rules.includes(r))
    return types.length === 1 ? [[r, types[0]] as const] : []
  }),
)

/**
 * The issue type of a finding, or null: outside version 1's scope (settle it, or change it with written instructions).
 * The types' matchers first, in order; then the rule it says, where the spec lists that rule under one type, so a
 * finding the spec covers never falls through because its words are not the ones a matcher expects.
 */
export const issueOf = (n: Note): IssueType | null => ISSUES.find((i) => i.match(n)) ?? (n.rule ? BY_RULE.get(n.rule) : undefined) ?? null

/** The spec's fallback type: where a finding no other type matches goes. */
export const OTHER: SpecIssueType = SPEC.issueTypes.find((t) => t.fallback)!

const ROUTES: Route[] = ["autofix", "agent", "edit", "name", "consolidate", "check-by-eye"]
export const ROUTE = {
  ...(Object.fromEntries(ROUTES.map((r) => [r, { label: actionById(r).label, className: SOFT[actionById(r).tone], hint: actionById(r).hint }])) as Record<Route, { label: string; className: string; hint: string }>),
  other: { label: OTHER.display!.button, className: SOFT[OTHER.display!.tone], hint: OTHER.display!.hint },
}
