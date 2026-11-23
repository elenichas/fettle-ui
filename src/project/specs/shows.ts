/**
 * What the app does about an issue type, in plain sentences, from the spec alone: the buttons its findings get and
 * when. Shared by the Specs canvas and docs/specs/fixes.md, so both say what Checks does (issues.ts buttonsFor reads
 * the same offers).
 */
import { offersFor, routeOf, runsRules, type FixSpec, type Offer, type SpecAction, type SpecIssueType } from "./fixes"

export type Said = { button: string; action: SpecAction; when: string }

export function whatTheAppDoes(t: SpecIssueType, spec: FixSpec): Said[] {
  const action = (id: string) => spec.actions.find((a) => a.id === id)!
  const say = (o: Offer, when: string): Said => ({ button: action(o.action).button ?? action(o.action).label, action: action(o.action), when })
  const out: Said[] = []
  const route = routeOf(t)
  if (runsRules(t)) {
    const policies = route.policies?.length ? ` under ${route.policies.join(", ")}` : ""
    out.push(say(route, route.action === "check-by-eye" ? `Always. When a dry run shows the rules would strengthen a scrim${policies}, it runs Autofix first.` : `When a dry run shows the rules would change something${policies}. With several findings it reads “Autofix these N”, and each finding has its own Autofix.`))
    offersFor(t, false).forEach((o, i) => out.push(say(o, `${i === 0 ? "Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked)" : "Beside it, a second option"}: ${o.when}`)))
  } else {
    offersFor(t, true).forEach((o, i) => out.push(say(o, `${i === 0 ? "" : "Beside it, a second option: "}${o.when}`)))
  }
  if (!out.length) out.push(say({ action: "settle", when: "" }, "Nothing on the canvas can fix this kind, the agent included."))
  return out
}
