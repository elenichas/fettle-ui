/**
 * Every finding rule, by stream. TEMPORARY on the studies branch: it lists only Studies' rules. The combined index
 * (a11y, design, logic, study) is written when the branches are merged.
 */
import type { FindingRule } from "../finding"
import { studyRules } from "./study"

const RULES: FindingRule[] = [...studyRules]
export const ruleById = (id: string) => RULES.find((r) => r.id === id)
