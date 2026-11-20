/**
 * One of the theme's button styles: a library button whose variant should be filled, but whose caller cancels the
 * fill (bg-transparent, bg-none…), gets its variant's look back. The classes that cancel the fill come off its
 * className; a bare variant (outline, ghost, link…) is left alone. No AI. (The finding: src/preview/button-style.ts.)
 */
import { tagEnd } from "./jsx.ts"
import type { Change } from "./types.ts"

/** Variants meant to show what is behind them (the same list as src/preview/button-style.ts). */
const BARE = /^(outline|ghost|link|plain|text|bare|quiet|subtle|minimal|transparent|unstyled|link-quiet)$/i
/** Classes that take a button's fill away (any state prefix, with or without !). */
const CANCEL = /(?<![\w\-[\]#./:])(?:!?)(?:bg-transparent|bg-none|bg-inherit|bg-white\/0|bg-black\/0)(?![\w\-/[\]])/g

export function restoreButtonVariants(code: string, buttons: string[]): { code: string; changes: Change[] } {
  const changes: Change[] = []
  if (!buttons.length) return { code, changes }
  const names = buttons.map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")
  const edits: Array<{ start: number; end: number; next: string }> = []
  for (const m of code.matchAll(new RegExp(`<(${names})\\b`, "g"))) {
    const { end } = tagEnd(code, m.index)
    const tag = code.slice(m.index, end)
    const variant = /\bvariant=(?:"([^"]*)"|\{["'`]([^"'`]*)["'`]\})/.exec(tag)
    const v = variant?.[1] ?? variant?.[2] ?? "default"
    if (BARE.test(v)) continue
    const cls = /\bclassName=(?:"([^"]*)"|\{["'`]([^"'`]*)["'`]\})/.exec(tag)
    const list = cls?.[1] ?? cls?.[2]
    if (!list || !CANCEL.test(list)) continue
    CANCEL.lastIndex = 0
    const removed = list.match(CANCEL) ?? []
    const kept = list.replace(CANCEL, "").replace(/\s+/g, " ").trim()
    const next = tag.replace(list, kept).replace(/\s*className=(?:""|\{["'`]["'`]\})/, "")
    edits.push({ start: m.index, end, next })
    const label = /^[^<]*/.exec(code.slice(end))?.[0].trim().slice(0, 24)
    changes.push({ rule: "The theme's button styles", detail: `<${m[1]}${label ? ` “${label}”` : ""}>: removed ${removed.join(" ")}, so its ${v} variant shows its fill`, policy: "theme-alignment" })
  }
  for (const e of edits.reverse()) code = code.slice(0, e.start) + e.next + code.slice(e.end)
  return { code, changes }
}
