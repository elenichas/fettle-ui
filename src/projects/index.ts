import type { ComponentType, ReactNode, Context } from "react"
import type { Manifest, Note } from "@/project/types"
import type { Flow } from "@/project/flows"
import type aspraScan from "./aspra/scan.json"
import type aspraConfig from "./aspra/config.json"

/** The shape of a scan (scripts/scan-project.mjs writes the same shape for every project). */
export type Scan = typeof aspraScan
/** A project's config.json. Aspra's has every field; other projects may leave optional ones out. */
export type ProjectConfig = Partial<typeof aspraConfig> & { id: string; name: string; repo: string; library: string[]; aliasRoot?: string; jsxImportSource?: string; tokensFrom?: string; /** "page": plain HTML, CSS and scripts (see vite.pagedraft.ts) */ kind?: "page" }
export type AddedComponent = { name: string; file: string; line: number; props: string; findings: Note[] }
/** What the last rescan found new since the scan before it (written by scripts/scan-project.mjs). */
export type Changes = {
  from: string | null
  to: string
  at: string
  commits: Array<{ sha: string; author: string; date: string; subject: string }>
  changedFiles: string[]
  added: AddedComponent[]
  removed: Array<{ name: string; file: string }>
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = ComponentType<any>

/** What a project's previews module exports (loaded only inside preview frames). */
export type PreviewModule = {
  previews: Record<string, () => ReactNode>
  /** The library components specimens use, so a draft can swap one for its fixed version. */
  parts: Record<string, AnyComponent>
  Parts: Context<Record<string, AnyComponent>>
  /** Lazy loaders for every component file in the repo, for previews of code the manifest does not know yet. */
  modules: Record<string, () => Promise<Record<string, unknown>>>
  AutoFrame: ComponentType<{ children: ReactNode }>
}
/** What a draft fix exports: replacements for library parts, or a whole preview of its own. */
export type DraftModule = { parts?: Record<string, AnyComponent>; default?: ComponentType }

/** What a person decided when reviewing an onboarded project's setup (saved in its setup.json). */
export type SetupReview = { reviewed?: boolean; hidden?: string[]; labels?: Record<string, string>; hiddenFlows?: string[]; flowTitles?: Record<string, string> }
/** setup.json, written by onboarding (scripts/onboard): what it set up, what it noted, and the person's review. */
export type ProjectSetup = {
  entries?: Array<{ id: string; title: string }>
  notes?: string[]
  failed?: Record<string, string>
  review?: SetupReview
  /** Everything onboarding set up, before the review: for the review screen (added by the registry). */
  all?: { sections: Array<{ page: string; title: string; entries: Array<{ id: string; title: string; where?: string }> }>; flows: Array<{ id: string; title: string; screens: number }> }
}

export type Project = {
  /** Present for projects set up by onboarding. */
  setup?: ProjectSetup
  manifest: Manifest
  scan: Scan
  changes: Changes
  config: ProjectConfig
  /** User flows, traced from the app's navigation (the second canvas). */
  flows: Flow[]
  previews: () => Promise<PreviewModule>
}

/**
 * A manifest cites components as "file:line". After a merge shifts a file, the scan's `moved` map says where each
 * component is now, so every entry keeps pointing at the same component (and its fixes go to the right place).
 */
function current(manifest: Manifest, scan: { moved?: Record<string, number> }): Manifest {
  const moved = scan.moved ?? {}
  const at = (where?: string) => (where && moved[where] !== undefined ? `${where.split(":")[0]}:${moved[where]}` : where)
  return { ...manifest, pages: manifest.pages.map((p) => ({ ...p, sections: p.sections.map((s) => ({ ...s, entries: s.entries.map((e) => ({ ...e, where: at(e.where) })) })) })) }
}

/**
 * Every project in src/projects/<id>/ that has been scanned: a folder is a project. Adding one needs its config.json,
 * manifest.ts, flows.ts and previews.tsx there, and a scan (npm run scan <id>); nothing here changes.
 */
const configs = import.meta.glob<ProjectConfig>("./*/config.json", { eager: true, import: "default" })
const scans = import.meta.glob<Scan>("./*/scan.json", { eager: true, import: "default" })
const changeSets = import.meta.glob<Changes>("./*/changes.json", { eager: true, import: "default" })
const manifests = import.meta.glob<Manifest>("./*/manifest.ts", { eager: true, import: "manifest" })
const flowSets = import.meta.glob<Flow[]>("./*/flows.ts", { eager: true, import: "flows" })
const previewModules = import.meta.glob<PreviewModule>("./*/previews.tsx")
const setups = import.meta.glob<ProjectSetup>("./*/setup.json", { eager: true, import: "default" })

/** The person's review of an onboarded setup: components and flows left out, and names changed. */
function reviewed(manifest: Manifest, flows: Flow[], r?: SetupReview): { manifest: Manifest; flows: Flow[] } {
  if (!r) return { manifest, flows }
  const hidden = new Set(r.hidden ?? [])
  const hiddenFlows = new Set(r.hiddenFlows ?? [])
  return {
    manifest: {
      ...manifest,
      pages: manifest.pages.map((p) => ({ ...p, sections: p.sections.map((s) => ({ ...s, entries: s.entries.filter((e) => !hidden.has(e.id)).map((e) => (r.labels?.[e.id] ? { ...e, title: r.labels[e.id] } : e)) })).filter((s) => s.entries.length) })),
    },
    flows: flows.filter((f) => !hiddenFlows.has(f.id)).map((f) => (r.flowTitles?.[f.id] ? { ...f, title: r.flowTitles[f.id] } : f)),
  }
}

export const projects: Record<string, Project> = Object.fromEntries(
  Object.entries(configs)
    .map(([file, config]) => [file.split("/")[1], config] as const)
    .filter(([dir]) => scans[`./${dir}/scan.json`] && manifests[`./${dir}/manifest.ts`] && previewModules[`./${dir}/previews.tsx`])
    .map(([dir, config]) => {
      const scan = scans[`./${dir}/scan.json`]
      const raw = current(manifests[`./${dir}/manifest.ts`], scan as { moved?: Record<string, number> })
      const rawFlows = flowSets[`./${dir}/flows.ts`] ?? []
      const found = setups[`./${dir}/setup.json`]
      const setup: ProjectSetup | undefined = found && {
        ...found,
        all: {
          sections: raw.pages.filter((p) => p.id !== "foundations").flatMap((p) => p.sections.map((s) => ({ page: p.title, title: s.title, entries: s.entries.map((e) => ({ id: e.id, title: e.title, where: e.where })) }))),
          flows: rawFlows.map((f) => ({ id: f.id, title: f.title, screens: f.screens.length })),
        },
      }
      const view = reviewed(raw, rawFlows, setup?.review)
      return [
        config.id,
        {
          setup,
          manifest: view.manifest,
          scan,
          changes: changeSets[`./${dir}/changes.json`] ?? { from: null, to: scan.commit, at: scan.scannedAt, commits: [], changedFiles: [], added: [], removed: [] },
          config,
          flows: view.flows,
          previews: previewModules[`./${dir}/previews.tsx`],
        } satisfies Project,
      ]
    }),
)

/** Entry ids for components that only the scanner knows about: "auto~<file>~<export>". */
export const autoId = (file: string, name: string) => `auto~${file}~${name}`

/** Draft file name for an entry: its id, or "new-<kebab name>" for components that arrived from main. */
export const draftKey = (id: string) =>
  id.startsWith("buttons~")
    ? `buttons-${id.slice("buttons~".length)}`
    : /^(auto|place)~/.test(id)
    ? (id.startsWith("auto~") ? "new-" : "in-") + id.split("~")[2].replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()
    : id

/** Entry ids for components shown in place on a flow screen: "place~<file>~<name>". */
export const placeId = (file: string, name: string) => `place~${file}~${name}`
