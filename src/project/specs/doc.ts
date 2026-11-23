/**
 * docs/specs/fixes.md, made from the fix spec (specs/fixes.json), the rule registry (who finds what, measured against
 * what) and what the check found. Never edited by hand: npm run specs:docs writes it, the spec's test fails when it is
 * out of date.
 */
import type { FindingRule } from "../model/finding"
import { SOURCE_LABEL, refLabel } from "../model/finding-groups"
import { fallbackOf, routeOf, type FixSpec, type Matcher, type Offer, type SpecIssueType } from "./fixes"
import type { Report } from "./check"

const GROUP: Record<string, string> = { broken: "Broken", a11y: "Accessibility", design: "Design", logic: "Logic" }
const SHOWN: Record<string, string> = { checks: "a component's or screen's Checks", journeys: "the Journeys canvas", studies: "the Studies canvas" }
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ")
const code = (s: string) => `\`${s.replace(/`/g, "'")}\``

export function fixesDoc(spec: FixSpec, rules: FindingRule[], report: Report): string {
  const rule = new Map(rules.map((r) => [r.id, r]))
  const action = new Map(spec.actions.map((a) => [a.id, a]))
  const policy = new Map(spec.policies.map((p) => [p.id, p]))
  const steps = new Map((action.get("autofix")?.implementation ?? []).map((s) => [s.id, s]))
  const out: string[] = []
  const w = (...lines: string[]) => out.push(...lines)

  const recommended = (t: SpecIssueType) => {
    const a = action.get(t.recommended.action)!.label
    const p = t.recommended.policy ? policy.get(t.recommended.policy) : undefined
    const o = p?.options.find((x) => x.id === p.default)
    return p && o ? `${a}: ${o.label} (policy ${code(p.id)}, its default; the project may choose another option)` : `${a}: ${t.recommended.text}`
  }
  const offer = (o: Offer) => {
    const a = action.get(o.action)!
    const bits = [`**${a.label}**${o.if ? " instead, when the rules cannot act" : ""}: ${o.when}`]
    if (o.policies?.length) bits.push(`Policies: ${o.policies.map(code).join(", ")}.`)
    if (o.steps?.length) bits.push(`Carried out by ${o.steps.map((s) => (steps.get(s)?.fn ? `${code(steps.get(s)!.fn!)} (${steps.get(s)!.file})` : code(s))).join(", ")}.`)
    return `- ${bits.join(" ")}`
  }
  const matcher = (m: Matcher) =>
    [m.rule && `rule ${code(m.rule)}`, m.check && `check ${code(m.check)}`, m.level && `level ${code(m.level)}`, ...(Array.isArray(m.text) ? m.text : m.text ? [m.text] : []).map((x) => `text ${code(x)}`)].filter(Boolean).join(" and ")

  w("# Fix spec", "")
  w("<!-- Generated from specs/fixes.json by `npm run specs:docs`. Do not edit by hand: change the JSON and run it again. -->", "")
  w(
    "Every kind of problem Fettle finds, and what it can do about each: who finds it, what it is measured against, why it",
    "matters, the recommended fix, the actions offered and when, the policy that decides between valid fixes, how it shows",
    "in the app, and the code that carries it out. People read this page; agents read the same data as JSON:",
    "`specs/fixes.json` in the repo, or `GET /__canvas/specs` from a running canvas (with each rule's tool, label and",
    "measure added from the registry).",
    "",
    "How a finding is typed: the issue types below are tried in order; the first whose *recognised by* holds takes it. A",
    "finding none takes goes to *Other notes*. The type's first action is the button its group shows in Checks; when a",
    "dry run shows Autofix's rules would change nothing for it, the action marked *instead* is offered.",
    "",
    "`npm run specs:check` checks this spec against its schema and the code, and lists what it found (the last section).",
    "",
  )

  w("## Actions", "", "| Action | Who | AI | Button | What it is |", "|---|---|---|---|---|")
  for (const a of spec.actions) w(`| **${a.label}** ${code(a.id)} | ${a.by} | ${a.ai ? "yes" : "no"} | ${cell(a.button ?? a.label)} | ${cell(a.about)} |`)
  w("")
  for (const a of spec.actions.filter((x) => x.implementation.length)) {
    w(`**${a.label}** is carried out by:`, "")
    for (const im of a.implementation) w(`- ${im.fn ? `${code(im.fn)} in ${im.file}` : code(im.route ?? im.id)}, run by ${im.runBy}${im.policies?.length ? ` (policies ${im.policies.map(code).join(", ")})` : ""}: ${im.does}`)
    w("")
  }

  w("## Issue types", "", "| Issue type | Group | Subtype | Action | Recommended | Rules |", "|---|---|---|---|---|---|")
  for (const t of spec.issueTypes) w(`| [${cell(t.title)}](#${t.id}) ${code(t.id)} | ${t.group ? GROUP[t.group] : "any"} | ${code(t.subtype)} | ${action.get(routeOf(t).action)!.label}${fallbackOf(t) ? `, else ${action.get(fallbackOf(t)!.action)!.label}` : ""} | ${cell(recommended(t).split(":")[1]?.trim().split(" (")[0] ?? "")} | ${t.rules.length} |`)
  w("")

  for (const t of spec.issueTypes) {
    w(`<a id="${t.id}"></a>`, "", `### ${t.title}`, "")
    w(`${code(t.id)} · ${t.group ? GROUP[t.group] : "any group"} · subtype ${code(t.subtype)} · usually ${t.severity === "eye" ? "to check by eye" : t.severity === "decide" ? "to decide" : `an ${t.severity}`.replace("an warning", "a warning")} · shown in ${SHOWN[t.shownIn ?? "checks"]}${t.fallback ? " · **the fallback**: findings no other type takes" : ""}`, "")
    if (t.about) w(t.about, "")
    w(`**Recommended:** ${recommended(t)}`, "")
    w("**Actions:**", "", ...t.actions.map(offer), "")
    if (t.display) w(`**In Checks:** its button reads “${t.display.button}”: ${t.display.hint}`, "")
    if (t.says?.length) {
      w("**What Autofix does, in plain words** (the Audit's rows):", "")
      for (const s of t.says) w(`- ${s.if ? `When ${Object.entries(s.if).map(([p, o]) => `${code(p)} is ${code(o)}`).join(" and ")}: ` : t.says.length > 1 ? "Otherwise: " : ""}${s.text}`)
      w("")
    }
    if (t.rules.length) {
      w("**Found by:**", "", "| Rule | Tool | Measured against | Why it matters | To fix |", "|---|---|---|---|---|")
      for (const id of t.rules) {
        const r = rule.get(id)
        const e = t.explanations[id] ?? Object.values(spec.issueTypes).find((x) => x.explanations[id])?.explanations[id]
        w(`| ${code(id)}${r ? ` ${cell(r.label)}` : ""}${r?.ownedBy ? ` (gives way to ${code(r.ownedBy)})` : ""} | ${r ? SOURCE_LABEL[r.source] : "?"} | ${r ? (r.helpUrl ? `[${refLabel(r)}](${r.helpUrl})` : refLabel(r)) : ""} | ${cell(e?.why ?? "")} | ${cell(e?.fix ?? "")} |`)
      }
      w("")
    }
    if (t.match.length) w(`**Recognised by:** ${t.match.map(matcher).join("; or ")}`, "")
    if (t.examples.length) w("**Looks like:**", "", ...t.examples.map((e) => `- ${code(e.text)} (${e.rule}, ${e.level})`), "")
  }

  w("## Fix policies", "", "Where several fixes would be valid, the project's policy says which it uses. Chosen in the Fix guide; saved per project.", "")
  for (const p of spec.policies) {
    w(`### ${p.title}`, "", `${code(p.id)} · ${p.area}${p.only ? ` · ${p.only} projects only` : ""} · ${p.autofix ? "Autofix carries it out, the agent and Send to repo follow it" : "guides the agent and Send to repo only"}`, "", p.problem, "")
    for (const o of p.options) w(`- **${o.label}** ${code(o.id)}${o.id === p.default ? " (default)" : ""}: ${o.rule}${o.css ? ` Plain CSS: ${o.css}` : ""}`)
    w("")
  }

  w("## What the check found", "")
  w("Gaps and contradictions between the spec and the app, found by `npm run specs:check`. Listed, not hidden: each is a decision to make.", "")
  if (!report.findings.length) w("Nothing.", "")
  for (const f of report.findings) w(`### ${f.kind === "gap" ? "Gap" : f.kind === "shared" ? "Shared" : "Contradiction"}: ${f.title}`, "", ...f.items.map((x) => `- ${x}`), "")
  return out.join("\n").replace(/\n+$/, "\n")
}
