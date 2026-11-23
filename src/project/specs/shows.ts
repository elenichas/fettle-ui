/**
 * What the app does about an issue type, in plain sentences, from the spec alone: the buttons its findings get, each
 * with the one sentence the spec writes for it (its condition said once, in the offer's `when`). Shared by the Specs
 * canvas and docs/specs/fixes.md, so both say what Checks does (issues.ts buttonsFor reads the same offers).
 */
import { offersFor, routeOf, runsRules, type FixSpec, type Offer, type SpecAction, type SpecIssueType } from "./fixes"

export type Said = { button: string; action: SpecAction; when: string }

export function whatTheAppDoes(t: SpecIssueType, spec: FixSpec): Said[] {
  const action = (id: string) => spec.actions.find((a) => a.id === id)!
  const say = (o: Offer, when = o.when): Said => ({ button: action(o.action).button ?? action(o.action).label, action: action(o.action), when })
  const route = routeOf(t)
  // in Checks, Autofix's button also says how many, and each finding has its own
  const autofix = (o: Offer) =>
    [o.when, o.policies?.length ? `Its policies: ${o.policies.join(", ")}.` : "", o.action === "autofix" && (t.shownIn ?? "checks") === "checks" ? "With several findings it reads “Autofix these N”, and each finding has its own Autofix." : ""].filter(Boolean).join(" ")
  const out: Said[] = runsRules(t) ? [say(route, autofix(route)), ...offersFor(t, false).map((o) => say(o))] : offersFor(t, true).map((o) => say(o))
  if (!out.length) out.push(say({ action: "settle", when: "" }, "Nothing on the canvas can fix this kind, the agent included."))
  return out
}
