/**
 * Autofix for the axe-core rules whose fix is mechanical, one attribute each, and only for what axe found on this
 * component (its saved live findings): a positive tabindex becomes 0, a duplicate id gets a suffix, an ARIA attribute
 * that is unknown, has an invalid value, or is not allowed on its element is removed. No AI. Everything else axe finds
 * (alt text, labels, heading order, controls inside controls) needs judgment: AI fix.
 */
import type { Change } from "./types.ts"

/** What axe found: its rule ("tabindex") and the attribute as written in the markup (`tabindex="3"`, `aria-x="y"`). */
export type AxeAttr = { rule: string; attr: string }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export function fixAxeAttrs(code: string, found: AxeAttr[]): { code: string; changes: Change[] } {
  const changes: Change[] = []
  const note = (detail: string) => changes.push({ rule: "Accessibility", detail, policy: "keyboard" })
  // a positive tabindex jumps the Tab order: 0 keeps it reachable, in the order of the page
  if (found.some((f) => f.rule === "tabindex"))
    code = code.replace(/\btab[iI]ndex=(?:"([1-9]\d*)"|\{([1-9]\d*)\})/g, (_m, a, b) => {
      note(`tabIndex ${a ?? b} → 0: the Tab order follows the page`)
      return a ? `tabIndex="0"` : `tabIndex={0}`
    })
  // the same id twice in this code: the later ones get a suffix (labels and ARIA references keep the first)
  for (const f of found.filter((x) => x.rule.startsWith("duplicate-id"))) {
    const id = /id="([^"]*)"/.exec(f.attr)?.[1]
    if (!id) continue
    let n = 0
    code = code.replace(new RegExp(`(?<![\\w-])id="${esc(id)}"`, "g"), (m) => (++n === 1 ? m : `id="${id}-${n}"`))
    if (n > 1) note(`id “${id}” was on ${n} elements: the others are now ${Array.from({ length: n - 1 }, (_, i) => `${id}-${i + 2}`).join(", ")}`)
  }
  // ARIA attributes axe says are unknown, invalid or not allowed where they are
  for (const f of found.filter((x) => /^aria-(valid-attr|valid-attr-value|allowed-attr|prohibited-attr)$/.test(x.rule))) {
    const m = /^(aria-[\w-]+)(?:="([^"]*)")?$/.exec(f.attr)
    if (!m) continue
    const [, name, value] = m
    const re = new RegExp(`\\s${esc(name)}=(?:${value !== undefined ? `"${esc(value)}"|\\{["'\`]${esc(value)}["'\`]\\}` : `"[^"]*"|\\{[^{}]*\\}`})`, "g")
    let hits = 0
    code = code.replace(re, () => (hits++, ""))
    if (hits) note(`removed ${f.attr}: ${f.rule === "aria-valid-attr" ? "not an ARIA attribute" : f.rule === "aria-valid-attr-value" ? "not a value it takes" : "not allowed on this element"}`)
  }
  return { code, changes }
}
