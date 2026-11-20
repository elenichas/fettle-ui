/**
 * Every rule the canvas knows. TEMPORARY on the journeys branch: only stream B's logic rules. The coordinator
 * writes the combined index (a11y, design, logic, study) at the merge.
 */
import { LOGIC_RULES } from "./logic"
import type { FindingRule } from "../finding"

export const RULES: FindingRule[] = [...LOGIC_RULES]
