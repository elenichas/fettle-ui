/** Controls the last live check measured as too small to tap, grown where this code draws them. */
import { chosen, type PolicyChoices } from "../../src/project/fixes/policies.ts"
import { addClassTo, tagEnd } from "./jsx.ts"
import { Change } from "./types.ts"

/**
 * Policy "touch-target", from what the live check measured: the links and buttons it found too small to tap, by the
 * name it read for each ("Case study", "Reset demo"). The rule reads no sizes from the code (a link may get its size
 * from a stylesheet, or have no class at all), so it only touches the controls a measurement says are too small:
 * the one with that label, or with that text inside it. Each gets a minimum size (44px under "grow", 24px under
 * "wcag") or a larger hit area that leaves its look alone ("hit-area").
 */
export function growTargets(code: string, names: string[], choices: PolicyChoices = {}): { code: string; changes: Change[] } {
  const changes: Change[] = []
  const policy = chosen(choices, "touch-target")
  const wanted = [...new Set(names.map((n) => n.trim()).filter(Boolean))]
  if (!wanted.length) return { code, changes }
  const done = new Set<string>()
  let out = ""
  let from = 0
  const open = /<(a|Link|NavLink|button|Button)\b/g
  for (let m = open.exec(code); m; m = open.exec(code)) {
    const { end, selfClosing } = tagEnd(code, m.index)
    const attrs = code.slice(m.index + m[0].length, end - (selfClosing ? 2 : 1))
    const close = selfClosing ? -1 : code.indexOf(`</${m[1]}>`, end)
    const inner = close < 0 ? "" : code.slice(end, close)
    const label = /aria-label=["']([^"']+)["']/.exec(attrs)?.[1]
    // its words: plain text, and the strings an expression may show ({open ? "Hide" : "Show"})
    const text = inner.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")
    const name = wanted.find((n) => !done.has(n) && (label === n || (!label && (text.trim() === n || text.includes(`"${n}"`) || text.includes(`'${n}'`) || new RegExp(`(^|[>}\\s])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([<{\\s]|$)`).test(inner)))))
    if (!name || /\bmin-h-(6|11)\b|after:absolute/.test(attrs)) continue
    done.add(name)
    const iconOnly = !!label && !text.trim()
    const cls =
      policy === "hit-area"
        ? "relative after:absolute after:top-1/2 after:left-1/2 after:size-full after:min-h-11 after:min-w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']"
        : `inline-flex ${policy === "wcag" ? "min-h-6 min-w-6" : "min-h-11 min-w-11"} items-center${iconOnly ? " justify-center" : ""}`
    out += code.slice(from, m.index + m[0].length) + addClassTo(attrs, cls)
    from = end - (selfClosing ? 2 : 1)
    changes.push({ rule: "Accessibility", detail: `${m[1] === "a" || /Link/.test(m[1]) ? "link" : "button"} “${name}” ${policy === "hit-area" ? "keeps its size, with a 44px hit area" : `gets a ${policy === "wcag" ? "24px" : "44px"} minimum size`} (the live check measured it too small)`, policy: "touch-target" })
  }
  return { code: out + code.slice(from), changes }
}
