/** Scenario files: src/projects/<id>/studies/<slug>.md, kept in git with the project (the canvas and you both edit them). */
import fs from "node:fs"
import path from "node:path"
import { isSlug, parseScenario, serializeScenario, type Parsed, type Scenario } from "../../src/project/canvases/studies/scenario.ts"
import { root } from "../paths.ts"

export const scenariosDir = (project: string) => path.join(root, "src/projects", project, "studies")
const fileOf = (project: string, slug: string) => path.join(scenariosDir(project), `${slug}.md`)

export type ScenarioFile = Parsed & { file: string }

export function listScenarios(project: string): ScenarioFile[] {
  const dir = scenariosDir(project)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md") && isSlug(f.slice(0, -3)))
    .sort()
    .map((f) => ({ ...parseScenario(f.slice(0, -3), fs.readFileSync(path.join(dir, f), "utf8")), file: path.relative(root, path.join(dir, f)) }))
}

export function readScenario(project: string, slug: string): ScenarioFile | null {
  if (!isSlug(slug) || !fs.existsSync(fileOf(project, slug))) return null
  return { ...parseScenario(slug, fs.readFileSync(fileOf(project, slug), "utf8")), file: path.relative(root, fileOf(project, slug)) }
}

/** Written whole to a temporary file first. `create` refuses to replace a file that is there already. */
export function writeScenario(project: string, s: Scenario, { create = false } = {}): ScenarioFile {
  if (!isSlug(s.slug)) throw new Error(`Not a usable file name: ${s.slug}`)
  const file = fileOf(project, s.slug)
  if (create && fs.existsSync(file)) throw new Error(`${s.slug}.md exists already.`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, serializeScenario(s))
  fs.renameSync(tmp, file)
  return readScenario(project, s.slug)!
}

export function deleteScenario(project: string, slug: string) {
  if (isSlug(slug)) fs.rmSync(fileOf(project, slug), { force: true })
}
