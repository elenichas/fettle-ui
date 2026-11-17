/**
 * How far a fix reaches: a screen's own file (that screen alone), or a component (every screen that shows it).
 * Said the same way wherever a fix is found, made or sent: the theme's "Used in", the panel's header, Send to repo.
 */
import type { Project } from "@/projects"
import type { Entry } from "../model/types"
import { builtFrom, componentOf } from "../canvases/flows/flows"

/** The app's own screens (setup.json) that show a component: their page is built from it, directly or through others. */
function screensShowing(project: Project, name: string): string[] {
  const out: string[] = []
  for (const s of project.setup?.screens ?? []) {
    // a routed page names its component; any other page is what its files render
    const roots = s.component ? [s.component] : project.scan.usage.filter((u) => s.files?.includes(u.file)).map((u) => u.name)
    if (roots.some((r) => builtFrom(project, r).has(name))) out.push(s.title ?? s.route ?? s.id)
  }
  return out
}

export type Scope = {
  kind: "screen" | "component"
  /** a few words, for a chip or a row: "This screen only", "Component · 3 screens" */
  short: string
  /** one sentence: what a fix here changes */
  text: string
  /** the screens a fix reaches, by title */
  screens: string[]
}

const list = (names: string[]) => (names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", "))

/** What a fix to an entry changes, or null when the question does not apply (the theme, a button group, a proposal). */
export function scopeOf(project: Project, entry: Entry): Scope | null {
  if (entry.id === "themes" || entry.id.startsWith("buttons~") || entry.proposal) return null
  if (entry.pageFile)
    return { kind: "screen", short: "This screen only", text: `Written in this screen's own file (${entry.pageFile}), not in a component. A fix here changes this screen and nothing else.`, screens: [entry.title] }
  const name = entry.inPlace?.component ?? componentOf(project, entry)
  if (!name) return null
  const screens = screensShowing(project, name)
  const n = screens.length
  if (entry.inPlace) {
    const file = entry.where?.replace(/:\d+$/, "") ?? "a screen file"
    return { kind: "component", short: n ? `Local component · ${n} screen${n === 1 ? "" : "s"}` : "Local component", text: `A component written inside ${file}. A fix here changes it wherever that file draws it${n ? `: ${list(screens)}` : ""}.`, screens }
  }
  return {
    kind: "component",
    short: n ? `Component · ${n} screen${n === 1 ? "" : "s"}` : "Component",
    text: n ? `A shared component. A fix here changes it everywhere it is used: ${n} screen${n === 1 ? "" : "s"} (${list(screens)}).` : "A shared component. A fix here changes it everywhere it is used.",
    screens,
  }
}
