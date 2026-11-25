/**
 * A repo whose pages need a compiler the canvas does not have (Vue's single-file components): the repo's own Vite
 * plugin, from its own node_modules, applied to that repo's files only. The canvas does not depend on Vue; a Vue app
 * shown as a page project runs its own compiler, at the version it was written for.
 */
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import type { Plugin } from "vite"

type P = { id: string; abs: string; appDir?: string }

/** Framework plugins a repo brings (its package name → how to call it for that repo's files only). */
const KNOWN: Array<{ pkg: string; options: (dir: string) => Record<string, unknown> }> = [{ pkg: "@vitejs/plugin-vue", options: (dir) => ({ include: [new RegExp(`^${dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/.*\\.vue$`)] }) }]

export async function repoPlugins(projects: P[], log: (m: string) => void = () => {}): Promise<Plugin[]> {
  const out: Plugin[] = []
  for (const p of projects) {
    const dir = path.join(p.abs, p.appDir ?? "")
    for (const k of KNOWN) {
      const pkgDir = [dir, p.abs].map((d) => path.join(d, "node_modules", k.pkg)).find((d) => fs.existsSync(path.join(d, "package.json")))
      if (!pkgDir) continue
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"))
        const exp = pkg.exports?.["."]
        const entry = (typeof exp === "string" ? exp : (exp?.import?.default ?? exp?.import ?? exp?.default)) ?? pkg.module ?? pkg.main ?? "index.js"
        const mod = await import(pathToFileURL(path.join(pkgDir, entry)).href)
        const make = (mod.default ?? mod) as (o: Record<string, unknown>) => Plugin | Plugin[]
        const made = make(k.options(dir))
        out.push(...(Array.isArray(made) ? made : [made]))
      } catch (e) {
        log(`[canvas] ${p.id}: its ${k.pkg} could not be loaded (${(e as Error).message}): its ${k.pkg.includes("vue") ? ".vue" : ""} files will not compile`)
      }
    }
  }
  return out
}
