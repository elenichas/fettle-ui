/**
 * Policy "keyboard": a radio group or tab list is one Tab stop, and the arrow keys move the choice (the ARIA
 * "roving tabindex" pattern). Done by rule for the common shape only:
 *
 *   <div role="radiogroup" …>{options.map((o) => <button role="radio" aria-checked={picked === o} onClick={() => setPicked(o)} …>)}</div>
 *
 * (or role="tablist" / role="tab" / aria-selected). The picked option is the one Tab stop (tabIndex 0, the rest -1),
 * and the group moves the choice with the arrow keys, and the focus with it. Any other shape (options written out one
 * by one, state kept elsewhere, a group that already handles keys) is left alone: AI fix does those.
 */
import { tagEnd } from "./jsx.ts"

export type RovingChange = { group: string; kind: "radio group" | "tab list" }

const GROUP = /role=["'](radiogroup|tablist)["']/g

export function rovingGroups(code: string): { code: string; changes: RovingChange[] } {
  const edits: Array<{ at: number; insert: string }> = []
  const changes: RovingChange[] = []
  for (const m of code.matchAll(GROUP)) {
    const open = code.lastIndexOf("<", m.index!)
    if (open < 0) continue
    const { end } = tagEnd(code, open)
    const groupAttrs = code.slice(open, end)
    if (/\bonKeyDown=/.test(groupAttrs)) continue
    const isTabs = m[1] === "tablist"
    // the options, from one .map() right inside the group (before the next group, if any)
    const nextGroup = code.slice(end).search(GROUP)
    const body = code.slice(end, nextGroup < 0 ? undefined : end + nextGroup)
    const map = body.match(/\{\s*([\w.]+)\.map\(\(?\s*(\w+)(?:\s*,\s*\w+)?\s*\)?\s*=>\s*\(?\s*</)
    if (!map) continue
    const [, list, item] = map
    const childAt = end + map.index! + map[0].length - 1
    const child = code.slice(childAt, tagEnd(code, childAt).end)
    if (!new RegExp(`role=["']${isTabs ? "tab" : "radio"}["']`).test(child) || /\btabIndex=/.test(child)) continue
    const state = child.match(new RegExp(`aria-${isTabs ? "selected" : "checked"}=\\{\\s*(?:(\\w+)\\s*===\\s*${item}|${item}\\s*===\\s*(\\w+))\\s*\\}`))
    const picked = state?.[1] ?? state?.[2]
    const setter = child.match(new RegExp(`onClick=\\{\\s*\\(\\)\\s*=>\\s*(\\w+)\\(\\s*${item}\\s*\\)\\s*\\}`))?.[1]
    if (!picked || !setter) continue
    const keys = isTabs ? `e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0` : `e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0`
    // valid in .tsx and .jsx alike: no type assertions
    const onKeyDown = ` onKeyDown={(e) => { const step = ${keys}; if (!step) return; e.preventDefault(); const i = (${list}.indexOf(${picked}) + step + ${list}.length) % ${list}.length; ${setter}(${list}[i]); const el = e.currentTarget.children.item(i); if (el instanceof HTMLElement) el.focus() }}`
    // right after the tag name of each: "<div" + attrs, "<button" + attrs
    edits.push({ at: open + 1 + (groupAttrs.match(/^<([\w.]+)/)?.[1].length ?? 0), insert: onKeyDown })
    // the option's attributes one per line: tabIndex gets its own line, at their indent
    const childName = child.match(/^<([\w.]+)/)?.[1] ?? ""
    const indent = child.slice(1 + childName.length).match(/^\n([ \t]+)\S/)?.[1]
    const tabIndex = `tabIndex={${picked} === ${item} ? 0 : -1}`
    edits.push({ at: childAt + 1 + childName.length, insert: indent ? `\n${indent}${tabIndex}` : ` ${tabIndex}` })
    changes.push({ group: groupAttrs.match(/aria-label=["']([^"']+)["']/)?.[1] ?? (isTabs ? "tab list" : "radio group"), kind: isTabs ? "tab list" : "radio group" })
  }
  let out = code
  for (const e of edits.sort((a, b) => b.at - a.at)) out = out.slice(0, e.at) + e.insert + out.slice(e.at)
  return { code: out, changes }
}
