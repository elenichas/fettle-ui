/** Restyle by role: hand-written controls take the library's look for their role (primary, secondary, field…). */
import { TAG, tagEnd } from "./jsx.ts"
import { Change, ComponentRecipe, Recipes } from "./types.ts"

/** The `style={{ … }}` attribute: its text and where it sits in the attribute string. */
export function styleAttr(attrs: string): { start: number; end: number; body: string } | null {
  const at = attrs.search(/\bstyle=\{\{/)
  if (at < 0) return null
  let depth = 0
  for (let i = attrs.indexOf("{", at); i < attrs.length; i++) {
    if (attrs[i] === "{") depth++
    else if (attrs[i] === "}" && --depth === 0) return { start: at, end: i + 1, body: attrs.slice(attrs.indexOf("{{", at) + 2, i - 1) }
  }
  return null
}

/**
 * Second pass: give each element the app's own styling for its role, instead of patched values.
 * Inline styles go; classes come from the project's recipes; the main action and images become the
 * library's components; repeated choices get a real selected state (aria-pressed) styled by the recipe.
 */
export function restyleByRole(code: string, r: Recipes, projectId: string): { code: string; changes: Change[] } {
  const changes: Change[] = []
  const note = (detail: string) => changes.push({ rule: "App styles", detail, policy: "theme-alignment" })
  const imports = new Map<string, Set<string>>()
  const use = (c: ComponentRecipe) => imports.set(c.from, (imports.get(c.from) ?? new Set()).add(c.component))
  const stack: Array<{ name: string; rename?: string }> = []
  let out = ""
  let last = 0
  let rootDone = false

  for (const m of code.matchAll(TAG)) {
    const at = m.index!
    if (at < last) continue
    const [, closing, name] = m
    if (closing) {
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
    if (/[\w)\]]$/.test(code.slice(Math.max(0, at - 1), at))) continue
    const { end, selfClosing } = tagEnd(code, at)
    let attrs = code.slice(at + 1 + name.length, end - (selfClosing ? 2 : 1))
    if (!/^[a-z]/.test(name)) {
      out += code.slice(last, at) + `<${name}${attrs}${selfClosing ? "/>" : ">"}`
      last = end
      if (!selfClosing) stack.push({ name })
      continue
    }
    const style = styleAttr(attrs)
    const s = style?.body ?? ""
    const dropStyle = () => {
      const st = styleAttr(attrs)
      if (st) attrs = attrs.slice(0, st.start).trimEnd() + attrs.slice(st.end)
    }
    const setClass = (cls: string) => {
      attrs = attrs.replace(/\s*className="[^"]*"/, "")
      attrs = ` className="${cls}"` + attrs
    }
    const label = `<${name}>`
    let rename: string | undefined
    let tagName = name

    const isRoot = !rootDone && stack.every((f) => !/^[a-z]/.test(f.name))
    if (isRoot) rootDone = true
    const repeated = /\bkey=/.test(attrs)
    // Never restyle what the rules cannot read safely: classes computed in code (cn(...), a condition), or
    // inline styles that carry layout or position (a grid, an overlay, a sliding track). Those keep working as written.
    const dynamicClass = /\bclassName=\{/.test(attrs)
    const layoutStyle = !!style && /\b(display|grid\w*|position|inset|top|left|right|bottom|width|height|minHeight|maxHeight|flex\w*|transform|translate|zIndex|overflow)\s*:/.test(style.body)
    if (dynamicClass || layoutStyle || isRoot) {
      out += code.slice(last, at) + `<${name}${attrs}${selfClosing ? "/>" : ">"}`
      last = end
      if (!selfClosing) stack.push({ name })
      continue
    }
    // Only restyle what is off the system: inline styles, hard-coded values, or no styling at all.
    // Elements already styled with the app's classes (by you or an AI fix) are left as they are.
    const offSystem = !!style || /\b(?:bg|text|border)-\[#|\btext-\[\d+(?:\.\d+)?px\]/.test(attrs.replace(/text-\[(?:12|13|13\.5|14|14\.5|15|16|17|22|26|38|56|64)px\]/g, "")) || !/\bclassName=/.test(attrs)

    if (!offSystem && name !== "img") {
      // keep it
    } else if (isRoot && r.card && /^(div|section|article|form|aside)$/.test(name)) {
      const max = s.match(/maxWidth\s*:\s*(\d+)/)?.[1]
      dropStyle()
      setClass(max ? r.card.replace(/max-w-\[\d+px\]/, `max-w-[${max}px]`) : r.card)
      note(`${label} → the app's card surface`)
    } else if (/^h[1-4]$/.test(name) && r.heading) {
      dropStyle()
      setClass(r.heading)
      note(`${label} → the app's heading style`)
    } else if (name === "p" && r.body) {
      dropStyle()
      setClass(r.body)
      note(`${label} → the app's body text`)
    } else if (/^(span|small)$/.test(name) && r.caption && /display\s*:\s*["']block|fontSize/.test(s)) {
      dropStyle()
      setClass(r.caption)
      note(`${label} → the app's caption text`)
    } else if (/^(textarea|input)$/.test(name) && r.input) {
      dropStyle()
      setClass(r.input + (name === "textarea" ? " min-h-24" : ""))
      note(`${label} → the app's text field`)
    } else if (name === "img" && r.image) {
      dropStyle()
      attrs = attrs.replace(/\s*className=("[^"]*"|\{[^}]*\})/, "")
      if (r.image.className) attrs += ` className="${r.image.className}"`
      tagName = r.image.component
      use(r.image)
      note(`<img> → the library's ${r.image.component}`)
    } else if (name === "button" && repeated && r.choice) {
      // a repeated toggle: its "selected" background becomes a real state the app styles
      const cond = s.match(/background(?:Color)?\s*:\s*([^?,{}]+?)\s*\?/)?.[1]?.trim()
      dropStyle()
      setClass(r.choice)
      if (cond && !/\baria-pressed=/.test(attrs)) attrs += ` aria-pressed={${cond}}`
      if (!/\btype=/.test(attrs)) attrs = ` type="button"` + attrs
      note(`repeated <button> → the app's choice style${cond ? `, selected when ${cond} (aria-pressed)` : ""}`)
    } else if (name === "button" && !repeated && r.action) {
      dropStyle()
      attrs = attrs.replace(/\s*className=("[^"]*"|\{[^}]*\})/, "").replace(/\s*type="button"/, "")
      if (r.action.props) attrs += ` ${r.action.props}`
      tagName = r.action.component
      rename = r.action.component
      use(r.action)
      note(`<button> → the library's ${r.action.component}`)
    } else if (name === "div" && style) {
      // layout containers keep their layout, as the app's classes
      const cls = [/display\s*:\s*["']flex/.test(s) ? (stack.length && r.choiceGroup && /\.map\(/.test(code.slice(end, end + 400)) ? r.choiceGroup : "flex gap-2") : ""].filter(Boolean).join(" ")
      dropStyle()
      if (cls) setClass(cls)
      note(`${label} inline layout → classes`)
    }

    out += code.slice(last, at) + `<${tagName}${attrs}${selfClosing ? "/>" : ">"}`
    last = end
    if (!selfClosing) stack.push({ name, rename })
  }
  out += code.slice(last)

  // import the library components the recipes used
  for (const [from, names] of imports) {
    const spec = `@repo/${projectId}/${from}`
    const existing = out.match(new RegExp(`import \\{([^}]*)\\} from "${spec.replace(/[/.]/g, "\\$&")}"`))
    if (existing) {
      const have = new Set(existing[1].split(",").map((x) => x.trim()).filter(Boolean))
      for (const n of names) have.add(n)
      out = out.replace(existing[0], `import { ${[...have].join(", ")} } from "${spec}"`)
    } else {
      const lastImport = [...out.matchAll(/^import .*$/gm)].pop()
      const line = `import { ${[...names].join(", ")} } from "${spec}"`
      out = lastImport ? out.slice(0, lastImport.index! + lastImport[0].length) + "\n" + line + out.slice(lastImport.index! + lastImport[0].length) : line + "\n" + out
    }
  }
  return { code: out, changes }
}
