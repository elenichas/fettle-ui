/**
 * Every component in the repo is on the canvas. The library pages, the screens and the parts found on flow screens
 * cover most of them; this adds the rest:
 * - unused: nothing in the app renders it. Shown alone, with sample data, tagged Unused (so is a component kit no file
 *   imports, as one card);
 * - used, but with no card yet (a shared part onboarding left out of the library): shown alone, with sample data;
 * - what draws nothing the canvas can show by itself, each said why on a card of its own: a provider (state, no UI), the
 *   parts of a 3D scene (the canvas draws a stand-in for the scene; one card per file), and the app's shell (it holds
 *   whole screens, which the Screens page and the User flows show).
 *
 * Shown alone means with sample data: in the app it shows real data, and may look a bit different. The canvas says so
 * (sampleData below), on the card, or once for the canvas when most cards are like that.
 */
import type { Project } from "@/projects"
import type { Entry, Page } from "../../model/types"
import { builtFrom } from "../flows/flows"

const UNUSED = "Unused in the app"
const ALONE = "Shown alone"
const NOT_DRAWN = "Not drawn on the canvas"

/** The component an entry shows (its name), as the scan knows it. */
const nameOf = (e: Entry) => e.inPlace?.component ?? e.title.replace(/ · new$/, "").split(" ")[0]

export function withEverything(project: Project, pages: Page[]): Page[] {
  const entries = pages.flatMap((p) => p.sections.flatMap((s) => s.entries))
  const have = new Set(entries.map(nameOf))
  // a screen's own component is on the Screens page, and a flow screen's on User flows
  const screens = new Set([
    ...(project.setup?.screens ?? []).map((s) => s.component).filter((x): x is string => !!x),
    ...project.flows.flatMap((f) => f.screens.map((s) => s.component)).filter((x): x is string => !!x),
  ])
  // the app's own pages are on the Screens page; a flow screen's component gets a card that points to User flows
  for (const s of project.setup?.screens ?? []) if (s.component) have.add(s.component)
  const flowScreens: string[] = []
  const used = new Set(project.scan.usage.map((u) => u.name))
  const stubs = new Set(Object.keys((project.config as { stubs?: Record<string, string> }).stubs ?? {}))

  const unused: Entry[] = []
  const alone: Entry[] = []
  const notDrawn: Entry[] = []
  const scenes = new Map<string, string[]>()
  const shells: string[] = []
  const alone$ = (c: { name: string; file: string; line: number }, extra: Partial<Entry> = {}): Entry => ({
    id: `auto~${c.file}~${c.name}`,
    title: c.name,
    where: `${c.file}:${c.line}`,
    confidence: "assumed",
    w: 420,
    assumptions: ["Rendered alone with sample data: in the app it shows real data, and may look a bit different"],
    ...extra,
  })
  for (const c of project.scan.components) {
    if (have.has(c.name)) continue
    have.add(c.name)
    if (screens.has(c.name)) {
      flowScreens.push(c.name)
      continue
    }
    if (stubs.has(c.file)) {
      scenes.set(c.file, [...(scenes.get(c.file) ?? []), c.name])
      continue
    }
    if (/Provider$/.test(c.name)) {
      notDrawn.push({
        id: `code~${c.file}~${c.name}`,
        title: c.name,
        where: `${c.file}:${c.line}`,
        confidence: "not-rendered",
        unused: !used.has(c.name),
        findings: [{ level: "info", text: "A provider: it holds the app's state or settings and draws nothing of its own." }],
      })
      continue
    }
    if (!used.has(c.name)) {
      unused.push(alone$(c, { unused: true, findings: [{ level: "info", text: `Nothing in the app renders ${c.name}: it is in the code but unused.` }] }))
      continue
    }
    // what holds whole screens (the app's shell): the screens themselves are shown, on Screens and User flows
    const made = builtFrom(project, c.name)
    if ([...screens].some((s) => s !== c.name && made.has(s))) {
      shells.push(c.name)
      continue
    }
    alone.push(alone$(c))
  }
  for (const [file, names] of scenes)
    notDrawn.push({
      id: `code~${file}~scene`,
      title: `3D scene · ${file.split("/").pop()}`,
      where: file,
      confidence: "not-rendered",
      findings: [{ level: "info", text: `Parts of a 3D scene (${names.join(", ")}): the canvas draws a stand-in for the scene, so they cannot be shown or checked here.` }],
    })
  if (shells.length)
    notDrawn.push({
      id: "code~shell",
      title: `App shell · ${shells.length} part${shells.length === 1 ? "" : "s"}`,
      where: shells.join(", "),
      confidence: "not-rendered",
      findings: [{ level: "info", text: `${shells.join(", ")} hold${shells.length === 1 ? "s" : ""} whole screens: the screens are shown on the Screens page and on User flows.` }],
    })
  if (flowScreens.length)
    notDrawn.push({
      id: "code~flow-screens",
      title: `Flow screens · ${flowScreens.length}`,
      where: flowScreens.join(", "),
      confidence: "not-rendered",
      findings: [{ level: "info", text: `${flowScreens.join(", ")} ${flowScreens.length === 1 ? "is a screen" : "are screens"} of the user flows: each is shown as the app draws it, on User flows, reached by the flow's steps.` }],
    })
  const kit = (project.scan as { unusedKit?: { dir: string; files: number } }).unusedKit
  if (kit?.files)
    unused.push({
      id: `code~${kit.dir}~kit`,
      title: `Component kit · ${kit.dir}`,
      where: `${kit.dir}/ (${kit.files} files)`,
      confidence: "not-rendered",
      unused: true,
      findings: [{ level: "info", text: `${kit.files} component files that no file of the app imports. Their components are unused, so the canvas does not render them; they are listed so you know they are there.` }],
    })

  const added = [
    { title: ALONE, blurb: "Components the app uses that have no sample of their own yet: shown alone, with sample data.", entries: alone },
    { title: UNUSED, blurb: "In the code, but nothing in the app renders them. Shown alone, with sample data.", entries: unused },
    { title: NOT_DRAWN, blurb: "What has nothing the canvas can draw by itself, and why.", entries: notDrawn },
  ].filter((s) => s.entries.length)
  if (!added.length) return pages
  const target = pages.find((p) => p.id === "components") ?? [...pages].reverse().find((p) => p.kind !== "review") ?? pages[0]
  const ours = new Set([ALONE, UNUSED, NOT_DRAWN])
  return pages.map((p) => (p.id !== target.id ? p : { ...p, sections: [...p.sections.filter((s) => !ours.has(s.title)), ...added] }))
}

/**
 * Whether a frame shows sample data rather than the app's own: anything rendered alone (a library component's sample,
 * a component shown alone). Screens and parts shown inside the running app use the app's own data.
 */
export const sampleData = (e: Entry) => e.confidence !== "not-rendered" && !e.inApp && !e.inPlace && !/^screen-/.test(e.id) && e.id !== "themes" && !e.id.startsWith("variants~")

/** Above this share of cards on sample data, the canvas says it once instead of on every card. */
export const SAMPLE_DATA_ONCE = 0.5
