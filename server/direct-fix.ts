/** A fix written into the repo as it is, without AI: only when it changes code inside declarations the file already has. */
import fs from "node:fs"
import path from "node:path"
import { parseAst } from "vite"
import { draftFromSource } from "./drafts.ts"
import type { LoadedProject } from "./projects.ts"

export type Decl = { names: string[]; start: number; end: number; code: string }
/** A file's imports and top-level declarations. A declaration's code is without its export keywords, so a draft's copy compares with the source's. */
export function topLevel(text: string, file: string): { imports: string[]; decls: Decl[] } {
  type Node = { type: string; start: number; end: number; declaration?: Node | null; id?: { name?: string } | null; declarations?: Array<{ id?: { name?: string } }> }
  const body = (parseAst(text, { lang: /x$/.test(file) ? "tsx" : "ts" } as never) as unknown as { body: Node[] }).body
  const namesOf = (n: Node): string[] => {
    const d = n.type === "ExportNamedDeclaration" || n.type === "ExportDefaultDeclaration" ? n.declaration : n
    if (!d) return []
    if (d.declarations) return d.declarations.map((x) => x.id?.name).filter((x): x is string => !!x)
    return d.id?.name ? [d.id.name] : []
  }
  const squash = (s: string) => s.replace(/\s+/g, " ").trim()
  return {
    imports: body.filter((n) => n.type === "ImportDeclaration").map((n) => squash(text.slice(n.start, n.end)).replace(/;$/, "")),
    decls: body
      .filter((n) => n.type !== "ImportDeclaration")
      .map((n) => ({ names: namesOf(n), start: n.start, end: n.end, code: text.slice(n.start, n.end).replace(/^export\s+(?:default\s+)?/, "") }))
      .filter((d) => d.names.length),
  }
}

export type DirectPlan = { file: string; names: string[]; edits: Array<{ name: string; code: string }> } | { reason: string }
/**
 * Whether a React fix can go into the repo as it is, and how. It can when the draft only changes code inside
 * declarations the source file already has: the same imports, no declaration added or removed. Then each changed
 * declaration replaces the one of the same name, and nothing else in the file moves. Anything more (a new import, a
 * new helper, a changed signature other files must follow) is for Claude. `repoDir` is the checkout to compare with.
 */
export function directPlan(p: LoadedProject, draftFile: string, repoDir: string): DirectPlan {
  try {
    const draft = fs.readFileSync(draftFile, "utf8")
    const from = /Copied from (\S+):\d+\./.exec(draft)?.[1]
    const parts = (draft.match(/export const parts\s*=\s*\{([^}]*)\}/)?.[1] ?? "").split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean)
    if (!from || parts.length !== 1) return { reason: "the fix is not a copy of one component" }
    const abs = path.join(repoDir, from)
    if (!fs.existsSync(abs)) return { reason: `${from} is no longer in the repo` }
    const source = fs.readFileSync(abs, "utf8")
    const own = topLevel(source, from).decls.find((d) => d.names.includes(parts[0]))
    if (!own) return { reason: `${parts[0]} is no longer in ${from}` }
    // what a fresh copy of the component would be now: the draft may differ from it only inside declarations
    const fresh = topLevel(draftFromSource({ ...p, abs: repoDir }, `${from}:${source.slice(0, own.start).split("\n").length}`, parts[0]), "draft.tsx")
    const mine = topLevel(draft, "draft.tsx")
    const set = (xs: string[]) => [...new Set(xs)].sort().join("\n")
    if (set(fresh.imports) !== set(mine.imports)) return { reason: "the fix adds or changes imports" }
    const key = (d: Decl) => d.names.join(",")
    const real = (d: Decl) => key(d) !== "parts"
    if (set(fresh.decls.filter(real).map(key)) !== set(mine.decls.filter(real).map(key))) return { reason: "the fix adds or removes a helper next to the component" }
    const before = new Map(fresh.decls.map((d) => [key(d), d.code]))
    const edits = mine.decls.filter((d) => real(d) && before.get(key(d)) !== d.code).map((d) => ({ name: d.names[0], code: d.code }))
    if (!edits.length) return { reason: "the fix is the same as the code the repo has" }
    return { file: from, names: edits.map((e) => e.name), edits }
  } catch (e) {
    return { reason: String((e as Error).message ?? e).split("\n")[0] }
  }
}

/** Carry out a direct plan in a checkout: each changed declaration replaces the one of the same name, keeping its export keywords. */
export function applyDirect(plan: Extract<DirectPlan, { edits: unknown }>, repoDir: string) {
  const abs = path.join(repoDir, plan.file)
  let text = fs.readFileSync(abs, "utf8")
  const decls = topLevel(text, plan.file).decls
  const todo = plan.edits.map((e) => ({ e, d: decls.find((d) => d.names[0] === e.name) }))
  const lost = todo.find((x) => !x.d)
  if (lost) throw new Error(`${lost.e.name} is no longer in ${plan.file}.`)
  // from the end of the file back, so earlier offsets stay true
  for (const { e, d } of todo.sort((a, b) => b.d!.start - a.d!.start)) {
    const old = text.slice(d!.start, d!.end)
    const exported = /^export\s+(?:default\s+)?/.exec(old)?.[0] ?? ""
    text = text.slice(0, d!.start) + exported + e.code + text.slice(d!.end)
  }
  fs.writeFileSync(abs, text)
}
