/** Every rule the canvas knows, by id (src/project/model/finding.ts): accessibility, design, journeys and studies. */
import type { FindingRule } from "../finding"
import { A11Y_RULES } from "./a11y"
import { DESIGN_RULES } from "./design"
import { LOGIC_RULES } from "./logic"
import { studyRules } from "./study"

export const RULES: FindingRule[] = [...A11Y_RULES, ...DESIGN_RULES, ...LOGIC_RULES, ...studyRules]

const BY_ID = new Map(RULES.map((r) => [r.id, r]))
export const ruleById = (id: string | undefined): FindingRule | undefined => (id ? BY_ID.get(id) : undefined)
