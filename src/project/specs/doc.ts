/**
 * docs/specs/fixes.md, made from the fix spec (specs/fixes.json), the rule registry (who finds what, measured against
 * what) and what the check found. Never edited by hand: npm run specs:docs writes it, the spec's test fails when it is
 * out of date.
 */
import type { FindingRule } from "../model/finding"
import type { Note } from "../model/types"
import { GROUPS, SEVERITY, SOURCE_LABEL, refLabel, severityOf } from "../model/finding-groups"
import { markedWords } from "../fixes/mark-finding"
import { fixText } from "../panel/panel-checks"
import { fallbackOf, routeOf, type Example, type FixSpec, type Matcher, type Offer, type SpecIssueType } from "./fixes"
import type { Report } from "./check"

/** An example as the app holds it (as the check reads it): live checks, axe, journeys and studies say their rule. */
const noteOf = (ex: Example): Note => ({ level: ex.level, text: ex.text, ...(ex.check ? { check: ex.check } : {}), ...(ex.text.startsWith("Accessibility: ") || /^(fettle\/journey-|study\/)/.test(ex.rule) ? { rule: ex.rule } : {}) })
const BADGE: Record<string, string> = { a11y: "“N a11y” badge", design: "“N design” badge", broken: "“Broken” badge", logic: "no badge (screens and journeys)" }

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
    // words written for this type say the fix best; a policy's default option is the fix when none are written
    if (t.recommended.text) return `${a}: ${t.recommended.text}${p ? ` (as the ${code(p.id)} policy says)` : ""}`
    return p && o ? `${a}: ${o.label} (policy ${code(p.id)}, its default; the project may choose another option)` : a
  }
  const example = (t: SpecIssueType): Note[] =>
    t.examples.length ? t.examples.map(noteOf) : t.rules.filter((r) => rule.get(r)?.source === "axe" && !rule.get(r)?.ownedBy).slice(0, 1).map((r) => ({ level: "issue", rule: r, text: `Accessibility: ${rule.get(r)!.label} <div> on div` }))
  const button = (o: Offer) => `“${action.get(o.action)!.button ?? action.get(o.action)!.label}”`
  /** How it shows in the app: where it is listed and counted, the buttons, the explanation, what pointing marks. */
  const shows = (t: SpecIssueType): string[] => {
    const route = routeOf(t)
    const fb = fallbackOf(t)
    const R = action.get(route.action)!
    const out: string[] = []
    if ((t.shownIn ?? "checks") !== "checks") {
      out.push(`On ${SHOWN[t.shownIn!]}, under each check's own name (${t.rules.map((r) => `“${rule.get(r)?.label ?? r}”`).join(", ")}), never on a component's badges or Checks.`)
      out.push(`The fix it offers: ${t.actions.map((o) => `${button(o)}${o.if ? " instead, when the rules cannot act" : ""}`).join(", ")}.`)
      return out
    }
    const groups = [...new Set(t.rules.map((r) => rule.get(r)?.group).filter(Boolean))] as string[]
    const sev = [...new Set(example(t).map((n) => severityOf(n)))]
    const heading = t.fallback ? "“Other notes”" : `“${t.title}”`
    out.push(`**Checks:** a group headed ${heading} in ${groups.length ? groups.map((g) => `the ${GROUPS[g as keyof typeof GROUPS].heading} section (counted in the card's ${BADGE[g]})`).join(", or ") : "the section of each finding's rule"}${sev.length ? `; each finding counts as ${sev.map((x) => `${x === "issue" ? "an " : x === "warning" ? "a " : ""}${SEVERITY[x].one}`).join(" or ")}${sev.includes("issue") ? " (the badge turns red or blue)" : " (amber unless the card has an issue; the badge's hover splits it)"}` : ""}.`)
    if (t.fallback) out.push(`**Button:** “${t.display!.button}”, disabled: ${t.display!.hint}`)
    else if (route.action === "autofix") out.push(`**Button:** ${button(route)} (“Autofix these N” for several, with an Autofix on each finding) when a dry run shows the rules would change something under ${(route.policies ?? []).map(code).join(", ") || "its rules"}: ${R.hint}${fb ? ` Otherwise ${button(fb)}: ${action.get(fb.action)!.hint}` : ""}`)
    else if (route.action === "check-by-eye") out.push(`**Button:** ${button(route)}: ${R.hint} When the rules would strengthen a scrim, it runs Autofix first. Otherwise it is ${fb ? button(fb) : "Edit"}, with: “${R.rulesCannotActHint}”`)
    else out.push(`**Button:** ${button(route)}: ${R.hint}`)
    out.push("**Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).")
    const swapped = Object.entries(t.explanations).filter(([, e]) => fb && fixText(e.fix, fb.action as never) !== e.fix)
    out.push(
      Object.keys(t.explanations).length
        ? `**Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).${swapped.length && fb ? ` When ${button(fb)} is offered instead, its Autofix sentences are replaced by “${action.get(fb.action)!.insteadOfAutofix}” (${swapped.map(([r]) => code(r)).join(", ")}).` : ""}`
        : "**Explanation:** none written: its findings show their rule's label and source only.",
    )
    const marks = [...new Set(example(t).map(markedWords))]
    if (marks.length) out.push(`**Pointing at a finding** marks, in red on the canvas: ${marks.join("; or ")}.`)
    if (!t.fallback) out.push(`**Audit:** a row per component with the button “${t.display?.button ?? R.label}”${t.says?.length ? `, and “Autofix:” the plain sentence below` : ""}.`)
    out.push(R.fixGuide && !t.fallback ? `**Fix guide:** listed under ${R.label}.` : `**Fix guide:** not listed (it lists ${spec.actions.filter((a) => a.fixGuide).map((a) => a.label).join(", ")}).`)
    return out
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
    w(`${code(t.id)} · ${t.group ? GROUP[t.group] : "any group"} · subtype ${code(t.subtype)} · usually ${t.severity === "eye" ? "to check by eye" : t.severity === "decide" ? "to decide" : `an ${t.severity}`.replace("an warning", "a warning")}${t.fallback ? " · **the fallback**: findings no other type takes" : ""}`, "")
    if (t.about) w(t.about, "")
    w(`**Recommended:** ${recommended(t)}`, "")
    w("**Actions:**", "", ...t.actions.map(offer), "")
    w("**How it shows in the app:**", "", ...shows(t).map((x) => `- ${x}`), "")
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
    w(`<a id="policy-${p.id}"></a>`, "", `### ${p.title}`, "", `${code(p.id)} · ${p.area}${p.only ? ` · ${p.only} projects only` : ""} · ${p.autofix ? "Autofix carries it out, the agent and Send to repo follow it" : "guides the agent and Send to repo only"}`, "", p.problem, "")
    for (const o of p.options) w(`- **${o.label}** ${code(o.id)}${o.id === p.default ? " (default)" : ""}: ${o.rule}${o.css ? ` Plain CSS: ${o.css}` : ""}`)
    w("")
  }

  w("## What the check found", "")
  w("Gaps and contradictions between the spec and the app, found by `npm run specs:check`. Listed, not hidden: each is a decision to make.", "")
  if (!report.findings.length) w("Nothing.", "")
  for (const f of report.findings) w(`### ${f.kind === "gap" ? "Gap" : f.kind === "shared" ? "Shared" : "Contradiction"}: ${f.title}`, "", ...f.items.map((x) => `- ${x}`), "")
  return out.join("\n").replace(/\n+$/, "\n")
}
