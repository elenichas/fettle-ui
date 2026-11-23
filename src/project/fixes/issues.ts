/**
 * The issue types the canvas fixes in a component's or screen's Checks, and the buttons each offers. All of it comes
 * from the fix spec (specs/fixes.json, read by src/project/specs/fixes.ts): what each type is, how its findings are
 * recognised, the actions it offers and their words. A finding no type takes goes to the spec's fallback type, which
 * asks the agent.
 *
 * Routes are the spec's action ids: autofix, agent (Ask the agent), edit, name, consolidate, check-by-eye; "other" is
 * a kind nothing can fix (settle only: the settle action's words).
 */
import type { Note } from "../model/types"
import { SOFT } from "@/lib/tones"
import { SPEC, actionById, compileMatcher, offersFor, routeOf, type ActionId, type SpecIssueType } from "../specs/fixes"

export type Route = Exclude<ActionId, "settle" | "by-hand">
export type IssueType = {
  id: string
  title: string
  route: Route
  policies: string[]
  match: (n: Note) => boolean
  /** Everything the spec says about it. */
  spec: SpecIssueType
}

/** A spec action as a route: settle (or by hand) alone is "other", a kind nothing on the canvas can fix. */
const asRoute = (a: ActionId | undefined): Route | "other" => (!a || a === "settle" || a === "by-hand" ? "other" : a)

const toIssue = (t: SpecIssueType): IssueType => {
  const route = routeOf(t)
  const tests = t.match.map(compileMatcher)
  return { id: t.id, title: t.title, route: route.action as Route, policies: route.policies ?? [], match: (n) => tests.some((m) => m(n)), spec: t }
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
 * The issue type of a finding, or null: no type covers it (it goes to the spec's fallback type, OTHER).
 * The types' matchers first, in order; then the rule it says, where the spec lists that rule under one type, so a
 * finding the spec covers never falls through because its words are not the ones a matcher expects.
 */
export const issueOf = (n: Note): IssueType | null => ISSUES.find((i) => i.match(n)) ?? (n.rule ? BY_RULE.get(n.rule) : undefined) ?? null

/** The spec's fallback type: where a finding no other type matches goes. */
export const OTHER: SpecIssueType = SPEC.issueTypes.find((t) => t.fallback)!
/** The route of a finding no type covers: the fallback type's first action. */
export const OTHER_ROUTE: Route | "other" = asRoute(routeOf(OTHER).action)

/**
 * The buttons a group of findings gets, in order: the first is the group's button, the next a second option. When
 * the type's rules cannot act (`rulesCanAct` false: the dry run shows no change, or Autofix is blocked), what the spec
 * offers for that case. Never empty: a kind nothing can fix is ["other"].
 */
export function buttonsFor(type: IssueType | null, rulesCanAct: boolean): Array<Route | "other"> {
  const list = offersFor(type?.spec ?? OTHER, rulesCanAct).map((o) => asRoute(o.action))
  return list.length ? list : ["other"]
}

const ROUTES: Route[] = ["autofix", "agent", "edit", "name", "consolidate", "check-by-eye"]
const settle = actionById("settle")
export const ROUTE = {
  ...(Object.fromEntries(ROUTES.map((r) => [r, { label: actionById(r).label, className: SOFT[actionById(r).tone], hint: actionById(r).hint }])) as Record<Route, { label: string; className: string; hint: string }>),
  other: { label: settle.button ?? settle.label, className: SOFT[settle.tone], hint: settle.hint },
}
