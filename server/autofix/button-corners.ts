/**
 * Hand-written buttons with other corners than the library's button (the Theme's "Button shape", scripts/theme.mjs),
 * fixed in the component or screen that has them. The same swap the Theme's own Autofix makes across the app, here on
 * one draft: the scan says which corners this code's buttons have and what the library's are.
 */
import { chosen } from "../../src/project/fixes/policies.ts"
import { addClassTo, tagEnd } from "./jsx.ts"
import type { Change } from "./types.ts"

export type CornerItem = { value: string; to?: string; how?: string; add?: boolean; label?: string }

const has = (tag: string, cls: string) => new RegExp(`(?<![\\w\\-\\[\\]#./:])${cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w\\-/\\[\\]])`).test(tag)

export function alignButtonCorners(code: string, items: CornerItem[], policies: Parameters<typeof chosen>[0]): { code: string; changes: Change[] } {
  const changes: Change[] = []
  const todo = items.filter((it) => it.to && (it.how === "same" || chosen(policies, "shape") === "snap"))
  for (const value of new Set(todo.map((it) => it.value))) {
    const group = todo.filter((it) => it.value === value)
    const { to, add } = group[0]
    const tags: Array<{ start: number; end: number }> = []
    for (const m of code.matchAll(/<(?:motion\.)?button\b/g)) {
      const { end } = tagEnd(code, m.index)
      const tag = code.slice(m.index, end)
      if (add ? !/(?<![\w-])rounded(?![\w])/.test(tag) : has(tag, value)) tags.push({ start: m.index, end })
    }
    // the scan counted the buttons with these corners: when the code now has another number of them, which ones the
    // scan meant cannot be told, and nothing is changed
    if (tags.length !== group.length) continue
    for (const t of tags.reverse()) {
      const tag = code.slice(t.start, t.end)
      const name = /^<[\w.]+/.exec(tag)![0]
      const next = add ? name + addClassTo(tag.slice(name.length), to!) : tag.replace(new RegExp(`(?<![\\w\\-\\[\\]#./:])${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w\\-/\\[\\]])`), to!)
      code = code.slice(0, t.start) + next + code.slice(t.end)
    }
    for (const it of group) changes.push({ rule: "Off the theme", detail: `button${it.label ? ` “${it.label}”` : ""}: ${add ? `no corners → ${to}` : `${value} → ${to}`} (the library button's corners)`, policy: "shape" })
  }
  return { code, changes }
}
