/** Draft fixes on disk (src/projects/<id>/drafts): reading, writing, starting one from the source, and checking it parses. */
import fs from "node:fs"
import path from "node:path"
import { parseAst, transformWithOxc } from "vite"
import { pageDraftChanges, readPageDraft, writePageDraft } from "./page-draft.ts"
import { root, run } from "./paths.ts"
import { type LoadedProject, pageProjects } from "./projects.ts"

/** A draft fix: drafts/<entry>.tsx (a component copy), or for a page project drafts/<entry>/ (copies of its files). */
export const draftPath = (id: string, entry: string) => path.join(root, "src/projects", id, "drafts", pageProjects.has(id) ? entry : `${entry}.tsx`)
/** A draft as text (the code, or a page draft's files in one JSON), and writing one back (null deletes it). */
export const readDraft = (id: string, entry: string) => {
  const f = draftPath(id, entry)
  if (!fs.existsSync(f)) return null
  return pageProjects.has(id) ? readPageDraft(f) : fs.readFileSync(f, "utf8")
}
export const writeDraft = (id: string, entry: string, code: string | null) => {
  const f = draftPath(id, entry)
  if (pageProjects.has(id)) return writePageDraft(f, code)
  if (code === null) return fs.rmSync(f, { force: true })
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, code)
}

/**
 * A draft starts as a copy of the component's source: its function, the file's imports
 * (rewritten to "@repo/<id>/..."), and imports for anything else the function uses from the same file.
 */
export function draftFromSource(p: LoadedProject, where: string, title: string): string {
  const [file, lineStr] = where.split(":")
  const abs = path.join(p.abs, file)
  if (!/\.(tsx|jsx)$/.test(file) || !fs.existsSync(abs)) throw new Error(`Cannot fix this automatically: "${where}" is not a single component file in ${p.repo}.`)
  const text = fs.readFileSync(abs, "utf8")
  // A real parse: statements are found by the parser, not by how the code happens to be formatted.
  type Node = { type: string; start: number; end: number; declaration?: Node | null; id?: { name?: string } | null; declarations?: Array<{ id?: { name?: string } }>; source?: { value: string; start: number; end: number } }
  const body0 = (parseAst(text, { lang: file.endsWith("x") ? "tsx" : "ts" } as never) as unknown as { body: Node[] }).body
  const offset = text.split("\n").slice(0, Math.max(0, Number(lineStr) - 1)).join("\n").length + (Number(lineStr) > 1 ? 1 : 0)
  const own = body0.find((n) => n.start <= offset + 2 && offset < n.end) ?? body0.find((n) => n.start >= offset)
  if (!own) throw new Error(`Cannot find a component at ${where}.`)
  const namesOf = (n: Node): string[] => {
    const d = n.type === "ExportNamedDeclaration" || n.type === "ExportDefaultDeclaration" ? n.declaration : n
    if (!d) return []
    if (d.declarations) return d.declarations.map((x) => x.id?.name).filter((x): x is string => !!x)
    return d.id?.name ? [d.id.name] : []
  }
  let body = text.slice(own.start, own.end)
  if (!body.startsWith("export ")) body = "export " + body
  // a page's component (export default function HomePage): copied as a named export, since a draft's default export
  // means "a whole preview of its own". It still replaces the page by its name; Apply puts "default" back.
  body = body.replace(/^export default (?=(?:async )?function [A-Z])/, "export ")
  const name = namesOf(own)[0] ?? "Component"

  const toRepo = (spec: string) => {
    if (spec.startsWith("@/")) return `@repo/${p.id}/${path.posix.join(p.aliasRoot ?? "", spec.slice(2))}`
    for (const [prefix, dir] of Object.entries(p.aliases ?? {})) if (spec.startsWith(prefix)) return `@repo/${p.id}/${path.posix.join(dir, spec.slice(prefix.length))}`
    if (spec.startsWith(".")) return `@repo/${p.id}/${path.posix.join(path.posix.dirname(file), spec)}`
    return spec
  }
  const imports = body0
    .filter((n) => n.type === "ImportDeclaration" && n.source)
    .map((n) => text.slice(n.start, n.source!.start) + JSON.stringify(toRepo(n.source!.value)) + text.slice(n.source!.end, n.end))
  const exported = body0.filter((n) => n !== own && n.type === "ExportNamedDeclaration").flatMap(namesOf)
  const modulePath = `@repo/${p.id}/${file.replace(/\.tsx?$/, "")}`
  // Non-exported declarations the component needs, and the ones those need in turn (mq uses breakpoints),
  // in the order the file declares them. Exported ones are imported from the module instead.
  const decls = body0
    .filter((n) => n !== own && /^(VariableDeclaration|FunctionDeclaration|ClassDeclaration|TSInterfaceDeclaration|TSTypeAliasDeclaration|TSEnumDeclaration)$/.test(n.type))
    .map((n) => ({ names: namesOf(n), code: text.slice(n.start, n.end) }))
  const uses = (scope: string, n: string) => new RegExp(`\\b${n}\\b`).test(scope)
  const needed = new Set<number>()
  let scope = body
  for (let grew = true; grew; ) {
    grew = false
    decls.forEach((d, i) => {
      if (!needed.has(i) && d.names.some((n) => uses(scope, n))) {
        needed.add(i)
        scope += "\n" + d.code
        grew = true
      }
    })
  }
  const sibling = exported.filter((n) => n !== name && uses(scope, n))
  const locals = decls.filter((_, i) => needed.has(i)).map((d) => d.code)
  return [
    `/**`,
    ` * Draft fix for ${title}.`,
    ` * Copied from ${where}. Edit it here: the canvas shows it next to the current version`,
    ` * and runs the same accessibility checks on both. Approve it to hand it to an agent.`,
    ` */`,
    ...imports,
    ...(sibling.length ? [`import { ${sibling.join(", ")} } from "${modulePath}"`] : []),
    "",
    ...locals.flatMap((l) => [l, ""]),
    body,
    "",
    `/** Components this draft replaces in the canvas preview. */`,
    `export const parts = { ${name} }`,
    "",
  ].join("\n")
}

/** Pages that show the design system itself: a theme gallery, a style guide, a kitchen sink. */
export const SHOWCASE = /(^|[\/_.-])(themes?|design-system|styleguide|style-guide|kitchen-sink|storybook|ds|tokens|swatches)([\/_.-]|$)/i

/** A screen built from one of the app's own pages: where its page component is ("file:line"), from setup.json. */
export function screenWhere(p: LoadedProject, entry: string): string | null {
  try {
    const setup = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "setup.json"), "utf8")) as { screens?: Array<{ id: string; files?: string[]; component?: string }> }
    const screen = setup.screens?.find((s) => s.id === entry)
    const file = screen?.files?.[0]
    if (!file) return null
    // A page that shows the design system itself (a theme gallery, a style guide) hard-codes values on purpose: its
    // swatches are the point. The rules would "fix" the specimens, so they do not run there.
    if (SHOWCASE.test((screen as { route?: string }).route ?? "") || SHOWCASE.test(file)) throw new Error("This page shows the design system itself (a theme or style-guide page), where values are hard-coded on purpose. The rules do not run on it: settle its findings, or change it by hand.")
    const text = fs.readFileSync(path.join(p.abs, file), "utf8")
    // a routed page (React Router) is the component its route names, wherever in the file it is declared
    if (screen.component) {
      const named = new RegExp(`^(?:export\\s+(?:default\\s+)?)?(?:function|const)\\s+${screen.component}\\b`, "m").exec(text)
      if (named) return `${file}:${text.slice(0, named.index).split("\n").length}`
    }
    // a server component (async) cannot be drawn or swapped on the canvas: no rule-based fix for it here
    const m = /^export default function ([A-Z]\w*)/m.exec(text)
    return m ? `${file}:${text.slice(0, m.index).split("\n").length}` : null
  } catch (e) {
    // (the one reason that is said rather than swallowed: the page is a showcase)
    if (/shows the design system itself/.test(String((e as Error).message))) throw e
    return null
  }
}

export function draftTemplate(title: string): string {
  return [
    `/**`,
    ` * Draft for ${title}. There is no single source component to copy, so this starts empty.`,
    ` * Export a default component to show it next to the current version on the canvas.`,
    ` */`,
    `export default function Draft() {`,
    `  return <div className="ambient min-h-full p-5 text-ink">Draft for ${title.replace(/[<>{}]/g, "")}</div>`,
    `}`,
    "",
  ].join("\n")
}

/** A manual edit made on the canvas: styles, words, and structure not in the code yet (see src/project/model/manual.ts). */
export type { ManualEdit } from "../src/project/model/manual.ts"
import type { ManualEdit } from "../src/project/model/manual.ts"

/** Why a draft's code cannot be used (it does not parse), or null. Every fix is checked before it is kept. */
export async function parseError(code: string, file: string): Promise<string | null> {
  try {
    await transformWithOxc(code, file, { lang: "tsx" })
    return null
  } catch (e) {
    return String((e as Error).message ?? e).split("\n").slice(0, 4).join("\n")
  }
}

/** A page draft's scripts must still run: `node --check` on each changed script (a CSS mistake only drops a rule). */
export async function pageParseError(p: LoadedProject, entry: string): Promise<string | null> {
  for (const c of await pageDraftChanges(p, entry)) {
    if (!/\.m?js$/.test(c.file)) continue
    const r = await run(process.execPath, ["--check", path.join(draftPath(p.id, entry), c.file)]).then(() => null, (e: { stderr?: string }) => String(e.stderr ?? "").trim().split("\n").slice(0, 6).join("\n"))
    if (r) return `${c.file}: ${r}`
  }
  return null
}

/* ───────────────────────── manual edits ───────────────────────── */

/** Manual edits: style overrides per element, drafts/<entry>.manual.json, applied live in the fix frames. */
export const manualPath = (id: string, entry: string) => path.join(root, "src/projects", id, "drafts", `${entry}.manual.json`)
export function readManual(id: string, entry: string): ManualEdit[] {
  try {
    return JSON.parse(fs.readFileSync(manualPath(id, entry), "utf8"))
  } catch {
    return []
  }
}
