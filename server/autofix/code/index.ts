/**
 * Autofix for a React component: it walks the JSX opening and closing tags with a small scanner (not a full parser),
 * keeping a stack so it knows each element's ancestors: the background a text sits on, and which closing tag belongs
 * to a renamed element. Each element goes through the rules in this folder, in order.
 */
import type { PolicyChoices } from "../../../src/project/fixes/policies.ts"
import { TAG, tagEnd } from "../jsx.ts"
import type { AutofixConfig, Change } from "../types.ts"
import { brandRules } from "./brand.ts"
import { scaleRules } from "./scale.ts"
import { classesRules } from "./classes.ts"
import { a11yRules } from "./a11y.ts"
import { surfacesRules } from "./surfaces.ts"
import type { Element, Frame } from "./element.ts"
import { palette } from "./palette.ts"
import { rovingGroups } from "../roving.ts"

/**
 * `allow`: the policies one finding is about. Only their rules act (a change under no policy waits for Autofix all),
 * so Autofix on one finding fixes that finding and nothing else.
 */
export function autofixCode(code: string, tokens: Array<{ name: string; value: string }>, cfg: AutofixConfig, choices: PolicyChoices = {}, allow?: ReadonlySet<string>): { code: string; changes: Change[] } {
  // (each rule asks the palette whether its policy is on: t.on)
  const t = palette(tokens, cfg, choices, allow)
  const changes: Change[] = []
  const note = (rule: string, detail: string, policy?: string) => void changes.push({ rule, detail, policy })
  /* policy "keyboard": a radio group or tab list is one Tab stop, the arrow keys move inside (the common shape only) */
  if (t.pol("keyboard") === "aria-patterns" && (!allow || allow.has("keyboard"))) {
    const roving = rovingGroups(code)
    code = roving.code
    for (const g of roving.changes) note("Accessibility", `${g.kind} “${g.group}” → one Tab stop, arrow keys move the choice`, "keyboard")
  }

  const stack: Frame[] = []
  const pageBg = t.colours.get(cfg.page) ?? [255, 255, 255]
  let out = ""
  let last = 0

  for (const m of code.matchAll(TAG)) {
    const at = m.index!
    if (at < last) continue
    const [, closing, name] = m
    if (closing) {
      // closing tag: rename it if its opening tag was renamed
      const idx = stack.map((f) => f.name).lastIndexOf(name)
      if (idx >= 0) {
        const f = stack[idx]
        stack.length = idx
        if (f.rename) {
          out += code.slice(last, at) + `</${f.rename}`
          last = at + 2 + name.length
        }
      }
      continue
    }
    // TypeScript generics like Array<string> or useState<number>: not JSX
    if (/[\w)\]]$/.test(code.slice(Math.max(0, at - 1), at))) continue
    const { end, selfClosing } = tagEnd(code, at)
    const attrs = code.slice(at + 1 + name.length, end - (selfClosing ? 2 : 1))
    const host = /^[a-z]/.test(name)
    const parent = stack[stack.length - 1] as Frame | undefined
    // Over a photo: an absolutely positioned layer placed after a photo in the same box (a scrim, a caption), or
    // anything inside one. Content that merely follows a photo (a card's text under its image) is not over it.
    const overPhoto = !!parent && (!!parent.overPhoto || (!!parent.photo && /\babsolute\b/.test(code.slice(at, end))))
    if (/^(Photo|img)$/.test(name) && parent) parent.photo = true
    // a heading's own text names what follows it (a scroller's region label)
    if (/^h[1-4]$/.test(name) && parent && !selfClosing) {
      const text = code.slice(end, code.indexOf("<", end)).trim()
      if (text && !/[{}]/.test(text)) parent.heading = text
    }
    const parentBg = stack.length ? stack[stack.length - 1].bg : pageBg
    // light text set here or inherited: a see-through white surface would wash it out
    const light = /(?:^|[\s"'`])text-white(?![\w/-])/.test(attrs) || (!/(?:^|[\s"'`])text-(?!white|\[|xs|sm|base|lg|\dxl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)[a-z]/.test(attrs) && !!stack[stack.length - 1]?.light)

    const el: Element = { name, label: `<${name}>`, attrs, bg: parentBg, own: [], parent, parentBg, overPhoto, light, selfClosing }
    if (host) {
      brandRules(el, t, note)
      scaleRules(el, t, note)
      classesRules(el, t, note)
      a11yRules(el, t, note)
      surfacesRules(el, t, note)
      // tidy commas left behind by removals, only where a rule changed something, and never joining lines (a fix for
      // one finding, and taking one back, go line by line: server/autofix/only.ts)
      if (el.attrs !== attrs)
        el.attrs = el.attrs
          .replace(/\{\{[ \t]*,/g, "{{ ")
          .replace(/,([ \t]*),/g, ",$1")
          .replace(/,[ \t]*\}\}/g, " }}")
          .replace(/style=\{\{\s*\}\}/g, "")
    }

    out += code.slice(last, at) + `<${el.rename ?? name}${el.attrs}${selfClosing ? "/>" : ">"}`
    last = end
    if (!selfClosing) stack.push({ name, rename: el.rename, bg: el.bg, light, overPhoto })
  }
  out += code.slice(last)
  return { code: out, changes }
}
