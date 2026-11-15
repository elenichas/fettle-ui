/**
 * Decisions per family of the consistency check (scripts/consistency.mjs): for a family whose members differ (3 of 10
 * popup cards with a border), a person decides once for the whole family, in the Audit:
 * - align: the ones that differ get the majority's look (Autofix does it, whatever the consistency policy says);
 * - keep: the difference is meant; its issues are settled as intentional, with the reason;
 * - variant: the difference is a look of its own; it becomes a named variant (AI fix or Apply writes it).
 * A family with no decision follows the project's consistency policy. Saved in src/projects/<id>/review/families.json.
 * Plain data and functions, shared by the dev server (Autofix) and the canvas.
 */

export type FamilyChoiceId = "align" | "keep" | "variant"
export type FamilyChoice = { choice: FamilyChoiceId; note?: string; /** the variant's name, for "variant" */ variant?: string; at: string }
export type FamilyChoices = Record<string, FamilyChoice>

export const FAMILY_CHOICES: Array<{ id: FamilyChoiceId; label: string; hint: string }> = [
  { id: "align", label: "Align with the majority", hint: "The ones that differ get the look most of the family has. Autofix does it, and you check it on the canvas." },
  { id: "keep", label: "Keep the difference", hint: "It is meant to differ. Its issues are settled as intentional, with your reason, for everyone." },
  { id: "variant", label: "Make it a variant", hint: "It is a look of its own: name it, and AI fix (or Apply) turns it into a named variant used where it appears." },
]

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
/** A family and the property its members differ in ("surface bg-popover rounded-xl", "border"): its decision's key. */
export const familyKey = (d: { family: string; prop: string }) => slug(`${d.family}-${d.prop}`)
/** The check of a consistency finding, for a family key (and back). */
export const familyCheck = (key: string) => `consistency-${key}`
export const familyOfCheck = (check: string | undefined) => (check?.startsWith("consistency-") ? check.slice("consistency-".length) : undefined)

/** The differences Autofix aligns: a family's decision first; a family without one follows the consistency policy. */
export function toAlign<D extends { family: string; prop: string }>(deviations: D[], choices: FamilyChoices, policy: string | undefined): D[] {
  return deviations.filter((d) => {
    const c = choices[familyKey(d)]?.choice
    return c ? c === "align" : policy !== "keep"
  })
}

const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`)
/** What a decision means for the fix, in the words the issue (and the AI fix it may start) carries. */
export function choiceBrief(c: FamilyChoice, family: string): string {
  if (c.choice === "align") return `Decided for the whole family (${family}): align the ones that differ with the majority.`
  if (c.choice === "keep") return `Decided for the whole family (${family}): the difference is intended${c.note ? `: ${sentence(c.note)}` : "."}`
  return `Decided for the whole family (${family}): keep this look as a named variant${c.variant ? ` "${c.variant}"` : ""} of the family's component, add it where the component is defined, and use the variant here instead of the one-off classes.${c.note ? ` ${sentence(c.note)}` : ""}`
}
