/**
 * Which rule a note is, and so its group (broken, a11y, design), its severity and what it is measured against. The
 * card's badges, the notes under it and the Checks tab are built from it (src/project/model/finding.ts).
 *
 * A note says its rule when its source gave one (the live checks, axe, the scan, the linter). Notes saved before
 * rules existed (an onboarded scan, results kept from an earlier check) are matched by what they say.
 * "info" notes say how a preview was made: they are not findings.
 */
import type { Note } from "./types"
import type { FindingGroup, FindingRule, FindingSeverity, FindingSource } from "./finding"
import { ruleById } from "./rules"
import { SOFT } from "@/lib/tones"

export const GROUPS: Record<FindingGroup, { heading: string; hint: string; dot: string }> = {
  broken: { heading: "Broken", hint: "The preview throws an error, so nothing else about it can be checked until it renders.", dot: "bg-danger" },
  a11y: { heading: "Accessibility", hint: "WCAG and accessibility best practice, checked on the rendered component (contrast, target size, names, keyboard, ARIA, images, structure) and in its code.", dot: "bg-danger" },
  design: { heading: "Design", hint: "The theme, library use and code hygiene: values off the theme, raw colours, restyled or hand-written components, inconsistent with its family, missing states.", dot: "bg-info" },
  logic: { heading: "Logic", hint: "How screens and journeys behave: dead ends, buttons that do nothing, no way back.", dot: "bg-warning" },
}

export const SEVERITY: Record<FindingSeverity, { one: string; many: string; className: string }> = {
  issue: { one: "issue", many: "issues", className: SOFT.danger },
  warning: { one: "warning", many: "warnings", className: SOFT.warning },
  eye: { one: "to check by eye", many: "to check by eye", className: SOFT.warning },
  decide: { one: "to decide", many: "to decide", className: SOFT.neutral },
}

/** The order groups are listed in: what blocks the rest first. */
const ORDER: FindingGroup[] = ["broken", "a11y", "design", "logic"]

/** A live check's label (the "<check>" of "Accessibility: <check> <value> on <what>") → its rule. */
const LIVE: Array<[RegExp, string]> = [
  [/^Renders /, "fettle/renders"],
  [/^Text contrast /, "fettle/contrast"],
  [/^Graphic contrast /, "fettle/nontext"],
  [/^Visual /, "fettle/nontext"],
  [/^Target size /, "fettle/target"],
  [/^Keyboard \d+ Tab stops/, "fettle/roving"],
  [/^Keyboard scrolls but/, "fettle/scroll-focus"],
  [/^Keyboard /, "fettle/keyboard"],
  [/^Focus /, "fettle/dialog-focus"],
  [/^ARIA structure /, "fettle/aria-children"],
  [/^Accessible name /, "fettle/name"],
  [/^Font /, "fettle/font"],
  [/^Fits the screen /, "fettle/reflow"],
  [/^Theme value .* is almost /, "fettle/render-token"],
  [/^Theme value .* is near /, "fettle/render-near"],
  [/^Theme value .* does not follow dark mode/, "fettle/render-dark"],
  [/^Theme value /, "fettle/render-off"],
  [/^Theme /, "fettle/theme-scope"],
  [/^Button style .* renders without its fill/, "fettle/button-restyled"],
  [/^Button style /, "fettle/button-style"],
  // results saved before the button fill check was replaced by the theme's button styles
  [/^Button fill /, "fettle/button-style"],
]

/** The scan's notes on the code, by what they say (scripts/scan-project.mjs, scan-page.mjs; onboarding's review). */
const SCAN: Array<[RegExp, string]> = [
  [/under the \d+px minimum/i, "fettle/small-text"],
  [/clickable div/i, "fettle/clickable-div"],
  [/without alt text/i, "fettle/img-alt"],
  [/hard-coded colou?rs?/i, "fettle/hard-coded-colours"],
  [/another theme's colou?rs/i, "fettle/other-theme-colours"],
  [/colou?rs? not in the .* theme/i, "fettle/off-theme-colours"],
  [/uses none of the .*(tokens|variables)/i, "fettle/no-tokens"],
  [/inline style/i, "fettle/inline-styles"],
  [/sets its own font/i, "fettle/own-font"],
  [/to the type scale/i, "fettle/off-scale-type"],
  [/imports nothing from the component library/i, "fettle/no-library"],
  [/probably left over/i, "fettle/unused-css"],
  [/buttons? written by hand|hand-written/i, "fettle/hand-written-buttons"],
  [/duplicate|same props|cop(y|ies) of|surface styles/i, "fettle/duplicates"],
  [/loading|disabled state|no disabled|pending|missing state|no .* state|only knows|states the code/i, "fettle/missing-states"],
]

/** The rule id a note is about. */
export function ruleIdOf(n: Note): string {
  if (n.rule) return n.rule
  const c = n.check
  if (c?.startsWith("lint-")) return `shadcn-lint/${c.slice(5)}`
  if (c?.startsWith("consistency-")) return "fettle/consistency"
  if (c?.startsWith("theme-")) return `fettle/${c}`
  if (n.text.startsWith("Accessibility: ")) {
    const t = n.text.slice(15)
    // a live check this registry does not name (saved by an older version): accessibility, as live checks were
    return LIVE.find(([re]) => re.test(t))?.[1] ?? "fettle/live"
  }
  return SCAN.find(([re]) => re.test(n.text))?.[1] ?? "fettle/review"
}

export const ruleOf = (n: Note): FindingRule | undefined => ruleById(ruleIdOf(n))

/** The note's group, or "info" for a note that is not a finding. */
export function groupOf(n: Note): FindingGroup | "info" {
  if (n.level === "info") return "info"
  return ruleOf(n)?.group ?? (n.text.startsWith("Accessibility: ") ? "a11y" : "design")
}

/**
 * How bad it is. A source that knows says so (axe's impact). Otherwise: a failed live check is an issue; a live
 * warning is to check by eye (an estimate: text over a photo), except the product's minimum text size, which is
 * measured exactly (a warning). A note on the code is an issue when it says so or when Autofix fixes it; else a warning.
 */
export function severityOf(n: Note): FindingSeverity {
  if (n.severity) return n.severity
  const rule = ruleOf(n)
  if (n.text.startsWith("Accessibility: ")) return n.level === "issue" ? "issue" : rule?.id === "fettle/font" || rule?.id === "fettle/theme-scope" ? "warning" : "eye"
  return n.level === "issue" || rule?.fixBy === "autofix" ? "issue" : "warning"
}

/** What a rule is measured against, in a few words: "WCAG 2.5.8 AA", "best practice", "theme". */
export function refLabel(rule: FindingRule | undefined): string | null {
  if (!rule) return null
  const r = rule.ref
  return r.kind === "wcag" ? `WCAG ${r.criterion} ${r.level}` : r.kind === "best-practice" ? "best practice" : r.kind
}

/** Who found it, in plain words. */
export const SOURCE_LABEL: Record<FindingSource, string> = { fettle: "Fettle", axe: "axe-core", "shadcn-lint": "shadcn lint", study: "study" }

/** How many places a note stands for: what breaks the theme counts the places in the code, not its kinds. */
const weight = (n: Note) => (n.check?.startsWith("theme-") ? n.items?.reduce((c, i) => c + i.count, 0) || 1 : 1)

export type GroupCount = { group: FindingGroup; n: number } & Record<FindingSeverity, number>

/** Each group's open findings, in order, split by severity, leaving out groups with none. */
export function countGroups(notes: Note[]): GroupCount[] {
  const by = new Map<FindingGroup, GroupCount>()
  for (const x of notes) {
    const g = groupOf(x)
    if (g === "info") continue
    const c = by.get(g) ?? { group: g, n: 0, issue: 0, warning: 0, eye: 0, decide: 0 }
    const w = weight(x)
    c[severityOf(x)] += w
    c.n += w
    by.set(g, c)
  }
  return ORDER.filter((g) => by.has(g)).map((g) => by.get(g)!)
}

/**
 * Leaves out what another rule owns (FindingRule.ownedBy), so nothing is counted twice: a note is dropped when its
 * owner's findings are among the notes, or when its owner is a live rule and the live checks ran (`live`).
 */
export function dropOwned(notes: Note[], live: boolean): Note[] {
  const present = new Set(notes.map(ruleIdOf))
  return notes.filter((n) => {
    const owner = ruleOf(n)?.ownedBy
    if (!owner) return true
    if (present.has(owner)) return false
    const o = ruleById(owner)
    const liveOwner = !!o && (o.source === "axe" || ["fettle/font", "fettle/contrast", "fettle/target", "fettle/keyboard", "fettle/scroll-focus"].includes(o.id))
    return !(live && liveOwner && !n.text.startsWith("Accessibility: "))
  })
}

/**
 * Which set of checks a saved result was measured with, kept in the result's "shown" (what the frame showed): when the
 * checks change (axe-core joined Fettle's), a result measured before is checked again, and starts over when saved.
 */
const CHECKS = "#checks-6"
export const withChecks = (shown: string) => `${shown}${CHECKS}`
export const currentChecks = (shown: string | undefined) => !!shown?.endsWith(CHECKS)
