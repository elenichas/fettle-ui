/**
 * Changes to a repo that are the same every time, written in without AI: a consolidation decision the canvas has
 * proved changes nothing anyone can see, and files nothing uses.
 *
 * - replace-button: a hand-written <button> becomes a library component. Its tag is renamed, the classes that gave it
 *   its look are dropped (the component brings its own), the classes that say where it sits are kept (PLACEMENT), the
 *   props the decision names are added, and the import is added. Every other attribute (its handler, its label, its
 *   type) stays exactly as written.
 * - remove: files that nothing imports are deleted.
 * - add-token: a colour the app uses becomes part of its theme: a variable on :root, and a colour class for Tailwind
 *   (--color-<name> in @theme), in the app's stylesheet. Its uses are swapped to the new class (swap-classes).
 * - swap-classes: a value typed by hand becomes the theme's own class (text-[14px] → text-sm), in every place in a file,
 *   or in one element's tag (a hand-written button given the library's corners). The plan is the canvas's, by rules
 *   and the project's policies (src/project/fixes/theme-align.ts).
 *
 * The canvas sends replace-button for a plain <button> with no states in code, after measuring it next to its
 * replacement and showing the reviewer what changes, if anything (src/project/fixes/look-proof.ts): the decision is theirs,
 * the edit is mechanical. A button whose classes depend on a condition, or that needs something new in the library,
 * goes to Claude as before.
 */
import fs from "node:fs"
import path from "node:path"
import { addClassTo, tagEnd } from "./autofix/index.ts"
import type { MergeVariantOp } from "./merge.ts"
import { applyTextEdit } from "./autofix/journeys.ts"

export type Op =
  | { op: "replace-button"; file: string; line: number; component: string; props: Record<string, string>; /** the library file the component is in */ from: string }
  | { op: "remove"; path: string }
  | { op: "swap-classes"; file: string; swaps: Array<{ from: string; to: string }>; line?: number; add?: boolean }
  | { op: "add-token"; file: string; name: string; value: string }
  /** some lines of a file, as they are now and as they will be: a journey fix (server/autofix/journeys.ts) */
  | { op: "edit-text"; file: string; find: string; replace: string }
  /** two values of a component's prop become one (server/merge.ts; written by its own path, not applyOps) */
  | MergeVariantOp

/** A token name and a colour value the canvas may write into a stylesheet by itself. */
const TOKEN_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const TOKEN_COLOUR = /^(#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\([\d\s.,%/+-]+\))$/

/**
 * The stylesheet with a colour added to the theme: `--<name>: <value>` at the end of the first :root block, and
 * `--color-<name>: var(--<name>)` in the first @theme block (or a new @theme inline block), so bg-<name> exists.
 */
export function addToken(css: string, name: string, value: string): string {
  if (!TOKEN_NAME.test(name) || !TOKEN_COLOUR.test(value)) throw new Error(`${name}: ${value} is not a token the canvas can add by itself.`)
  if (new RegExp(`--${name}\\s*:`).test(css)) throw new Error(`The theme already has --${name}.`)
  const closeOf = (start: number) => {
    let depth = 0
    for (let i = css.indexOf("{", start); i < css.length; i++) {
      if (css[i] === "{") depth++
      else if (css[i] === "}" && --depth === 0) return i
    }
    return -1
  }
  const insert = (at: number, text: string) => (css = css.slice(0, at) + text + css.slice(at))
  const root = /(^|[}\n])\s*:root\s*\{/.exec(css)
  const rootEnd = root ? closeOf(root.index) : -1
  if (rootEnd < 0) css = `:root {\n  --${name}: ${value};\n}\n${css}`
  else insert(rootEnd, `\n  --${name}: ${value};\n`)
  const theme = /@theme[^{]*\{/.exec(css)
  const themeEnd = theme ? closeOf(theme.index) : -1
  if (themeEnd < 0) css += `\n@theme inline {\n  --color-${name}: var(--${name});\n}\n`
  else insert(themeEnd, `\n  --color-${name}: var(--${name});\n`)
  return css
}

/** A class as one token in a class list: md:text-[15px] and !text-[15px] count, text-[15px]/6 does not (as scripts/theme.mjs). */
const classToken = (cls: string) => new RegExp(`(?<![\\w\\-\\[\\]#./])${cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w\\-/\\[\\]])`, "g")
/** What a swap may write: one class, with its variants. */
const CLASS = /^[\w:!.\-[\]#()/%,]+$/

/** Swaps classes in a file's text; returns the new text and how many were swapped. */
export function swapClasses(text: string, op: Extract<Op, { op: "swap-classes" }>): { text: string; swapped: number } {
  if (!op.swaps.every((s) => CLASS.test(s.from) && CLASS.test(s.to))) throw new Error("That swap is not a class the canvas can write in by itself.")
  let swapped = 0
  const swapIn = (s: string) => op.swaps.reduce((t, w) => t.replace(classToken(w.from), () => (swapped++, w.to)), s)
  if (op.line == null) return { text: swapIn(text), swapped }
  // one element: the tag that starts on that line (the scan saw it there)
  const lines = text.split("\n")
  const lineStart = lines.slice(0, Math.max(0, op.line - 1)).join("\n").length + (op.line > 1 ? 1 : 0)
  const at = text.slice(lineStart).search(/<[A-Za-z]/)
  if (at < 0 || text.slice(lineStart, lineStart + at).includes("\n")) throw new Error(`There is no element at ${op.file}:${op.line} any more: main changed since the scan.`)
  const start = lineStart + at
  const { end } = tagEnd(text, start)
  let tag = swapIn(text.slice(start, end))
  if (!swapped && op.add) {
    const name = /^<[\w.]+/.exec(tag)![0]
    tag = name + addClassTo(tag.slice(name.length), op.swaps[0].to)
    swapped = 1
  }
  if (!swapped) throw new Error(`The element at ${op.file}:${op.line} no longer has ${op.swaps.map((s) => s.from).join(", ")}: main changed since the scan.`)
  return { text: text.slice(0, start) + tag + text.slice(end), swapped }
}

/**
 * Classes that say where an element sits in its parent, not what it looks like: they stay on a replaced button (the
 * library component takes them through className), with or without a breakpoint in front.
 */
const PLACEMENT = /^(?:[\w-]+:)*-?(?:absolute|fixed|sticky|relative|static|inset-|top-|bottom-|left-|right-|start-|end-|z-|m[trblxyse]?-|w-full|h-full|min-w-0|flex-1|flex-none|grow|shrink|basis-|self-|justify-self-|place-self-|order-|col-|row-|mx-auto|ml-auto|mr-auto|hidden$|block$|inline-flex$)/
export const placementOnly = (cls: string) => cls.split(/\s+/).filter((c) => PLACEMENT.test(c) && !/^(?:[\w-]+:)*(?:hidden|block|inline-flex)$/.test(c)).join(" ")

const inside = (root: string, rel: string) => {
  const abs = path.resolve(root, rel)
  return abs.startsWith(path.resolve(root) + path.sep) ? abs : null
}

/** A className attribute's range in a tag's attributes: the string, or the expression to its closing brace. */
function classNameRange(attrs: string): [number, number] | null {
  const m = /\sclassName=/.exec(attrs)
  if (!m) return null
  const from = m.index
  const at = from + m[0].length
  if (attrs[at] === '"' || attrs[at] === "'") {
    const end = attrs.indexOf(attrs[at], at + 1)
    return end < 0 ? null : [from, end + 1]
  }
  if (attrs[at] !== "{") return null
  let depth = 0
  let quote = ""
  for (let i = at; i < attrs.length; i++) {
    const c = attrs[i]
    if (quote) {
      if (c === quote && attrs[i - 1] !== "\\") quote = ""
    } else if (c === '"' || c === "'" || c === "`") quote = c
    else if (c === "{") depth++
    else if (c === "}" && --depth === 0) return [from, i + 1]
  }
  return null
}

/** The source with the component imported from `from`: added to an import of that module the file already has, or as a new import after the last one. */
export function withImport(text: string, file: string, name: string, from: string, aliasRoot?: string): string {
  if (new RegExp(`import\\s[^;]*?\\b${name}\\b[^;]*?from\\s`).test(text)) return text
  const noExt = from.replace(/\.(t|j)sx?$/, "")
  const resolves = (spec: string) => {
    const rel = spec.startsWith("@/") ? path.posix.join(aliasRoot ?? "", spec.slice(2)) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(file), spec) : null
    return rel !== null && (rel === noExt || rel === `${noExt}/index`)
  }
  // an import of the same module: one more name in its braces
  for (const m of text.matchAll(/import\s*(type\s+)?\{([^}]*)\}\s*from\s*(["'])([^"']+)\3/g)) {
    if (m[1] || !resolves(m[4])) continue
    const names = m[2].replace(/\s+$/, "")
    const multi = /\n/.test(m[2])
    const next = multi ? `${names.replace(/,\s*$/, "")},\n  ${name},\n` : `${names.replace(/,\s*$/, "")}, ${name} `
    return text.slice(0, m.index) + `import {${next}} from ${m[3]}${m[4]}${m[3]}` + text.slice(m.index + m[0].length)
  }
  // a new import, written the way the file writes its own: "@/…" when it uses that, else a relative path
  const usesAlias = /from\s*["']@\//.test(text) && aliasRoot !== undefined && (aliasRoot === "" || noExt.startsWith(aliasRoot + "/"))
  let spec = usesAlias ? `@/${aliasRoot ? noExt.slice(aliasRoot.length + 1) : noExt}` : path.posix.relative(path.posix.dirname(file), noExt)
  if (!usesAlias && !spec.startsWith(".")) spec = `./${spec}`
  const quote = /from\s*'/.test(text) ? "'" : '"'
  const semi = /from\s*["'][^"']+["'];/.test(text) ? ";" : ""
  const line = `import { ${name} } from ${quote}${spec}${quote}${semi}\n`
  const imports = [...text.matchAll(/^import\s[\s\S]*?from\s*["'][^"']+["'];?[ \t]*\n|^import\s*["'][^"']+["'];?[ \t]*\n/gm)]
  const last = imports[imports.length - 1]
  if (!last) {
    // after a "use client" line, when there is one
    const directive = /^\s*["']use \w+["'];?\s*\n/.exec(text)
    return directive ? text.slice(0, directive[0].length) + line + text.slice(directive[0].length) : line + text
  }
  const at = last.index + last[0].length
  return text.slice(0, at) + line + text.slice(at)
}

/** One hand-written <button>, at a line, as the library component: only its tag, its classes and its props change. */
export function replaceButton(text: string, op: Extract<Op, { op: "replace-button" }>, aliasRoot?: string, opts: { importIt?: boolean } = {}): string {
  const lines = text.split("\n")
  const lineStart = lines.slice(0, Math.max(0, op.line - 1)).join("\n").length + (op.line > 1 ? 1 : 0)
  const at = text.indexOf("<button", lineStart)
  // the button the scan saw starts on that line (the tag may be the line's second thing, never a later line)
  if (at < 0 || text.slice(lineStart, at).includes("\n") || !/[\s>/]/.test(text[at + 7] ?? "")) throw new Error(`There is no <button> at ${op.file}:${op.line} any more: main changed since the scan.`)
  const { end, selfClosing } = tagEnd(text, at)
  const attrs = text.slice(at + "<button".length, end - (selfClosing ? 2 : 1))
  const cls = classNameRange(attrs)
  let kept = attrs
  if (cls) {
    const written = attrs.slice(cls[0], cls[1])
    const plain = /^\sclassName=(["'])([^"']*)\1$/.exec(written)
    // classes computed in code are states: which prop each becomes is a judgment, not an edit
    if (!plain) throw new Error(`The <button> at ${op.file}:${op.line} computes its classes in code, so it cannot be replaced by an edit alone. Apply the plan with AI.`)
    const where = placementOnly(plain[2])
    kept = attrs.slice(0, cls[0]) + (where ? ` className="${where}"` : "") + attrs.slice(cls[1])
  }
  const props = Object.entries(op.props).map(([k, v]) => ` ${k}=${JSON.stringify(v)}`).join("")
  let out = text.slice(0, at) + `<${op.component}${props}${kept}` + text.slice(end - (selfClosing ? 2 : 1))
  if (!selfClosing) {
    const shift = out.length - text.length
    const close = out.indexOf("</button>", end + shift)
    if (close < 0) throw new Error(`The <button> at ${op.file}:${op.line} is not closed where expected.`)
    out = out.slice(0, close) + `</${op.component}>` + out.slice(close + "</button>".length)
  }
  // the import goes last, after every edit that finds its place by line (adding a line at the top would move them)
  return opts.importIt === false ? out : withImport(out, op.file, op.component, op.from, aliasRoot)
}

/** Every replacement's import, once the edits that find their place by line are done. */
export function importsFor(text: string, file: string, replaces: Array<Extract<Op, { op: "replace-button" }>>, aliasRoot?: string): string {
  let out = text
  for (const o of replaces) if (o.file === file) out = withImport(out, o.file, o.component, o.from, aliasRoot)
  return out
}

/** A replacement the canvas may write by itself: a component name and plain props, nothing that could run code. */
export const writable = (o: Extract<Op, { op: "replace-button" }>) => /^[A-Z]\w*$/.test(o.component) && Object.entries(o.props).every(([k, v]) => /^\w+$/.test(k) && /^[\w-]*$/.test(v))

/** Carry the operations out in a checkout. Returns what was done, in words. */
export function applyOps(ops: Op[], repoDir: string, aliasRoot?: string): string {
  const done: string[] = []
  // replacements in one file from the bottom up, so the lines above stay where the scan saw them
  const replaces = ops.filter((o): o is Extract<Op, { op: "replace-button" }> => o.op === "replace-button").sort((a, b) => a.file.localeCompare(b.file) || b.line - a.line)
  for (const o of replaces) {
    const abs = inside(repoDir, o.file)
    if (!abs || !fs.existsSync(abs)) throw new Error(`${o.file} is not in the repo.`)
    if (!writable(o)) throw new Error("That replacement is not one the canvas can write in by itself.")
    fs.writeFileSync(abs, replaceButton(fs.readFileSync(abs, "utf8"), o, aliasRoot, { importIt: false }))
  }
  if (replaces.length) done.push(`Replaced ${replaces.length} hand-written button${replaces.length === 1 ? "" : "s"} with ${[...new Set(replaces.map((r) => r.component))].join(", ")} in ${[...new Set(replaces.map((r) => r.file))].join(", ")}`)
  // one element's swaps first, from the bottom of each file up, then the swaps across whole files
  const swaps = ops.filter((o): o is Extract<Op, { op: "swap-classes" }> => o.op === "swap-classes").sort((a, b) => a.file.localeCompare(b.file) || (b.line ?? -1) - (a.line ?? -1))
  let swapped = 0
  for (const o of swaps) {
    const abs = inside(repoDir, o.file)
    if (!abs || !fs.existsSync(abs)) throw new Error(`${o.file} is not in the repo.`)
    const r = swapClasses(fs.readFileSync(abs, "utf8"), o)
    fs.writeFileSync(abs, r.text)
    swapped += r.swapped
  }
  if (swaps.length) done.push(`Aligned ${swapped} use${swapped === 1 ? "" : "s"} of values typed by hand with the theme's own classes, in ${new Set(swaps.map((s) => s.file)).size} files`)
  // colours added to the theme, in its stylesheet (their uses were swapped above)
  for (const o of ops.filter((x): x is Extract<Op, { op: "add-token" }> => x.op === "add-token")) {
    const abs = inside(repoDir, o.file)
    if (!abs || !fs.existsSync(abs)) throw new Error(`${o.file} is not in the repo.`)
    fs.writeFileSync(abs, addToken(fs.readFileSync(abs, "utf8"), o.name, o.value))
    done.push(`Added --${o.name} (${o.value}) to the theme in ${o.file}`)
  }
  // journey fixes: lines changed in the order they were made
  const texts = ops.filter((x): x is Extract<Op, { op: "edit-text" }> => x.op === "edit-text")
  for (const o of texts) {
    const abs = inside(repoDir, o.file)
    if (!abs || !fs.existsSync(abs)) throw new Error(`${o.file} is not in the repo.`)
    fs.writeFileSync(abs, applyTextEdit(fs.readFileSync(abs, "utf8"), o))
  }
  if (texts.length) done.push(`Changed the way through the app in ${[...new Set(texts.map((t) => t.file))].join(", ")}`)
  // the replaced buttons' imports, now that nothing else finds its place by line
  for (const file of new Set(replaces.map((r) => r.file))) {
    const abs = inside(repoDir, file)!
    fs.writeFileSync(abs, importsFor(fs.readFileSync(abs, "utf8"), file, replaces, aliasRoot))
  }
  for (const o of ops.filter((x): x is Extract<Op, { op: "remove" }> => x.op === "remove")) {
    const abs = inside(repoDir, o.path)
    if (!abs || !fs.existsSync(abs)) throw new Error(`${o.path} is not in the repo.`)
    fs.rmSync(abs, { recursive: true, force: true })
    done.push(`Removed ${o.path}`)
  }
  return `${done.join(". ")}. No AI was used.`
}
