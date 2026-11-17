/** What the server reads from a project's folder (src/projects/<id>) and the canvas state: its scan, policies and checks. */
import fs from "node:fs"
import path from "node:path"
import { toAlign, type FamilyChoices } from "../src/project/canvases/audit/families.ts"
import { chosen, forTheme, type PolicyChoices } from "../src/project/fixes/policies.ts"
import type { FamilyDeviation, LintFinding } from "./autofix/index.ts"
import { root, stateDir } from "./paths.ts"

/** The consistency check's differences for a project (scan.json), for Autofix's consistency policy. */
function familyDeviations(project: string): FamilyDeviation[] {
  const file = path.join(root, "src/projects", project, "scan.json")
  return fs.existsSync(file) ? ((JSON.parse(fs.readFileSync(file, "utf8")) as { consistency?: { deviations: FamilyDeviation[] } }).consistency?.deviations ?? []) : []
}
/** The differences Autofix aligns: each family's decision (review/families.json) first, the consistency policy for the rest. */
export function deviationsToAlign(project: string, policies: PolicyChoices): FamilyDeviation[] {
  let choices: FamilyChoices = {}
  try {
    choices = (JSON.parse(fs.readFileSync(path.join(root, "src/projects", project, "review", "families.json"), "utf8")) ?? {}) as FamilyChoices
  } catch {
    // no decisions yet
  }
  return toAlign(familyDeviations(project), choices, chosen(policies, "consistency"))
}

/**
 * The controls the last live check of an entry measured as too small to tap, by the name it read for each: what the
 * touch-target rule may change (server/autofix/touch-targets.ts). Read from the saved measurements, so the rule acts on
 * evidence and not on a guess from class names.
 */
export function smallTargets(project: string, entries: Array<string | undefined>, code: string): string[] {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(stateDir, "results", `${project}.json`), "utf8")) as { results?: Record<string, { findings?: Array<{ check: string; what: string; level: string; owner?: { name?: string } }> }> }
    // only what this code draws: a control another component drew (the sample content's own trigger, a part imported
    // from elsewhere) may carry the same words, and is not this fix's to change
    const declares = (name?: string) => !name || new RegExp(`(?:function|const)\\s+${name}\\b`).test(code)
    return entries
      .filter((e): e is string => !!e)
      .flatMap((e) => saved.results?.[e]?.findings ?? [])
      .filter((f) => f.check === "Target size" && f.level === "fail" && declares(f.owner?.name))
      .map((f) => /“([^”]+)”/.exec(f.what)?.[1] ?? "")
      .filter(Boolean)
  } catch {
    return []
  }
}

/**
 * The hand-written buttons the Theme counts as off its button shape (scan.json › themeDrift), inside one component:
 * from its line to the next component's in the file.
 */
export function buttonCornersFor(project: string, where: string | undefined): Array<{ value: string; to?: string; how?: string; add?: boolean; label?: string }> {
  const m = /^(.*):(\d+)$/.exec(where ?? "")
  if (!m) return []
  try {
    const scan = JSON.parse(fs.readFileSync(path.join(root, "src/projects", project, "scan.json"), "utf8")) as {
      components?: Array<{ file: string; line: number }>
      themeDrift?: Array<{ check?: string; items?: Array<{ value: string; to?: string; how?: string; add?: boolean; label?: string; at?: string[] }> }>
    }
    const from = Number(m[2])
    const next = (scan.components ?? []).filter((c) => c.file === m[1] && c.line > from).map((c) => c.line).sort((a, b) => a - b)[0] ?? Infinity
    const inside = (p: string) => p.startsWith(`${m[1]}:`) && Number(p.slice(m[1].length + 1)) >= from && Number(p.slice(m[1].length + 1)) < next
    return (scan.themeDrift ?? []).filter((n) => n.check === "theme-button-corners").flatMap((n) => n.items ?? []).filter((it) => (it.at ?? []).some(inside))
  } catch {
    return []
  }
}

/** The design-system linter's findings in a component's source file (scan.json › lint), for Autofix's lint rule. */
export function lintFor(project: string, where: string | undefined): LintFinding[] {
  const file = where?.replace(/:\d+$/, "")
  if (!file) return []
  try {
    const scan = JSON.parse(fs.readFileSync(path.join(root, "src/projects", project, "scan.json"), "utf8")) as { lint?: { findings?: LintFinding[] } }
    return (scan.lint?.findings ?? []).filter((f) => f.file === file)
  } catch {
    return []
  }
}

type ScanTheme = { id: string; name: string; scope: string; appearances: Array<{ id: string; name: string; selector: string; tokens: Array<{ name: string; value: string }> }> }
type PageComponent = { name: string; selector: string; theme?: string; file: string; line: number; rules?: Array<{ file: string; line: number; selector: string }> }
export const readScan = (id: string) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "scan.json"), "utf8")) as { themes?: ScanTheme[]; components: PageComponent[] }
  } catch {
    return { themes: [], components: [] }
  }
}
/** The component a page project's entry is about: by its source location, else by its name. */
export const pageComponent = (id: string, where?: string, title?: string) => {
  const cs = readScan(id).components
  // by name first: two components can share their first rule (".segmented, .chat-view-switch")
  return cs.find((c) => c.name === title) ?? cs.find((c) => where && `${c.file}:${c.line}` === where)
}

/** The project's fix policy choices (src/projects/<id>/review/policies.json); defaults where none was chosen. */
export function readPolicies(id: string, theme?: string): PolicyChoices {
  try {
    const all = (JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "review", "policies.json"), "utf8")) ?? {}) as PolicyChoices
    return forTheme(all, theme)
  } catch {
    return {}
  }
}
