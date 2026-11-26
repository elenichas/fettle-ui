/**
 * Journey Autofix, with no AI: one action, one name. The same action gets the same words on every step (renameLabel,
 * to the majority label). A way back or a confirmation is never added by rule: it has to work like the app's own,
 * so it is the AI fix's, given how the app does it elsewhere (src/project/canvases/journeys/journey-fix.ts).
 *
 * The change goes into the canvas workspace as an edit-text op (server/ops.ts): the find text is the changed lines
 * of the file as they are now, so it replays the same way on the canvas and in Send to repo.
 */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1

/** Inconsistent labels: every control written `from` says `to` (its text, and an aria-label that says the same). */
export function renameLabel(text: string, from: string, to: string): { text: string; count: number } {
  let count = 0
  const out = text
    .replace(new RegExp(`>(\\s*)${esc(from)}(\\s*)<`, "g"), (_s, a: string, b: string) => (count++, `>${a}${to}${b}<`))
    .replace(new RegExp(`aria-label=(["'])${esc(from)}\\1`, "g"), (_s, q: string) => (count++, `aria-label=${q}${to}${q}`))
  return { text: out, count }
}

/** The label most steps use; a tie goes to the plainest (the first of PLAIN), then the shortest. */
const PLAIN = ["Back", "Close", "Cancel", "Continue", "Next", "Done", "Save"]
export function majorityLabel(labels: string[]): string {
  const n = new Map<string, number>()
  for (const l of labels) n.set(l, (n.get(l) ?? 0) + 1)
  const rank = (l: string) => (PLAIN.indexOf(l) < 0 ? PLAIN.length : PLAIN.indexOf(l))
  return [...n.entries()].sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0]) || a[0].length - b[0].length)[0]?.[0] ?? ""
}

/**
 * One file's change as an edit-text op: the changed lines as they are now, and as they will be. Whole lines, so the
 * find text is the same wherever it is replayed; widened until it is found once.
 */
export function textEdit(file: string, before: string, after: string): { op: "edit-text"; file: string; find: string; replace: string } | null {
  if (before === after) return null
  let a = 0
  while (a < before.length && a < after.length && before[a] === after[a]) a++
  let z = 0
  while (z < before.length - a && z < after.length - a && before[before.length - 1 - z] === after[after.length - 1 - z]) z++
  let from = lineStart(before, a)
  let to = before.indexOf("\n", before.length - z)
  if (to < 0) to = before.length
  // widen by a line each side until the text is found once in the file
  for (;;) {
    const find = before.slice(from, to)
    if (find && before.indexOf(find) === before.lastIndexOf(find)) break
    if (from === 0 && to === before.length) break
    from = from > 0 ? lineStart(before, from - 1) : 0
    const nl = before.indexOf("\n", to + 1)
    to = to < before.length ? (nl < 0 ? before.length : nl) : to
  }
  const tail = before.length - to
  return { op: "edit-text", file, find: before.slice(from, to), replace: after.slice(from, after.length - tail) }
}

/** An edit-text op applied: its find text must be in the file once. */
export function applyTextEdit(text: string, op: { file: string; find: string; replace: string }): string {
  const at = text.indexOf(op.find)
  if (at < 0 || text.indexOf(op.find, at + 1) >= 0) throw new Error(`${op.file} changed since the fix was made: the lines it changes are ${at < 0 ? "not there" : "there more than once"} any more.`)
  return text.slice(0, at) + op.replace + text.slice(at + op.find.length)
}
