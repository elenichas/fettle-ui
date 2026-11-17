/**
 * Merging two values of a component's prop in the code, without AI, for components written the plain way:
 *
 *   variant?: "primary" | "dark" | "sulphur"          the type
 *   { variant = "primary", … }                         the default
 *   variant === "dark" && "bg-obsidian text-white",    one line of classes per value
 *
 * The dropped value's line goes (or the kept value's classes become the merged ones), it leaves the type, the default
 * moves when it was the default, and every use of it (<Button variant="dark">, and the plain string choices in
 * variant={x ? "dark" : "light"}) becomes the kept value. A use whose value is computed some other way
 * (variant={tone}) cannot be known from the code: it is reported, for Claude or a person.
 */
import fs from "node:fs"
import path from "node:path"

export type MergeVariantOp = { op: "merge-variant"; file: string; component: string; prop: string; from: string; into: string; classes?: string }
export type Use = { file: string; line: number; value: string | null; expr?: string }

const SKIP = /(^|\/)(node_modules|\.git|dist|build|\.next|out|coverage)(\/|$)/
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** The repo's source files, relative to it. */
export function sourceFiles(repoDir: string): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.relative(repoDir, path.join(dir, d.name))
      if (SKIP.test(rel)) continue
      if (d.isDirectory()) walk(path.join(dir, d.name))
      else if (/\.(tsx|jsx)$/.test(d.name)) out.push(rel)
    }
  }
  walk(repoDir)
  return out
}

/**
 * Whether a file uses this component: it is the file the component is written in, or it imports the component from
 * there ("@/components/ui", "./ui", "../ui/index"). Another component with the same name (a kit's Button) is not it.
 */
export function usesComponentFrom(text: string, file: string, component: string, from: string, aliasRoot = ""): boolean {
  const bare = (f: string) => f.replace(/\.(tsx?|jsx?)$/, "").replace(/\/index$/, "")
  if (bare(file) === bare(from)) return true
  for (const m of text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g)) {
    if (!m[1].split(",").some((n) => n.trim().split(/\s+as\s+/)[0] === component)) continue
    const spec = m[2]
    const target = spec.startsWith("@/") ? path.posix.join(aliasRoot, spec.slice(2)) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(file), spec) : null
    if (target && bare(target) === bare(from)) return true
  }
  return false
}

/** Where each `<Component …>` opening tag starts and ends (its `>`), skipping strings and {expressions}. */
export function openings(text: string, component: string): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = []
  const re = new RegExp(`<${esc(component)}(?=[\\s/>])`, "g")
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let i = m.index + m[0].length
    let depth = 0
    let quote: string | null = null
    for (; i < text.length; i++) {
      const c = text[i]
      if (quote) {
        if (c === "\\") i++
        else if (c === quote) quote = null
      } else if (c === '"' || c === "'" || c === "`") quote = c
      else if (c === "{") depth++
      else if (c === "}") depth--
      else if (c === ">" && depth === 0) break
    }
    out.push({ start: m.index, end: i })
  }
  return out
}

/** The prop in one opening tag: a string ("dark"), an {expression}, or nothing. */
function propOf(tag: string, prop: string): { kind: "string"; value: string; at: number; len: number } | { kind: "expr"; expr: string; at: number; len: number } | null {
  const m = new RegExp(`\\s${esc(prop)}=("([^"]*)"|'([^']*)'|\\{)`).exec(tag)
  if (!m) return null
  const at = m.index + 1
  if (m[1] !== "{") return { kind: "string", value: m[2] ?? m[3], at, len: m[0].length - 1 }
  let depth = 0
  let i = m.index + m[0].length - 1
  for (; i < tag.length; i++) {
    if (tag[i] === "{") depth++
    else if (tag[i] === "}" && --depth === 0) break
  }
  return { kind: "expr", expr: tag.slice(m.index + m[0].length, i), at, len: i + 1 - at }
}

/** An expression made of string choices only (x ? "dark" : "light"), whose string values can be swapped safely. */
const plainChoice = (expr: string) => /["']/.test(expr) && !/[`(]/.test(expr.replace(/\([^()]*\)/g, ""))

/** Every use of the component in the repo, with the prop's value (null: not given, so the default). */
export function usesOf(repoDir: string, component: string, prop: string, from: string, aliasRoot = ""): Use[] {
  const out: Use[] = []
  for (const file of sourceFiles(repoDir)) {
    const text = fs.readFileSync(path.join(repoDir, file), "utf8")
    if (!text.includes(`<${component}`) || !usesComponentFrom(text, file, component, from, aliasRoot)) continue
    for (const o of openings(text, component)) {
      const tag = text.slice(o.start, o.end)
      const line = text.slice(0, o.start).split("\n").length
      const p = propOf(tag, prop)
      out.push(p?.kind === "string" ? { file, line, value: p.value } : p?.kind === "expr" ? { file, line, value: null, expr: p.expr.trim() } : { file, line, value: null })
    }
  }
  return out
}

/** The component's default for the prop (`{ variant = "primary"`), when it has one. */
export function defaultOf(text: string, prop: string): string | null {
  return new RegExp(`[{,]\\s*${esc(prop)}\\s*=\\s*["']([\\w-]+)["']`).exec(text)?.[1] ?? null
}

/**
 * How many uses each value has: given as a string, by default, or inside a plain choice; and the uses whose value
 * cannot be read from the code.
 */
export function countUses(repoDir: string, componentFile: string, component: string, prop: string, aliasRoot = "") {
  const def = fs.existsSync(path.join(repoDir, componentFile)) ? defaultOf(fs.readFileSync(path.join(repoDir, componentFile), "utf8"), prop) : null
  const uses = usesOf(repoDir, component, prop, componentFile, aliasRoot)
  const counts: Record<string, number> = {}
  const where: Record<string, string[]> = {}
  const unknown: Use[] = []
  const add = (v: string, u: Use) => ((counts[v] = (counts[v] ?? 0) + 1), (where[v] = [...(where[v] ?? []), `${u.file}:${u.line}`]))
  for (const u of uses) {
    if (u.value !== null) add(u.value, u)
    else if (u.expr === undefined) def ? add(def, u) : unknown.push(u)
    else if (plainChoice(u.expr)) for (const v of new Set([...u.expr.matchAll(/["']([\w-]+)["']/g)].map((m) => m[1]))) add(v, u)
    else unknown.push(u)
  }
  return { default: def, counts, where, unknown }
}

/** The component's own file after the merge. */
export function mergeInDefinition(text: string, op: MergeVariantOp): string {
  const line = (v: string) => new RegExp(`^([ \\t]*)${esc(op.prop)}\\s*===\\s*["']${esc(v)}["']\\s*&&\\s*(["'\`])(.*?)\\2(\\s*,?)[ \\t]*\\r?\\n`, "m")
  const fromLine = line(op.from)
  const intoLine = line(op.into)
  if (!fromLine.test(text) || !intoLine.test(text)) throw new Error(`${op.component} in ${op.file} is not written as \`${op.prop} === "${op.from}" && "…"\`, so the canvas cannot merge it by itself`)
  let out = text.replace(fromLine, "")
  if (op.classes !== undefined) out = out.replace(intoLine, (_m, indent: string, q: string, _c: string, comma: string) => `${indent}${op.prop} === "${op.into}" && ${q}${op.classes}${q}${comma}\n`)
  // the type: variant?: "primary" | "dark" | …
  out = out.replace(new RegExp(`(${esc(op.prop)}\\??\\s*:\\s*)([^;\\n]*)`), (m, head: string, union: string) => {
    if (!new RegExp(`["']${esc(op.from)}["']`).test(union)) return m
    const parts = union.split("|").map((s) => s.trim()).filter((s) => s && !new RegExp(`^["']${esc(op.from)}["']$`).test(s))
    return `${head}${parts.join(" | ")}`
  })
  // the default
  out = out.replace(new RegExp(`([{,]\\s*${esc(op.prop)}\\s*=\\s*)["']${esc(op.from)}["']`), `$1"${op.into}"`)
  return out
}

/** One file's uses after the merge, and the uses it could not change (their value is computed). */
export function mergeInUses(text: string, op: MergeVariantOp): { text: string; changed: number; left: number[] } {
  let out = ""
  let last = 0
  let changed = 0
  const left: number[] = []
  for (const o of openings(text, op.component)) {
    const tag = text.slice(o.start, o.end)
    const p = propOf(tag, op.prop)
    let next = tag
    if (p?.kind === "string" && p.value === op.from) next = tag.slice(0, p.at) + `${op.prop}="${op.into}"` + tag.slice(p.at + p.len)
    else if (p?.kind === "expr") {
      if (plainChoice(p.expr)) {
        const swapped = p.expr.replace(new RegExp(`(["'])${esc(op.from)}\\1`, "g"), `"${op.into}"`)
        if (swapped !== p.expr) next = tag.slice(0, p.at) + `${op.prop}={${swapped}}` + tag.slice(p.at + p.len)
      } else left.push(text.slice(0, o.start).split("\n").length)
    }
    if (next !== tag) changed++
    out += text.slice(last, o.start) + next
    last = o.end
  }
  return { text: out + text.slice(last), changed, left }
}

/** Carry a variant merge out in a checkout. */
export function applyMergeVariant(op: MergeVariantOp, repoDir: string, aliasRoot = ""): { summary: string; left: string[] } {
  const def = path.join(repoDir, op.file)
  if (!fs.existsSync(def)) throw new Error(`${op.file} is not in the repo`)
  fs.writeFileSync(def, mergeInDefinition(fs.readFileSync(def, "utf8"), op))
  let changed = 0
  const files = new Set<string>()
  const left: string[] = []
  for (const file of sourceFiles(repoDir)) {
    const abs = path.join(repoDir, file)
    const text = fs.readFileSync(abs, "utf8")
    if (!text.includes(`<${op.component}`) || !usesComponentFrom(text, file, op.component, op.file, aliasRoot)) continue
    const r = mergeInUses(text, op)
    if (r.changed) (fs.writeFileSync(abs, r.text), files.add(file))
    changed += r.changed
    left.push(...r.left.map((l) => `${file}:${l}`))
  }
  const look = op.classes !== undefined ? `; “${op.into}” now has the merged look` : ""
  return {
    summary: `Merged ${op.component} ${op.prop} “${op.from}” into “${op.into}” in ${op.file}${look}; ${changed} use${changed === 1 ? "" : "s"} changed in ${files.size} file${files.size === 1 ? "" : "s"}.`,
    left,
  }
}
