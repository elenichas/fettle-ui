/**
 * What every finding says about itself, whichever check or tool made it. The one shape behind the badges
 * (Broken, a11y, design on components; logic on screens and journeys), the Checks tab, Journeys and Studies.
 *
 * SHARED CONTRACT: this file is created byte-for-byte identical on three branches (axe-badges, journeys,
 * studies). Do not edit it on your branch. If you need a change, report it to the coordinator.
 */

/** The question a finding answers. Components show broken, a11y and design; screens and journeys add logic. */
export type FindingGroup = "broken" | "a11y" | "design" | "logic"

/** Who found it. Shown in the finding's detail, never as its own badge. */
export type FindingSource = "fettle" | "axe" | "shadcn-lint" | "study"

/**
 * How bad it is. issue: counts in the badge. warning: shown, counts in the hover. eye: only a person can judge it.
 * decide: no fix is obvious (a value with no close theme token): add it to the theme, or keep it.
 */
export type FindingSeverity = "issue" | "warning" | "eye" | "decide"

/** Who can fix it. autofix: the rules, no AI. ai: AI fix. hand: a person, in the Edit tab or the repo. none: nothing to fix. */
export type FindingFixBy = "autofix" | "ai" | "hand" | "none"

/** What it is measured against. */
export type FindingRef =
  | { kind: "wcag"; criterion: string; level: "A" | "AA" | "AAA" }
  | { kind: "best-practice" }
  | { kind: "theme" }
  | { kind: "journey" }

/** One rule, as the registry knows it. `id` is stable: "<source>/<rule>", e.g. "axe/label", "fettle/contrast". */
export type FindingRule = {
  id: string
  group: FindingGroup
  source: FindingSource
  /** Plain words, as shown on the canvas. */
  label: string
  ref: FindingRef
  fixBy: FindingFixBy
  /** Where to read more (axe's help page, a WCAG understanding page). */
  helpUrl?: string
  /** When two tools find the same problem, the rule that owns it; this one's findings are dropped. */
  ownedBy?: string
  /** Why it matters to the people using the app, in plain words (rules/explain.ts). */
  why?: string
  /** How to fix it, and how to try it yourself where there is a way. */
  fix?: string
}

/** Why something was set aside. The same everywhere it can be set aside. */
export type SettleReason = "intentional" | "not-real" | "filed"

export type Settled = { reason: SettleReason; note?: string; url?: string; by?: string; at: string }
