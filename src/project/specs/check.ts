/**
 * Checks the fix spec (specs/fixes.json) against its schema and against the code: npm run specs:check, and the
 * spec's test. Two kinds of result:
 * - errors: the spec is wrong or names something that does not exist (a rule, a policy, an action, a function the
 *   pipeline does not run, an example that lands in another type). The test fails.
 * - findings: what the spec reveals about the app: gaps (rules no issue type covers, types nothing produces) and
 *   contradictions (a rule that says one fix while its type offers another). Reported, never hidden: they are written
 *   into docs/specs/fixes.md, so a new one shows in the diff.
 * Runs in Node (vitest): it reads files and imports the implementations it names.
 */
import fs from "node:fs"
import path from "node:path"
import { SPEC, compileMatcher, offersFor, routeOf, runsRules, type Example, type FixSpec, type SpecIssueType } from "./fixes"
import { schemaErrors } from "./schema"
import { RULES } from "../model/rules"
import { refLabel, ruleIdOf, severityOf } from "../model/finding-groups"
import { issueOf } from "../fixes/issues"
import type { FindingRule } from "../model/finding"
import type { Note } from "../model/types"

export const ROOT = path.resolve(import.meta.dirname, "../../..")

/** Settle is on every finding, whatever its type offers (panel-checks.tsx). */
export type Finding = { kind: "gap" | "contradiction" | "shared"; title: string; items: string[] }
export type Report = { errors: string[]; findings: Finding[] }

/** axe-core's notes as src/preview/axe.ts writes them: "Accessible name missing" for the name rules, else the rule's label. */
const AXE_NAME_RULES = new Set(["button-name", "link-name", "input-button-name", "aria-command-name", "aria-toggle-field-name", "aria-input-field-name"])
export const axeNote = (r: FindingRule): Note => ({ level: "issue", rule: r.id, text: `Accessibility: ${AXE_NAME_RULES.has(r.id.slice(4)) ? "Accessible name missing" : `${r.label} <div>`} on div` })

/**
 * An example as the app holds it: live checks, axe, journeys and studies say their rule; the scan, the linter, the
 * theme and the consistency check do not (their rule is read from the check id or the words: finding-groups.ts).
 */
const noteOf = (ex: Example): Note => ({ level: ex.level, text: ex.text, ...(ex.check ? { check: ex.check } : {}), ...(ex.text.startsWith("Accessibility: ") || /^(fettle\/journey-|study\/)/.test(ex.rule) ? { rule: ex.rule } : {}) })

const inChecks = (t: SpecIssueType) => !t.fallback && (t.shownIn ?? "checks") === "checks"

/**
 * Where a finding lands. In a component's or screen's Checks: its issue type (issues.ts), or the fallback. Journeys
 * and studies show their own findings: the first of their types whose matcher holds.
 */
function landing(spec: FixSpec, n: Note, shownIn: SpecIssueType["shownIn"] = "checks"): string {
  if (shownIn === "checks") return issueOf(n)?.id ?? spec.issueTypes.find((t) => t.fallback)!.id
  return spec.issueTypes.find((t) => t.shownIn === shownIn && t.match.some((m) => compileMatcher(m)(n)))?.id ?? "(none)"
}

export async function checkSpec(spec: FixSpec = SPEC, rules: FindingRule[] = RULES): Promise<Report> {
  const errors: string[] = []
  const findings: Finding[] = []
  const finding = (kind: Finding["kind"], title: string, items: string[]) => items.length && findings.push({ kind, title, items })

  /* ── the schema ── */
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "specs/fixes.schema.json"), "utf8"))
  errors.push(...schemaErrors(schema, spec).map((e) => `schema ${e}`))
  if (errors.length) return { errors, findings }
  // readable as a file: formatted, every object's keys in the schema's order (npm run specs:docs writes it so)
  if (spec === SPEC && fs.readFileSync(path.join(ROOT, "specs/fixes.json"), "utf8") !== formatSpec(spec, schema)) errors.push("specs/fixes.json is not formatted with its keys in the schema's order: run npm run specs:docs")

  const rule = new Map(rules.map((r) => [r.id, r]))
  const action = new Map(spec.actions.map((a) => [a.id, a]))
  const policy = new Map(spec.policies.map((p) => [p.id, p]))
  const steps = new Map((action.get("autofix")?.implementation ?? []).map((s) => [s.id, s]))
  const dup = (what: string, ids: string[]) => ids.filter((x, i) => ids.indexOf(x) !== i).forEach((x) => errors.push(`${what} "${x}" is defined twice`))
  dup("action", spec.actions.map((a) => a.id))
  dup("issue type", spec.issueTypes.map((t) => t.id))
  dup("policy", spec.policies.map((p) => p.id))
  const fallbacks = spec.issueTypes.filter((t) => t.fallback)
  if (fallbacks.length !== 1) errors.push(`exactly one issue type is the fallback, not ${fallbacks.length}`)

  /* ── policies ── */
  for (const p of spec.policies) {
    dup(`option of policy ${p.id}`, p.options.map((o) => o.id))
    if (!p.options.some((o) => o.id === p.default)) errors.push(`policy ${p.id}: its default "${p.default}" is not one of its options`)
  }
  const policyRef = (where: string, id: string) => !policy.has(id) && errors.push(`${where}: no policy "${id}"`)

  /* ── implementations: the function exists and the code that runs it calls it ── */
  for (const a of spec.actions)
    for (const im of a.implementation) {
      const where = `action ${a.id}, implementation ${im.id}`
      for (const p of im.policies ?? []) policyRef(where, p)
      if (!fs.existsSync(path.join(ROOT, im.runBy))) {
        errors.push(`${where}: ${im.runBy} does not exist`)
        continue
      }
      const runner = fs.readFileSync(path.join(ROOT, im.runBy), "utf8")
      if (im.fn) {
        if (!im.file || !fs.existsSync(path.join(ROOT, im.file))) {
          errors.push(`${where}: its file ${im.file ?? "(none)"} does not exist`)
          continue
        }
        const mod = (await import(/* @vite-ignore */ path.join(ROOT, im.file))) as Record<string, unknown>
        if (typeof mod[im.fn] !== "function") errors.push(`${where}: ${im.file} exports no function ${im.fn}`)
        if (!new RegExp(`\\b${im.fn}\\(`).test(runner)) errors.push(`${where}: ${im.runBy} never calls ${im.fn}, so nothing runs it`)
      } else if (im.route) {
        const route = im.route.replace(/^(GET|POST) \/__canvas/, "")
        if (!runner.includes(`"${route}"`)) errors.push(`${where}: ${im.runBy} does not serve ${im.route}`)
      } else errors.push(`${where}: names neither a function nor a route`)
    }
  // every policy Autofix is said to carry out has a step that carries it out
  for (const p of spec.policies) if (p.autofix && ![...steps.values()].some((s) => s.policies?.includes(p.id))) errors.push(`policy ${p.id} says Autofix carries it out, but no Autofix step names it`)

  /* ── issue types ── */
  const explainedIn = new Map<string, string>()
  const listedIn = new Map<string, string[]>()
  for (const t of spec.issueTypes) {
    const where = `issue type ${t.id}`
    if (!t.group && !t.fallback) errors.push(`${where}: has no group`)
    for (const r of t.rules) {
      if (!rule.has(r)) errors.push(`${where}: no rule "${r}" in the registry (src/project/model/rules)`)
      listedIn.set(r, [...(listedIn.get(r) ?? []), t.id])
    }
    for (const m of t.match)
      for (const re of [m.rule, m.check, ...(Array.isArray(m.text) ? m.text : m.text ? [m.text] : [])].filter((x): x is string => !!x))
        try {
          compileMatcher({ text: re })
        } catch (e) {
          errors.push(`${where}: ${(e as Error).message}`)
        }
    const offered = new Set(t.actions.map((o) => o.action))
    for (const o of t.actions) {
      if (!action.has(o.action)) errors.push(`${where}: offers an action "${o.action}" the spec does not have`)
      for (const p of o.policies ?? []) policyRef(where, p)
      for (const s of o.steps ?? []) if (!steps.has(s)) errors.push(`${where}: step "${s}" is not one of the autofix action's implementations`)
      if (o.steps?.length && o.action !== "autofix" && o.action !== "check-by-eye") errors.push(`${where}: only Autofix (and Check by eye, which runs it first) has steps, not ${o.action}`)
    }
    // the owner's rule: where no rule fixes it, the agent is asked (Edit may be a second option); only a kind nothing can
    // fix offers settle alone
    if (t.fallback || inChecks(t)) {
      const first = (canAct: boolean) => offersFor(t, canAct)[0]?.action
      if (runsRules(t) && first(false) !== "agent") errors.push(`${where}: when its rules cannot act it must offer the agent first, not ${first(false) ?? "nothing"}`)
      if (!runsRules(t) && first(true) && !offersFor(t, true).some((o) => o.action === "agent")) errors.push(`${where}: has no Autofix, so it must offer the agent`)
    }
    // each offer's words are one sentence that says its own condition, so the page and the doc can show them as they are
    for (const o of t.actions) {
      if (!/^[A-Z].*[.]$/.test(o.when)) errors.push(`${where}: ${o.action}'s \`when\` should be one sentence, starting with a capital and ending with a full stop`)
      if (o.if === "rules-cannot-act" && !/^(When|Beside) /.test(o.when)) errors.push(`${where}: ${o.action} is offered when the rules cannot act; its \`when\` should say so (start with "When …" or "Beside …")`)
    }
    if (t.actions.some((o) => o.if) && !runsRules(t)) errors.push(`${where}: offers something for when the rules cannot act, but its first action runs no rules`)
    const measured = [...new Set(t.rules.map((r) => (rule.get(r) ? refLabel(rule.get(r)) : null)).filter((x): x is string => !!x))]
    if (JSON.stringify(measured) !== JSON.stringify(t.measuredAgainst)) errors.push(`${where}: measuredAgainst should be ${JSON.stringify(measured)} (from its rules in the registry), not ${JSON.stringify(t.measuredAgainst)}`)
    if (!offered.has(t.recommended.action)) errors.push(`${where}: recommends ${t.recommended.action}, which it does not offer`)
    if (t.recommended.policy) policyRef(where, t.recommended.policy)
    if (!t.recommended.policy && !t.recommended.text) errors.push(`${where}: its recommended fix names neither a policy nor words`)
    for (const s of t.says ?? [])
      for (const [p, o] of Object.entries(s.if ?? {})) {
        policyRef(where, p)
        if (policy.has(p) && !policy.get(p)!.options.some((x) => x.id === o)) errors.push(`${where}: says something for option "${o}" of ${p}, which it does not have`)
      }
    for (const [r, e] of Object.entries(t.explanations)) {
      if (!t.rules.includes(r)) errors.push(`${where}: explains ${r}, which is not one of its rules`)
      if (explainedIn.has(r)) errors.push(`${r} is explained twice (${explainedIn.get(r)} and ${t.id}): write it once`)
      explainedIn.set(r, t.id)
      if (!e.why.trim() || !e.fix.trim()) errors.push(`${where}: ${r}'s explanation is empty`)
    }
    // the examples: each lands in this type, as the rule it says
    for (const ex of t.examples) {
      const n = noteOf(ex)
      if (!t.rules.includes(ex.rule)) errors.push(`${where}: an example of ${ex.rule}, which is not one of its rules`)
      const got = ruleIdOf(n)
      if (got !== ex.rule) errors.push(`${where}: the example “${ex.text}” is read as ${got}, not ${ex.rule}`)
      const lands = landing(spec, n, t.fallback ? "checks" : (t.shownIn ?? "checks"))
      if (lands !== t.id) errors.push(`${where}: the example “${ex.text}” lands in ${lands}`)
    }
  }

  /* ── findings: gaps ── */
  const producing = rules.filter((r) => !(r.source === "axe" && r.ownedBy))
  finding("gap", "Rules no issue type lists (their findings show as Other notes, which asks the agent)", rules.filter((r) => !listedIn.has(r.id)).map((r) => `${r.id} (${r.label})`))
  finding("gap", "Rules with no example: where their findings land is not checked", producing.filter((r) => r.source !== "axe" && !spec.issueTypes.some((t) => t.examples.some((e) => e.rule === r.id))).map((r) => r.id))
  finding("gap", "Rules with no explanation (their findings show the rule's label and source only)", rules.filter((r) => !explainedIn.has(r.id)).map((r) => r.id))
  finding("gap", "Issue types no check produces (every rule they list is dropped for another, or they list none)", spec.issueTypes.filter((t) => !t.fallback && !t.rules.some((r) => producing.some((p) => p.id === r))).map((t) => t.id))
  finding("shared", "Rules in more than one issue type (which one depends on the finding)", [...listedIn].filter(([, ts]) => ts.length > 1).map(([r, ts]) => `${r}: ${ts.join(", ")}`))

  /* ── findings: contradictions ── */
  // axe's findings, as axe.ts writes them: where each lands
  const axeLands = producing.filter((r) => r.source === "axe").map((r) => [r, landing(spec, axeNote(r))] as const)
  finding("contradiction", "axe-core rules whose findings land in a type that does not list them", axeLands.filter(([r, t]) => !listedIn.get(r.id)?.includes(t)).map(([r, t]) => `${r.id} lands in ${t}; listed in ${listedIn.get(r.id)?.join(", ") ?? "none"}`))
  const typeOf = (id: string) => spec.issueTypes.find((t) => t.id === id)!
  // an offer that runs Autofix's steps (Check by eye runs them first) fixes by rule too
  const fixBys = (t: SpecIssueType) => new Set([...t.actions.map((o) => action.get(o.action)?.fixBy), ...(t.actions.some((o) => o.steps?.length) ? ["autofix"] : [])])
  finding("contradiction", "A rule's own fixBy (src/project/model/rules) that its issue type does not offer", rules.flatMap((r) => (listedIn.get(r.id) ?? []).filter((t) => !fixBys(typeOf(t)).has(r.fixBy)).map((t) => `${r.id} says ${r.fixBy}; ${t} offers ${typeOf(t).actions.map((o) => o.action).join(", ")}`)))
  finding("contradiction", "A rule in an issue type of another group (badges count it in one group, Checks list it under another)", rules.flatMap((r) => (listedIn.get(r.id) ?? []).filter((t) => typeOf(t).group && typeOf(t).group !== r.group).map((t) => `${r.id} is ${r.group}; ${t} is ${typeOf(t).group}`)))
  finding("contradiction", "The same problem under two headings: a rule and the rule that owns it are in different issue types", rules.filter((r) => r.ownedBy && rule.has(r.ownedBy)).flatMap((r) => (listedIn.get(r.id) ?? []).filter((t) => !(listedIn.get(r.ownedBy!) ?? []).includes(t)).map((t) => `${r.id} (${t}) is owned by ${r.ownedBy} (${listedIn.get(r.ownedBy!)?.join(", ") ?? "none"})`)))
  finding("contradiction", "An explanation that promises an action its issue type does not offer", spec.issueTypes.flatMap((t) => Object.entries(t.explanations).flatMap(([r, e]) => spec.actions.filter((a) => a.mentionedAs.some((w) => e.fix.includes(w)) && a.id !== "settle" && !t.actions.some((o) => o.action === a.id || (a.id === "autofix" && o.steps?.length))).map((a) => `${r} (${t.id}) says “${a.mentionedAs.find((w) => e.fix.includes(w))}”; ${t.id} offers ${t.actions.map((o) => o.action).join(", ")}`))))
  finding("contradiction", "An Autofix offer under a policy none of its steps carry out", spec.issueTypes.flatMap((t) => t.actions.filter((o) => o.steps).flatMap((o) => (o.policies ?? []).filter((p) => !o.steps!.some((s) => steps.get(s)?.policies?.includes(p))).map((p) => `${t.id}: ${p} (steps: ${o.steps!.join(", ")})`))))
  finding("contradiction", "A policy Autofix carries out that no issue type's Autofix offers (its findings go to another action)", spec.policies.filter((p) => p.autofix && !spec.issueTypes.some((t) => t.actions.some((o) => o.steps && o.policies?.includes(p.id)))).map((p) => `${p.id}: named by ${spec.issueTypes.filter((t) => t.actions.some((o) => o.policies?.includes(p.id))).map((t) => `${t.id} (${routeOf(t).action})`).join(", ") || "no issue type"}`))
  finding("gap", "Kinds nothing can fix (settle only: the Specs page says why)", spec.issueTypes.filter((t) => (t.fallback || inChecks(t)) && !offersFor(t, true).length).map((t) => t.id))
  // (journeys and studies grade their own findings; this is the severity a component's badges and Checks show)
  finding("contradiction", "An issue type's severity that none of its examples has", spec.issueTypes.filter((t) => (t.fallback || inChecks(t)) && t.examples.length && !t.examples.some((e) => severityOf(noteOf(e)) === t.severity)).map((t) => `${t.id} says ${t.severity}; its examples are ${[...new Set(t.examples.map((e) => severityOf(noteOf(e))))].join(", ")}`))

  /* ── can it be handled: is each implementation exercised by a test ── */
  const tests = testSources()
  finding("gap", "Implementations no test calls (nothing checks that they still fix what the spec says)", spec.actions.flatMap((a) => a.implementation.filter((im) => im.fn && !tests.some((t) => new RegExp(`\\b${im.fn}\\(`).test(t))).map((im) => `${a.id}: ${im.fn} (${im.file})`)))

  return { errors, findings }
}

/** The spec as its file should read: two-space JSON, each object's keys in the order its schema lists them. */
export function formatSpec(spec: FixSpec, schema: Record<string, unknown>): string {
  const defs = schema.$defs as Record<string, Record<string, unknown>>
  const resolve = (s: Record<string, unknown> | undefined): Record<string, unknown> | undefined => (s?.$ref ? defs[(s.$ref as string).split("/").pop()!] : s)
  const order = (v: unknown, s: Record<string, unknown> | undefined): unknown => {
    s = resolve(s)
    if (Array.isArray(v)) return v.map((x) => order(x, resolve(s?.items as Record<string, unknown>)))
    if (!v || typeof v !== "object") return v
    const props = (s?.properties ?? {}) as Record<string, Record<string, unknown>>
    const keys = [...Object.keys(props).filter((k) => k in (v as object)), ...Object.keys(v as object).filter((k) => !(k in props))]
    const extra = typeof s?.additionalProperties === "object" ? (s.additionalProperties as Record<string, unknown>) : undefined
    return Object.fromEntries(keys.map((k) => [k, order((v as Record<string, unknown>)[k], props[k] ?? extra)]))
  }
  return JSON.stringify(order(spec, schema), null, 2) + "\n"
}

/** Every test file's code (src, server, scripts). */
function testSources(): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "projects") continue
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.test\.tsx?$/.test(e.name)) out.push(fs.readFileSync(p, "utf8"))
    }
  }
  for (const d of ["src", "server", "scripts"]) walk(path.join(ROOT, d))
  return out
}
