/** The projects the canvas shows: src/projects/<id>/config.json, for each repo checked out here. */
import fs from "node:fs"
import path from "node:path"
import { isPage, type PageConfig } from "./page-draft.ts"
import { root } from "./paths.ts"

export type ProjectConfig = {
  id: string
  name?: string
  repo: string
  /** What "@/" means inside the repo, relative to its root ("src" for most Vite apps; "" when "@/" is the root). */
  aliasRoot?: string
  /** Other import aliases from its tsconfig: prefix → folder from the repo root ({ "~/": "apps/web/src" }). */
  aliases?: Record<string, string>
  /** JSX runtime the repo compiles with (e.g. "@emotion/react" for the css prop). */
  jsxImportSource?: string
  /** The app's global stylesheet, repo-relative: its theme. */
  css?: string
  publicDir?: string
  stubs?: Record<string, string>
  watch?: { branch?: string; intervalSec?: number }
  /**
   * "own" (the default for a React project with its own node_modules): its packages are pre-bundled from them
   * (server/repo-deps.ts), so its versions are the ones it renders with, in a few files. "shared": Fettle UI's packages.
   */
  deps?: "own" | "shared"
  /** In a monorepo: the app's folder in the repo (paths in the config are from the repo root). */
  appDir?: string
  /** "page": an app that is not built from React components (plain HTML, CSS and scripts); see server/page-draft.ts. */
  kind?: "page"
  page?: PageConfig
  /** "next" for a Next.js app: its next/* modules get stand-ins in previews (src/preview/next). */
  framework?: string
}
export type LoadedProject = ProjectConfig & { abs: string }

/** src/projects/<id>/config.json for every project whose repo is checked out. */
export function loadProjects(): LoadedProject[] {
  const dir = path.join(root, "src/projects")
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .map((d) => path.join(dir, d, "config.json"))
    .filter((f) => fs.existsSync(f))
    .map((f) => JSON.parse(fs.readFileSync(f, "utf8")) as ProjectConfig)
    // CANVAS_REPO_<ID>=/path points a project at another checkout, e.g. a sandbox clone for testing
    .map((p) => ({ ...p, abs: path.resolve(root, process.env[`CANVAS_REPO_${p.id.toUpperCase()}`] || p.repo) }))
    .filter((p) => fs.existsSync(p.abs))
    // A React project with its own node_modules gets its own package bundle unless it says "shared": served as loose
    // files, one icon library alone is some 1,700 requests per frame (and its versions may not be Fettle UI's)
    .map((p): LoadedProject => (!isPage(p) && p.deps === undefined && fs.existsSync(path.join(p.abs, p.appDir ?? "", "node_modules")) ? { ...p, deps: "own" } : p))
    .map((p) => (isPage(p) && pageProjects.set(p.id, p), p))
}
/** Page projects by id: their drafts are folders of files (server/page-draft.ts), not a component copy. */
export const pageProjects = new Map<string, LoadedProject>()
