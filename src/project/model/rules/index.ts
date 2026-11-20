/** Every rule the canvas knows, by id (src/project/model/finding.ts). Each stream adds its own file here. */
import type { FindingRule } from "../finding"
import { A11Y_RULES } from "./a11y"
import { DESIGN_RULES } from "./design"

export const RULES: FindingRule[] = [...A11Y_RULES, ...DESIGN_RULES]

const BY_ID = new Map(RULES.map((r) => [r.id, r]))
export const ruleById = (id: string | undefined): FindingRule | undefined => (id ? BY_ID.get(id) : undefined)
