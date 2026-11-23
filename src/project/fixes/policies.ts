/**
 * Fix policies: how this project fixes each kind of problem, written down once.
 *
 * Many problems have several valid fixes (darken the text or the surface? grow the button or only its hit area?
 * a variant or a new component?). A policy names the options, says which one the project uses, and why.
 * - Autofix applies the policies its rules can carry out (`autofix: true`), and every change it reports names its policy.
 * - AI fix and Send to repo get every policy's rule in their instructions, so Claude fixes things the same way.
 * - The reviewer sees and changes them in the canvas (Policies); choices are saved in src/projects/<id>/review/policies.json.
 *
 * The data is the fix spec's (specs/fixes.json), shared by the dev server (server/autofix, and the prompts in
 * server/prompts.ts) and the canvas.
 */

import { SPEC, type Policy, type Styling } from "../specs/fixes.ts"

export type { Policy, PolicyOption, Styling } from "../specs/fixes.ts"

/** The policies, written once in the fix spec (specs/fixes.json). */
export const POLICIES: Policy[] = SPEC.policies

/** The chosen option per policy (missing = default). */
export type PolicyChoices = Record<string, string>

/**
 * A theme can choose differently from the rest of the app (a dense developer panel, a kiosk mode): its choices are
 * saved as "<policy>@<theme>". The choices that apply to a component in that theme.
 */
export const forTheme = (choices: PolicyChoices, theme?: string): PolicyChoices => {
  const out: PolicyChoices = {}
  for (const [k, v] of Object.entries(choices)) if (!k.includes("@")) out[k] = v
  if (theme) for (const [k, v] of Object.entries(choices)) if (k.endsWith(`@${theme}`)) out[k.slice(0, -theme.length - 1)] = v
  return out
}

export const chosen = (choices: PolicyChoices, id: string) => {
  const p = POLICIES.find((x) => x.id === id)!
  return choices[id] && p.options.some((o) => o.id === choices[id]) ? choices[id] : p.default
}

/** The policies as instructions for Claude (AI fix, Send to repo). */
export function policyBrief(choices: PolicyChoices, styling: Styling = "tailwind"): string[] {
  return [
    "Follow this project's fix policies (chosen by the reviewer; they decide between fixes that would all be valid):",
    ...POLICIES.filter((p) => !p.only || p.only === styling).map((p) => {
      const o = p.options.find((x) => x.id === chosen(choices, p.id))!
      return `- ${p.title}: ${(styling === "css" && o.css) || o.rule}`
    }),
  ]
}

/** The policies a project with this styling uses (Tailwind-only ones are left out of others). */
export const policiesFor = (styling: Styling = "tailwind") => POLICIES.filter((p) => !p.only || p.only === styling)
