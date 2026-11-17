/** A family's odd one out (scripts/consistency.mjs) takes the border, shadow or ring the rest of the family has. */
import { Change } from "./types.ts"

export type FamilyDeviation = { family: string; label: string; prop: "border" | "shadow" | "ring"; value: string; majority: string; agree: number; of: number; file: string; line: number; cls: string }
export const PROP_TOKEN: Record<FamilyDeviation["prop"], RegExp> = {
  border: /^(border(-(?:[trblxy]|[0-9]+|\[[^\]]+\]|[trblxy]-[0-9]+|0|none|solid|dashed|dotted))?|border-(?![trblxy]$|[0-9]+$|collapse$|separate$|spacing)[\w-]+(\/\d+)?)$/,
  shadow: /^shadow(-[\w[\]./-]+)?$/,
  ring: /^ring(-[\w[\]./-]+)?$/,
}
/** A class list with one property set as its family's majority does: its own classes for that property swapped. */
export function alignClasses(cls: string, prop: FamilyDeviation["prop"], majority: string): string {
  const kept = cls.split(/\s+/).filter((t) => t && (t.includes(":") || !PROP_TOKEN[prop].test(t)))
  const add = /^(no |its own )/.test(majority) ? [] : majority.split(/\s+/)
  return [...kept, ...add].join(" ")
}
/** Policy "consistency": the class lists in this code that differ from their family, aligned with the majority. */
export function alignToFamilies(code: string, deviations: FamilyDeviation[]): { code: string; changes: Change[] } {
  const changes: Change[] = []
  let out = code
  // a class list can differ in several properties (no border and no shadow): each alignment starts from what the
  // previous one left
  const now = new Map<string, string>()
  for (const d of deviations) {
    const cls = now.get(d.cls) ?? d.cls
    const from = `"${cls}"`
    if (!out.includes(from)) continue
    const next = alignClasses(cls, d.prop, d.majority)
    if (next === cls) continue
    now.set(d.cls, next)
    out = out.split(from).join(`"${next}"`)
    changes.push({ rule: "Consistency", detail: `${d.label}: ${d.value} → ${d.majority} (as ${d.agree} of ${d.of} have it)`, policy: "consistency" })
  }
  return { code: out, changes }
}
