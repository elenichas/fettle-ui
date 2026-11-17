import type { ComponentType, ReactNode, Context } from "react"
import type { Manifest, Note } from "@/project/model/types"
import type { Flow } from "@/project/canvases/flows/flows"
import type schemaScan from "@/project/model/schema/scan.json"
import type schemaConfig from "@/project/model/schema/config.json"

/** The shape of a scan (scripts/scan-project.mjs writes the same shape for every project); src/project/model/schema has it, no data. */
export type Scan = typeof schemaScan
/** A project's config.json, with every field (src/project/model/schema/config.json); a project may leave optional ones out. */
export type ProjectConfig = Partial<typeof schemaConfig> & { id: string; name: string; repo: string; library: string[]; aliasRoot?: string; jsxImportSource?: string; tokensFrom?: string; /** "page": plain HTML, CSS and scripts (see server/page-draft.ts) */ kind?: "page"; /** "next" for a Next.js app (its next/* modules get preview stand-ins) */ framework?: string }
type AddedComponent = { name: string; file: string; line: number; props: string; findings: Note[] }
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
type SetupReview = { reviewed?: boolean; hidden?: string[]; labels?: Record<string, string>; hiddenFlows?: string[]; flowTitles?: Record<string, string> }
/** setup.json, written by onboarding (scripts/onboard): what it set up, what it noted, and the person's review. */
export type ProjectSetup = {
  entries?: Array<{ id: string; title: string }>
  notes?: string[]
  failed?: Record<string, string>
  /** The app's own pages, each shown as a screen: its page file first, then the layouts around it. */
  screens?: Array<{ id: string; title?: string; route?: string; files?: string[]; component?: string }>
  review?: SetupReview
  /** Who wrote the flows: read from the links in the code, or traced by the AI step */
  flowsBy?: "code" | "ai"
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


/**
 * The app's screens that no traced flow reaches: a route main gained since the flows were traced, or one the flows
 * could not get to. Each is a screen of the app all the same, so it is on User flows and the Map, in a flow of its
 * own that says so, shown directly (not reached by pressing through the others) until the flows are traced again.
 */
function withUnreached(flows: Flow[], setup?: ProjectSetup): Flow[] {
  if (!flows.length) return flows
  const reached = new Set(flows.flatMap((fl) => fl.screens).flatMap((s) => [s.component, s.drive.length ? undefined : s.base, `screen-${s.id}`, s.id === "home" ? "screen-app" : undefined]))
  const missing = (setup?.screens ?? []).filter((s) => s.route && !reached.has(s.component) && !reached.has(s.id))
  if (!missing.length) return flows
  return [
    ...flows,
    {
      id: "not-in-a-flow",
      title: "Not in a flow yet",
      goal: "Screens no traced flow reaches: new from main, or that the flows could not get to. Each is shown on its own. Trace the flows again to connect them.",
      screens: missing.map((s) => ({ id: s.id.replace(/^screen-/, ""), title: s.title && s.title !== s.route ? s.title : (s.component ?? s.route!), base: s.id, drive: [], ...(s.component ? { component: s.component } : {}) })),
    },
  ]
}

type Files = { config: ProjectConfig; scan: Scan; changes?: Changes; manifest: Manifest; flows?: Flow[]; setup?: ProjectSetup; previews: () => Promise<PreviewModule> }
/** One project from its files: the manifest kept current with the scan, and the person's setup review applied. */
export function buildProject(f: Files): Project {
  const scan = f.scan
  const raw = current(f.manifest, scan as { moved?: Record<string, number> })
  const rawFlows = withUnreached(f.flows ?? [], f.setup)
  const setup: ProjectSetup | undefined = f.setup && {
    ...f.setup,
    all: {
      sections: raw.pages.filter((p) => p.id !== "foundations").flatMap((p) => p.sections.map((s) => ({ page: p.title, title: s.title, entries: s.entries.map((e) => ({ id: e.id, title: e.title, where: e.where })) }))),
      flows: rawFlows.map((fl) => ({ id: fl.id, title: fl.title, screens: fl.screens.length })),
    },
  }
  const view = reviewed(raw, rawFlows, setup?.review)
  return {
    setup,
    manifest: view.manifest,
    scan,
    changes: f.changes ?? { from: null, to: scan.commit, at: scan.scannedAt, commits: [], changedFiles: [], added: [], removed: [] },
    config: f.config,
    flows: view.flows,
    previews: f.previews,
  }
}

/**
 * One project, loading only its own files: what a preview frame needs. (The canvas lists every project; a frame
 * showing one component of one project has no use for the other projects' scans, which are megabytes.)
 */
const lazy = {
  configs: import.meta.glob<ProjectConfig>("./*/config.json", { import: "default" }),
  scans: import.meta.glob<Scan>("./*/scan.json", { import: "default" }),
  changes: import.meta.glob<Changes>("./*/changes.json", { import: "default" }),
  manifests: import.meta.glob<Manifest>("./*/manifest.ts", { import: "manifest" }),
  flows: import.meta.glob<Flow[]>("./*/flows.ts", { import: "flows" }),
  setups: import.meta.glob<ProjectSetup>("./*/setup.json", { import: "default" }),
  previews: import.meta.glob<PreviewModule>("./*/previews.tsx"),
}
export async function loadProject(id: string): Promise<Project | undefined> {
  // a project's folder is usually its id; the config says for sure
  const dirs = Object.keys(lazy.configs).map((f) => f.split("/")[1])
  const ordered = [...dirs.filter((d) => d === id), ...dirs.filter((d) => d !== id)]
  for (const dir of ordered) {
    const at = (kind: keyof typeof lazy, file: string) => lazy[kind][`./${dir}/${file}`] as (() => Promise<never>) | undefined
    const config = (await at("configs", "config.json")!()) as ProjectConfig
    if (config.id !== id) continue
    const [scanL, manifestL, previews] = [at("scans", "scan.json"), at("manifests", "manifest.ts"), lazy.previews[`./${dir}/previews.tsx`]]
    if (!scanL || !manifestL || !previews) return undefined
    const [scan, manifest, changes, flows, setup] = await Promise.all([scanL(), manifestL(), at("changes", "changes.json")?.(), at("flows", "flows.ts")?.(), at("setups", "setup.json")?.()])
    return buildProject({ config, scan, manifest, changes, flows, setup, previews })
  }
  return undefined
}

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
