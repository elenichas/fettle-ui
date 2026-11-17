/**
 * shadcn's design-system linter (@shadcn/lint), run by the scan (scripts/ui-lint.mjs): its findings, attached to the
 * component whose code they are in, as findings like the scan's own. No AI involved.
 */
import type { Level, Note } from "./types"
import { familyCheck, familyKey } from "../canvases/audit/families"

export type LintFinding = { file: string; line: number; column: number; rule: string; message: string; hint?: string }
export type ScanLint = {
  ran: boolean
  tool: string
  version?: string
  reason?: string
  findings: LintFinding[]
  /** The linter did not run on this scan: these findings are what it found at an earlier commit, kept so they do not vanish. */
  stale?: { commit: string; version?: string | null }
}
/**
 * An arbitrary value that has no step on any scale to move to: a CSS variable or function (var, calc, env, min, max,
 * clamp), a viewport unit, a list of transitioned properties, a grid template, a press-scale fraction. The linter
 * flags them with no replacement to offer, so reporting each as something to fix or settle is noise, not a finding.
 * They are left out of Checks and the Audit (and counted, see idiomCount); the raw list stays in the agent export.
 */
export function isIdiom(f: LintFinding): boolean {
  if (f.rule !== "no-arbitrary-values" || /Use "[^"]+" instead|Nearest on the scale/.test(f.message)) return false
  const cls = /^"([^"]+)"/.exec(f.message)?.[1] ?? ""
  const value = /\[(.*)\]$/.exec(cls)?.[1] ?? ""
  return (
    /(?:^|[^\w-])(?:var|calc|env|min|max|clamp)\(/.test(value) ||
    /^--/.test(value) ||
    /\d(?:s|d|l)?v[hw]$/.test(value) ||
    /(?:^|:)(?:transition|grid-cols|grid-rows|grid-areas|will-change|content)-\[/.test(cls) ||
    /(?:^|:)scale-\[0?\.\d+\]$/.test(cls)
  )
}
/** How many of the linter's findings are such idioms (said next to the lint count, so the numbers add up). */
export const idiomCount = (lint?: ScanLint) => (lint ? lint.findings.filter(isIdiom).length : 0)

/** There are lint findings to show: from this scan, or kept (stale) from the last scan the linter ran on. */
export const hasLint = (lint?: ScanLint): lint is ScanLint => !!lint && (lint.ran || (!!lint.stale && lint.findings.length > 0))

/** Each rule: what to call it and how serious it is. */
export const LINT_RULES: Record<string, { title: string; level: Level }> = {
  "no-raw-colors": { title: "Raw palette colours", level: "issue" },
  "no-arbitrary-values": { title: "Arbitrary values", level: "warn" },
  "no-inline-styles": { title: "Inline styles", level: "warn" },
  "no-restyle": { title: "Library component restyled", level: "warn" },
  "no-unknown-classes": { title: "Classes Tailwind cannot generate", level: "issue" },
  "require-static-classes": { title: "Classes built at runtime", level: "warn" },
}
export const LINT = "Lint: "

/**
 * The findings inside one component: its file, from its line to the next component's in that file. components: every
 * component the scan found (name, file, line); where: the entry's "file:line".
 */
export function lintNotes(lint: ScanLint | undefined, components: Array<{ file: string; line: number }>, where: string | undefined, files?: string[]): Note[] {
  if (!hasLint(lint) || (!where && !files?.length)) return []
  return lint.findings
    .filter((f) => !isIdiom(f) && within(f, components, where, files))
    .map((f) => ({ level: LINT_RULES[f.rule]?.level ?? "warn", text: `${LINT}${f.message}`, where: `${f.file}:${f.line}`, check: `lint-${f.rule}` }))
}

/** How many findings are in components on the canvas, and how many elsewhere (pages, files with no component). */
export function lintCoverage(lint: ScanLint | undefined, placed: number) {
  const total = hasLint(lint) ? lint.findings.filter((f) => !isIdiom(f)).length : 0
  return { total, placed, elsewhere: Math.max(0, total - placed) }
}

/** A consistency difference (scripts/consistency.mjs), as the scan saves it. */
export type ScanDeviation = { family: string; label: string; prop: string; value: string; majority: string; agree: number; of: number; file: string; line: number; cls: string }

/** Which findings sit in a component's code (from its line to the next component's) or in whole files (a screen's). */
export function within(f: { file: string; line: number }, components: Array<{ file: string; line: number }>, where?: string, files?: string[]) {
  if (files?.includes(f.file)) return true
  if (!where) return false
  const [file, at] = [where.replace(/:\d+$/, ""), Number(where.match(/:(\d+)$/)?.[1] ?? 1)]
  const next = components.filter((c) => c.file === file && c.line > at).map((c) => c.line).sort((a, b) => a - b)[0] ?? Infinity
  return f.file === file && f.line >= at && f.line < next
}

/** The consistency differences in a component or screen, as findings. */
export function consistencyNotes(deviations: ScanDeviation[] | undefined, components: Array<{ file: string; line: number }>, where?: string, files?: string[]): Note[] {
  return (deviations ?? [])
    .filter((d) => within(d, components, where, files))
    .map((d) => ({ level: "warn" as const, text: `Consistency: ${d.label}: this one has ${d.value} for its ${d.prop}; ${d.agree} of ${d.of} have ${d.majority}.`, where: `${d.file}:${d.line}`, check: familyCheck(familyKey(d)) }))
}
