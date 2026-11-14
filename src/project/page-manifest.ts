/**
 * The canvas for a page project (an app written as plain HTML, CSS and scripts), built from its config and scan
 * instead of written by hand: every component in config.components becomes an entry shown in place on the running
 * page (driven to where it is visible), every view becomes a screen, and every theme appearance becomes a theme the
 * canvas can switch to. A project's manifest.ts only adds what a scan cannot know (its summary, a review note).
 */
import type { Entry, Manifest, Note, Page, ProjectTheme } from "./types"

type Appearance = { id: string; name: string; selector: string; attrs?: Record<string, string>; tokens: Array<{ name: string; value: string }> }
export type ScanTheme = { id: string; name: string; scope: string; appearances: Appearance[] }
type ScanComponent = { name: string; selector: string; theme?: string; file: string; line: number; findings: Note[] }
type Config = {
  id: string
  name: string
  themes?: Array<{ id: string; name: string; appearances?: Array<{ id: string; name: string; attrs?: Record<string, string> }> }>
  components?: Array<{ name: string; show?: string[]; section?: string; note?: string }>
  views?: Array<{ id: string; title: string; drive: string[] }>
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

/** The appearances of the app's main theme (light, dark), as themes the canvas switches between. */
export function appearanceThemes(config: Config): ProjectTheme[] {
  const main = config.themes?.[0]
  const all = main?.appearances ?? []
  if (!all.length) return [{ id: "default", name: config.name, note: "The repo's own styles", vars: {} }]
  return all.map((a) => ({ id: a.id, name: `${main!.name} · ${a.name}`, note: `The app's ${a.name.toLowerCase()} appearance`, vars: {}, attrs: a.attrs ?? {} }))
}

export function pageManifest(config: Config, scan: { components: ScanComponent[]; themes?: ScanTheme[] }, o: { summary: string; review?: Page["sections"] }): Manifest {
  const themes = scan.themes ?? []
  const views = config.views ?? [{ id: "page", title: "First screen", drive: [] }]
  const sections = new Map<string, Entry[]>()
  for (const c of scan.components) {
    const cfg = config.components?.find((x) => x.name === c.name)
    const theme = themes.find((t) => t.id === c.theme)
    const steps = cfg?.show ?? []
    const at = views.find((v) => v.drive.join("|") === steps.join("|"))?.title ?? (steps.length ? `after “${steps.join("” › “")}”` : views[0].title)
    const section = cfg?.section ?? (themes.length > 1 && theme ? `${theme.name} theme` : "Components")
    const entry: Entry = {
      id: slug(c.name),
      title: c.name,
      where: `${c.file}:${c.line}`,
      confidence: "rendered",
      responsive: true,
      inApp: true,
      inPlace: { component: c.name, screens: [{ title: at, base: "page", drive: steps }] },
      assumptions: [
        "Shown in place on the running app, outlined; the checks cover this component only",
        ...(theme && theme.appearances.length > 1 ? [`Checked in every appearance of the ${theme.name} theme (${theme.appearances.map((a) => a.name).join(", ")})`] : []),
      ],
      findings: [
        ...(theme ? [{ level: "info" as const, text: `${theme.name} theme: its colours come from the variables on ${theme.scope}${cfg?.note ? `. ${cfg.note}` : "."}` }] : []),
        ...c.findings,
      ],
    }
    sections.set(section, [...(sections.get(section) ?? []), entry])
  }
  const pages: Page[] = [
    {
      id: "foundations",
      title: "Foundations",
      kind: "library",
      blurb: themes.length > 1 ? `The app's ${themes.length} themes: each is a set of CSS variables on its own scope, used by its own components.` : "The app's CSS variables.",
      sections: [{ title: "Themes", entries: [{ id: "themes", title: themes.length > 1 ? "Themes" : "Theme", where: undefined, confidence: "rendered", w: 980 }] }],
    },
    {
      id: "components",
      title: "Components",
      kind: "library",
      blurb: "Parts of the page, each shown where it lives in the running app. A fix is an edit of the app's own files.",
      sections: [...sections].map(([title, entries]) => ({ title, entries })),
    },
    {
      id: "screens",
      title: "Screens",
      kind: "library",
      blurb: "The app's views, reached the way a user does.",
      sections: [{ title: "Views", entries: views.map((v) => ({ id: `screen-${v.id}`, title: v.title, confidence: "rendered" as const, responsive: true, inApp: true })) }],
    },
  ]
  if (o.review?.length) pages.push({ id: "review", title: "Review", kind: "review", blurb: "Decisions that need a person.", sections: o.review })
  return { id: config.id, name: config.name, summary: o.summary, themes: appearanceThemes(config), pages }
}
