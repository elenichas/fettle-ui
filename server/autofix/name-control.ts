/**
 * A control with no accessible name (an icon button a screen reader announces as just "button") gets the name a
 * person gave it, as its aria-label. No AI: the name is a person's, the edit is one attribute. Only when the code has
 * exactly one such control, so there is no doubt which one is meant.
 */
import { tagEnd } from "./jsx.ts"
import type { Change } from "./types.ts"

/** A name that can be written as a plain attribute: a few words, no markup. */
const validName = (name: string) => /^[^"<>{}\n\r]{1,80}$/.test(name.trim()) && /\p{L}/u.test(name)

export function nameControl(code: string, name: string): { code: string; changes: Change[]; why?: string } {
  const label = name.trim()
  if (!validName(label)) return { code, changes: [], why: "A name is a few words, without quotes or brackets." }
  const unnamed: Array<{ at: number; tag: string }> = []
  const open = /<(button|a|Link|NavLink)\b/g
  for (let m = open.exec(code); m; m = open.exec(code)) {
    const { end, selfClosing } = tagEnd(code, m.index)
    const attrs = code.slice(m.index + m[0].length, end)
    if (/\b(aria-label|aria-labelledby|title)=/.test(attrs) || /\{\s*\.\.\./.test(attrs)) continue
    const close = selfClosing ? -1 : code.indexOf(`</${m[1]}>`, end)
    const inner = close < 0 ? "" : code.slice(end, close)
    // its words: plain text between the tags, and anything an expression may show ({label}, {open ? "Hide" : "Show"})
    const outside = inner.replace(/<[^>]*>/g, " ")
    if (/[\p{L}\d]/u.test(outside.replace(/\{[^{}]*\}/g, " ")) || /\{[^{}]*["'`\w]/.test(outside)) continue
    unnamed.push({ at: m.index + m[0].length, tag: m[1] })
  }
  if (!unnamed.length) return { code, changes: [], why: "This code has no control without a name: it is drawn by another component, or it gets its name another way." }
  if (unnamed.length > 1) return { code, changes: [], why: `This code has ${unnamed.length} controls without a name, and the rules cannot tell which one this is. Name it in the code, or use AI fix.` }
  const { at, tag } = unnamed[0]
  return {
    code: `${code.slice(0, at)} aria-label="${label}"${code.slice(at)}`,
    changes: [{ rule: "Accessibility", detail: `${tag === "button" ? "button" : "link"} named “${label}” (aria-label): a screen reader now says what it does`, policy: "keyboard" }],
  }
}
