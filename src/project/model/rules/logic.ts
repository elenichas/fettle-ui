/**
 * Stream B's rules: the logic checks on screens and journeys (src/project/canvases/flows/flow-logic.ts), as the
 * shared finding model knows them. Group logic, measured against the journey; never on a component's badges.
 */
import { LOGIC_CHECKS, type LogicCheck } from "../../canvases/flows/flow-logic"
import type { FindingFixBy, FindingRule } from "../finding"

/**
 * Who can fix each: Autofix for one action given one name; AI for the ones that need judgment, a way back and a
 * confirmation among them (made like the app's own, from its other screens); a person for the rest.
 */
const FIX_BY: Record<LogicCheck, FindingFixBy> = {
  "no-way-back": "ai",
  "no-confirm": "ai",
  "dead-end": "ai",
  inert: "ai",
  "no-submit": "ai",
  "same-name": "ai",
  ambiguous: "ai",
  stacked: "ai",
  deep: "ai",
  "broken-exit": "hand",
  "no-counterpart": "ai",
  "inconsistent-label": "autofix",
  "missing-states": "ai",
  "no-feedback": "ai",
  "inconsistent-steps": "autofix",
  "no-progress": "ai",
  unreached: "hand",
  friction: "ai",
}

export const LOGIC_RULES: FindingRule[] = (Object.keys(LOGIC_CHECKS) as LogicCheck[]).map((check) => ({
  // journey checks have their own ids: a component can have a rule of the same name (missing-states)
  id: `fettle/journey-${check}`,
  group: "logic",
  source: "fettle",
  label: LOGIC_CHECKS[check].label,
  ref: { kind: "journey" },
  fixBy: FIX_BY[check],
}))
