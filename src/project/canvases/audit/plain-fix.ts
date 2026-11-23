/**
 * What Autofix does about a kind of problem, in one plain sentence with an example, as the project's policies say.
 * For the Audit's rows; the policies' own rules are the detail behind "Change policy". The sentences are the fix
 * spec's (specs/fixes.json, each issue type's `says`): the first whose `if` holds for the chosen options.
 */
import { SPEC } from "../../specs/fixes"

type Choice = (policy: string) => string

export function plainFix(type: string | undefined, c: Choice): string | null {
  const says = SPEC.issueTypes.find((t) => t.id === type)?.says
  return says?.find((s) => Object.entries(s.if ?? {}).every(([policy, option]) => c(policy) === option))?.text ?? null
}
