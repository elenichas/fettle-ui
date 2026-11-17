/** A small JSX scanner: where an opening tag ends, and adding classes to an element's attributes. */

/** Index just past the ">" that ends the opening tag starting at `start`, skipping braces and strings. */
export function tagEnd(code: string, start: number): { end: number; selfClosing: boolean } {
  let depth = 0
  let quote: string | null = null
  for (let i = start; i < code.length; i++) {
    const c = code[i]
    if (quote) {
      if (c === quote && code[i - 1] !== "\\") quote = null
      continue
    }
    if (c === '"' || c === "'" || c === "`") quote = c
    else if (c === "{") depth++
    else if (c === "}") depth--
    else if (c === ">" && depth === 0) return { end: i + 1, selfClosing: code[i - 1] === "/" }
  }
  return { end: code.length, selfClosing: false }
}

export const TAG = /<(\/?)([a-zA-Z][\w.]*)/g

/**
 * A tag's attributes with classes added, without ever writing a second className: a string gets them appended, a
 * class-merging call (cn, clsx, twMerge…) takes them as one more argument (on its own line when the call is written
 * over several), and any other expression is wrapped in a template so its result keeps them.
 */
export function addClassTo(attrs: string, cls: string): string {
  if (/className="/.test(attrs)) return attrs.replace(/className="([^"]*)"/, (_s, c) => `className="${c} ${cls}"`)
  const at = attrs.indexOf("className={")
  if (at < 0) return ` className="${cls}"` + attrs
  let depth = 0
  for (let i = at + "className=".length; i < attrs.length; i++) {
    if (attrs[i] === "{") depth++
    else if (attrs[i] === "}" && --depth === 0) {
      const expr = attrs.slice(at + "className={".length, i)
      const call = /^(\s*(?:cn|clsx|cx|twMerge|classNames)\()([\s\S]*?)(,?)(\s*)\)\s*$/.exec(expr)
      const merged = call ? (/\n/.test(call[4]) ? `${call[1]}${call[2]},${call[4]}  "${cls}"${call[3]}${call[4]})` : `${call[1]}${call[2]}, "${cls}")`) : `\`\${${expr}} ${cls}\``
      return attrs.slice(0, at) + `className={${merged}}` + attrs.slice(i + 1)
    }
  }
  return attrs
}
