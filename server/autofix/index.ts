/**
 * Autofix: standard, rule-based code fixes for a component draft. No AI: every change follows a rule, so the same
 * input always gives the same output, and each change is reported.
 */
export type { AutofixConfig } from "./types.ts"
export { addClassTo, tagEnd } from "./jsx.ts"
export { growTargets } from "./touch-targets.ts"
export { autofixCode } from "./code/index.ts"
export { restyleByRole } from "./restyle.ts"
export { autofixCssInJs } from "./css-in-js.ts"
export { autofixCss, autofixMarkup, cssControl, cssRules, cssTokenRole } from "./css.ts"
export { type FamilyDeviation, alignClasses, alignToFamilies } from "./consistency.ts"
export { type LintFinding, hueOf, hueToken, lintSwaps } from "./lint-swaps.ts"
export { restoreButtonVariants } from "./button-variant.ts"
export { type AxeAttr, fixAxeAttrs } from "./axe-attrs.ts"
