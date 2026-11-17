/**
 * Dev-server side of project canvases (scanned repos shown on their own canvas):
 * - externalRepos(): runs a scanned repo's code inside this app without installing that repo
 * - canvasApi(): draft fixes on disk, and a watcher that follows each repo's main branch
 */
import { serverActionStub } from "./stubs.ts"
import { toAlign, type FamilyChoices } from "../src/project/families.ts"
import fs from "node:fs"
import path from "node:path"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { parseAst, transformWithOxc, type Plugin, type ViteDevServer } from "vite"
import { applyOps as applyRepoOps, type Op } from "./ops.ts"
import { applyMergeVariant, countUses, type MergeVariantOp } from "./merge.ts"
import { alignToFamilies, growTargets, lintSwaps, autofixCode, autofixCss, autofixCssInJs, autofixMarkup, cssRules, restyleByRole, type AutofixConfig, type FamilyDeviation, type LintFinding } from "./autofix.ts"
import { chosen, forTheme, policyBrief, type PolicyChoices } from "../src/project/policies.ts"
import { repoDeps } from "./repo-deps.ts"
import { applyOps, problemsOf, type StoreOp } from "../src/project/store-schema.ts"
import { applyManualOps, type ManualOp } from "../src/project/manual.ts"
import { checkExport, isVersionName, tarOf, versionName } from "../src/project/export-paths.ts"
import zlib from "node:zlib"
import { applyPageDraft, createPageDraft, isPage, isPageDraft, pageDraftChanges, pageDraftDiff, pageDraftHash, pageMatchesDraft, readPageDraft, servePage, writePageDraft, type PageConfig } from "./page-draft.ts"

const run = promisify(execFile)
const root = path.resolve(import.meta.dirname, "..")
/** Canvas bookkeeping that is not part of the project (history, applied branches, worktrees). CANVAS_STATE moves it, e.g. for a sandbox. */
const stateDir = process.env.CANVAS_STATE ? path.resolve(process.env.CANVAS_STATE) : path.join(root, ".canvas")

/**
 * Every time the canvas uses AI (Claude Code on this machine) for a project: what for, on what, how long, and whether
 * it worked. One line per call in <state>/ai-log/<project>.jsonl (onboarding writes the same file); the canvas shows it.
 */
export type AiCall = { at: string; kind: "onboarding" | "fix" | "apply" | "repair" | "combine" | "review"; what: string; ok: boolean; ms: number; error?: string }
function logAi(project: string, call: Omit<AiCall, "at" | "ms"> & { started: number }) {
  const { started, ...rest } = call
  const line: AiCall = { at: new Date(started).toISOString(), ms: Date.now() - started, ...rest }
  fs.mkdirSync(path.join(stateDir, "ai-log"), { recursive: true })
  fs.appendFileSync(path.join(stateDir, "ai-log", `${project}.jsonl`), JSON.stringify(line) + "\n")
}
/** Run a Claude call and log it. */
function loggedAi<T>(project: string, kind: AiCall["kind"], what: string, call: () => Promise<T>): Promise<T> {
  const started = Date.now()
  return call().then(
    (r) => (logAi(project, { kind, what, ok: true, started }), r),
    (e) => {
      logAi(project, { kind, what, ok: false, started, error: String((e as Error)?.message ?? e).slice(0, 300) })
      throw e
    },
  )
}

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
const pageProjects = new Map<string, LoadedProject>()

/* ───────────────────────── swapping fixes into the app ───────────────────────── */

/**
 * Makes every component declared in a scanned repo replaceable at runtime: `function Button(` becomes a thin
 * `Button` that renders the original, or its fixed version when a preview frame has one (src/preview/swap.ts).
 * This is what lets a real screen show a component's fix, local (non-exported) components included.
 * The rewrite keeps every line where it was, so source locations still match the repo.
 */
/** Whether a file is inside a repo. A repo linked into place (a symlink) is reached by both paths, and Vite may hand over either. */
const realDirs = new Map<string, string>()
function inRepo(file: string, dir: string) {
  if (!realDirs.has(dir)) {
    let real = dir
    try {
      real = fs.realpathSync(dir)
    } catch {
      // not there (yet): only its own path counts
    }
    realDirs.set(dir, real)
  }
  return file.startsWith(dir + path.sep) || file.startsWith(realDirs.get(dir)! + path.sep)
}

export function canvasSwap(projects: LoadedProject[]): Plugin {
  const swap = path.join(root, "src/preview/swap.ts")
  return {
    name: "canvas-swap",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("?")[0]
      if (!/\.(tsx|jsx)$/.test(file) || !projects.some((p) => inRepo(file, p.abs)) || file.includes("node_modules")) return null
      return swapTransform(code, swap, file)
    },
  }
}

/**
 * The rewrite behind canvasSwap, exported for tests. Two declaration forms are made replaceable:
 * - `function Name(` (exported or not): the wrapper takes the name, the original becomes `Name__orig`
 * - `const Name = forwardRef(…)` / `memo(…)` / an arrow function: the const becomes `Name__orig`, and a hoisted
 *   wrapper `function Name` is added at the end of the file (React 19 passes `ref` as a prop, so refs still work)
 * Every line stays where it was. The module also declares the names it made replaceable, so a preview frame can
 * tell which approved fixes it could not install.
 */
export function swapTransform(code: string, swapModule: string, file?: string): { code: string; map: null } | null {
  const names: string[] = []
  const wrap = (name: string) =>
    `function ${name}(props, ...rest) { return rest.some((x) => x !== undefined) ? ${name}__orig(props, ...rest) : __canvasRender(${JSON.stringify(name)}, ${name}__orig, props) }`
  let out = code.replace(/^(export (?:default )?)?function ([A-Z]\w*)(?=[<(])/gm, (_m, exp: string | undefined, name: string) => {
    names.push(name)
    // called with more than props (a plain function with a capital name): pass straight through
    return `${exp ?? ""}${wrap(name)} function ${name}__orig`
  })
  const tail: string[] = []
  out = out.replace(
    /^(export )?const ([A-Z]\w*)(\s*:[^=\n]+)?(\s*=\s*)(?=(?:React\.)?(?:forwardRef|memo)\b|(?:async\s*)?\([^)\n]*\)\s*(?::[^=\n]+)?=>|(?:async\s*)?\w+\s*=>|function\b)/gm,
    (_m, exp: string | undefined, name: string, type: string | undefined, eq: string) => {
      names.push(name)
      tail.push(`${exp ?? ""}${wrap(name)}`)
      return `const ${name}__orig${type ?? ""}${eq}`
    },
  )
  if (!names.length) return null
  return {
    // the components themselves too, by file, so a frame can render a local one on its own (merging duplicates)
    code: `${out}\n${tail.join("\n")}\nimport { __canvasRender, __canvasDeclare } from ${JSON.stringify(swapModule)}\n__canvasDeclare(${JSON.stringify(names)}${file ? `, ${JSON.stringify(file)}, { ${names.map((n) => `${n}: ${n}__orig`).join(", ")} }` : ""})\n`,
    map: null,
  }
}

/**
 * A repo that compiles JSX with another runtime (Emotion's css prop, say) gets it per file, as a pragma,
 * so its components render the way they do in their own app.
 */
export function repoJsx(projects: LoadedProject[]): Plugin {
  return {
    name: "canvas-repo-jsx",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("?")[0]
      // the repo's files, and the drafts of its components (they are its code, written on the canvas)
      const draft = file.match(/[\\/]src[\\/]projects[\\/]([\w-]+)[\\/](?:drafts[\\/]|(?:specimens(?:-\d+)?|router-app)\.tsx$)/)?.[1]
      const p = projects.find((x) => file.startsWith(x.abs + path.sep) || x.id === draft)
      if (!p?.jsxImportSource || !/\.(tsx|jsx)$/.test(file) || file.includes("node_modules") || code.includes("@jsxImportSource")) return null
      return { code: `/** @jsxImportSource ${p.jsxImportSource} */ ${code}`, map: null }
    },
  }
}

/* ───────────────────────── running repo code ───────────────────────── */

/**
 * - "@/" is this app's src, except inside a scanned repo where it is that repo's root
 * - bare imports from repo files resolve from this app's node_modules, so there is one React
 * - modules listed in config.stubs (3D scenes, server-only code) are swapped for a stand-in
 * - files in the repo's public folder are served at the same URLs as in the repo
 */
/**
 * A package a repo has in another version than this app: its own files, resolved here. Vite would otherwise hand the
 * repo this app's pre-bundled copy (the optimizer keys packages by name), and an icon the repo's older version
 * exports would be missing. null when the versions match (the shared copy is fine) or it cannot be worked out.
 */
function ownPackage(repo: string, source: string, appDir = ""): string | null {
  const name = source.startsWith("@") ? source.split("/").slice(0, 2).join("/") : source.split("/")[0]
  if (/^(react|react-dom|scheduler)$/.test(name)) return null
  const dir = [path.join(repo, appDir, "node_modules", name), path.join(repo, "node_modules", name)].find((d) => fs.existsSync(path.join(d, "package.json"))) ?? path.join(repo, "node_modules", name)
  const pkgFile = path.join(dir, "package.json")
  if (!fs.existsSync(pkgFile)) return null
  const theirs = JSON.parse(fs.readFileSync(pkgFile, "utf8"))
  const oursFile = path.join(root, "node_modules", name, "package.json")
  const ours = fs.existsSync(oursFile) ? JSON.parse(fs.readFileSync(oursFile, "utf8")).version : null
  if (!ours || ours === theirs.version) return null
  // only a package that ships ES modules can run unbundled in the browser; otherwise the shared copy it is
  if (!theirs.exports && !theirs.module && theirs.type !== "module") return null
  // and only a self-contained one: a package with its own dependencies would get this app's versions of them by name
  // (the optimizer cannot tell copies apart), mixing two versions; it keeps the shared copy
  if (Object.keys(theirs.dependencies ?? {}).some((d) => !/^(react|react-dom|tslib)$/.test(d))) return null
  const sub = "." + source.slice(name.length)
  const pick = (e: unknown): string | null => (typeof e === "string" ? e : e && typeof e === "object" ? (["browser", "import", "module", "default"].map((k) => pick((e as Record<string, unknown>)[k])).find(Boolean) ?? null) : null)
  const exp = theirs.exports
  // the exports map ({ ".": …, "./icons": … } or conditions alone), else module/main
  let entry: unknown = null
  if (typeof exp === "string") entry = sub === "." ? exp : null
  else if (exp && typeof exp === "object") {
    const m = exp as Record<string, unknown>
    entry = Object.keys(m).some((k) => k.startsWith(".")) ? m[sub] : sub === "." ? m : null
  }
  const target = exp ? pick(entry) : sub === "." ? (theirs.module ?? theirs.main ?? "index.js") : sub
  if (!target) return null
  const file = path.join(dir, target)
  return [file, `${file}.js`, `${file}.mjs`, path.join(file, "index.js")].find((f) => fs.existsSync(f) && fs.statSync(f).isFile()) ?? null
}

export function externalRepos(projects: LoadedProject[]): Plugin {
  const src = path.join(root, "src")
  const anchor = path.join(src, "main.tsx")
  const owner = (file?: string) => (file ? projects.find((p) => inRepo(file, p.abs)) : undefined)
  /** A draft of a project's component imports what that component imports: the repo's packages too. */
  const draftOf = (file?: string) => {
    const m = file?.split("?")[0].match(/[\\/]src[\\/]projects[\\/]([\w-]+)[\\/](?:drafts[\\/]|(?:specimens(?:-\d+)?|router-app)\.tsx$)/)
    return m ? projects.find((p) => p.id === m[1]) : undefined
  }
  /** Next.js modules that need its runtime, and their stand-ins for previews (src/preview/next). */
  const NEXT_SHIMS: Record<string, string> = { "next/navigation": "navigation.ts", "next/link": "link.tsx", "next/image": "image.tsx", "next/headers": "headers.ts", "next/server": "server.ts", "next/og": "og.ts" }
  const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".avif": "image/avif", ".glb": "model/gltf-binary" }
  return {
    name: "external-repos",
    enforce: "pre",
    async resolveId(source, importer) {
      // A project folder whose repo is not checked out here is left out (it has no scan, so the canvas does not list
      // it); its previews still get bundled, so their repo imports resolve to an empty stand-in instead of failing.
      const repoId = source.match(/^@repo\/([\w-]+)\//)?.[1]
      if (repoId && !projects.some((p) => p.id === repoId)) return source.endsWith(".css") ? "\0canvas-missing-repo.css" : "\0canvas-missing-repo"
      // Next.js markers that only guard against importing server code on the client: nothing to run in a frame. As
      // real packages they break Vite's dependency scan for every project (and each failed scan reloads every page).
      if (source === "server-only" || source === "client-only") return "\0canvas-empty"
      const d = draftOf(importer)
      // a Next.js app's own modules, outside Next: stand-ins that work in a frame (src/preview/next)
      const nextShim = NEXT_SHIMS[source]
      if (nextShim && [d, owner(importer)].some((x) => x?.framework === "next")) return path.join(root, "src/preview/next", nextShim)
      // a project with its own package bundle: its code (and its drafts and specimens) import from that
      const bare = !source.startsWith(".") && !source.startsWith("@/") && !source.startsWith("@repo/") && !path.isAbsolute(source) && !source.startsWith("\0") && !source.startsWith("/")
      const withOwn = bare ? [d, owner(importer)].find((x) => x?.deps === "own") : undefined
      if (withOwn) {
        const built = await repoDeps(withOwn, (m) => console.log(`[canvas] ${m}`))
        const file = built?.files.get(source)
        if (file) return file
      }
      if (d && !source.startsWith(".") && !source.startsWith("@/") && !source.startsWith("@repo/") && !path.isAbsolute(source) && !source.startsWith("\0") && fs.existsSync(path.join(d.abs, "node_modules"))) {
        const theirs = ownPackage(d.abs, source, d.appDir)
        if (theirs) return theirs
        // resolve as if the draft sat in the repo (React stays single through resolve.dedupe)
        const own = await this.resolve(source, path.join(d.abs, d.appDir ?? "", "package.json"), { skipSelf: true }).catch(() => null)
        if (own) return own
      }
      const p = owner(importer)
      if (source.startsWith("@/")) return this.resolve(path.join(p ? path.join(p.abs, p.aliasRoot ?? "") : src, source.slice(2)), importer, { skipSelf: true })
      const alias = p && Object.entries(p.aliases ?? {}).find(([prefix]) => source.startsWith(prefix))
      if (p && alias) return this.resolve(path.join(p.abs, alias[1], source.slice(alias[0].length)), importer, { skipSelf: true })
      if (!p) return null
      // A package: the repo's own installed copy when it has one (its versions, its extras like leaflet or emotion),
      // else this app's. React stays single either way (resolve.dedupe in vite.config.ts).
      if (!source.startsWith(".") && !path.isAbsolute(source) && !source.startsWith("\0") && !source.startsWith("/")) {
        if (fs.existsSync(path.join(p.abs, "node_modules"))) {
          const mine = ownPackage(p.abs, source, p.appDir)
          if (mine) return mine
          const own = await this.resolve(source, importer, { skipSelf: true }).catch(() => null)
          if (own) return own
        }
        return this.resolve(source, anchor, { skipSelf: true })
      }
      if (p.stubs) {
        const r = await this.resolve(source, importer, { skipSelf: true })
        const stub = r && Object.entries(p.stubs).find(([from]) => r.id.split("?")[0] === path.join(p.abs, from))
        if (stub) return path.resolve(root, stub[1])
        return r
      }
      return null
    },
    transform(code, id) {
      // next/font in a Next.js app: the canvas loads its fonts itself (preview.css), so a font call only needs to
      // give the class names and variables the app passes on, here empty
      const file = id.split("?")[0]
      const p = owner(file) ?? draftOf(file)
      if (p?.framework !== "next") return null
      // The root layout (app/layout.tsx) is the document: in a frame, which is a document already, its <html>, <head>
      // and <body> are stand-ins (src/preview/next/document.tsx) and it renders like any layout, with the providers
      // every page needs. (Before, it was left out, and most pages of a dashboard did not render.)
      const rel = path.relative(path.join(p.abs, p.appDir ?? ""), file).split(path.sep).join("/")
      const isRoot = /^(src\/)?app\/layout\.(t|j)sx$/.test(rel) && /<(html|body|head)[\s>]/.test(code)
      // An async server component (a page, a layout, or one they render) as one React can render on the client
      // (src/preview/next/server-component.tsx): `export async function X` becomes X awaited. Not in a client file.
      const asyncExports = /\.(t|j)sx$/.test(file) && !/^\s*["']use client["']/.test(code) && /export\s+(default\s+)?async\s+function\b/.test(code)
      if (!isRoot && !asyncExports && !/from\s+["']next\/font\/(google|local)["']/.test(code)) return null
      if (asyncExports) {
        const tail: string[] = []
        // components only (a capitalised name, or a page's or layout's default): an async helper stays a function
        const route = /(^|\/)(page|layout|template)\.(t|j)sx$/.test(rel)
        code = code.replace(/export\s+(default\s+)?async\s+function\s*(\w*)\s*\(/g, (whole: string, def: string | undefined, name: string) => {
          if (!/^[A-Z]/.test(name) && !(def && route)) return whole
          const inner = `${name || "Default"}__server`
          tail.push(def ? `export default __canvasAwaited(${inner})` : `export const ${name} = __canvasAwaited(${inner})`)
          return `async function ${inner}(`
        })
        code = `import { canvasAwaited as __canvasAwaited } from ${JSON.stringify(path.join(root, "src/preview/next/server-component.tsx"))};\n${code}\n${tail.join("\n")}\n`
      }
      if (isRoot) {
        const doc = JSON.stringify(path.join(root, "src/preview/next/document.tsx"))
        code = `import { CanvasHtml, CanvasHead, CanvasBody } from ${doc};\n` + code.replace(/<(\/?)(html|head|body)(?=[\s>/])/g, (_, close: string, tag: string) => `<${close}Canvas${tag[0].toUpperCase()}${tag.slice(1)}`)
      }
      return code.replace(/import\s*(?:(\w+)|{([^}]*)})\s*from\s*["']next\/font\/(?:google|local)["'];?/g, (_, def: string | undefined, named: string | undefined) => {
        const names = def ? [def] : (named ?? "").split(",").map((x) => x.trim().split(/\s+as\s+/).pop()!).filter(Boolean)
        // destructured from one stand-in, so they do not read as components (canvasSwap wraps "const Name = () =>",
        // and a wrapped font call at module level would call a hook outside a render)
        return `const { ${names.join(", ")} } = new Proxy({}, { get: () => () => ({ className: "", variable: "", style: {} }) });`
      })
    },
    load(id) {
      if (id === "\0canvas-empty") return "export {}\n"
      // a repo's server action file ('use server'): stand-ins, never its server code (server/stubs.ts)
      const file = id.split("?")[0]
      if (/\.(m?[jt]sx?)$/.test(file) && owner(file) && fs.existsSync(file)) {
        const stub = serverActionStub(fs.readFileSync(file, "utf8"), path.relative(owner(file)!.abs, file))
        if (stub) return stub
      }
      if (id === "\0canvas-missing-repo.css") return ""
      if (id === "\0canvas-missing-repo") return "export default undefined\nexport const __missing = true\n"
      // a project folder whose repo is not checked out: its previews and preview CSS are empty stand-ins, so the
      // rest of the app (and the build) does not depend on a repo that is not there
      const m = id.split("?")[0].match(/[\\/]src[\\/]projects[\\/]([\w-]+)[\\/](previews\.tsx|preview\.css)$/)
      if (m && !projects.some((p) => p.id === m[1]) && fs.existsSync(path.join(root, "src/projects", m[1], "config.json")))
        return m[2] === "preview.css" ? "" : "export const previews = {}\nexport const parts = {}\nexport const modules = {}\nexport const Parts = null\nexport const AutoFrame = () => null\n"
      return null
    },
    configureServer(server) {
      // Files outside the app root are not watched by default: new components in a repo should show up live.
      for (const p of projects) server.watcher.add(path.join(p.abs, "components"))
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? "").split("?")[0])
        // A project's own package bundle (server/repo-deps.ts): finished ES modules that import only each other (by
        // relative path) and take React from the frame, in a folder named by the hash of the packages and lockfile, so
        // a file there never changes. Served as they are, cached like Vite's own pre-bundled packages. Through Vite's
        // pipeline, every request built a source map of the whole file on the dev server's one thread (5 MB for
        // simple-icons) and was not cached: with a big kit, that was most of the time a check or a canvas of frames took.
        if (url.startsWith("/.canvas-deps/")) {
          const file = path.join(root, url)
          if (file.startsWith(path.join(root, ".canvas-deps") + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
            res.setHeader("Content-Type", file.endsWith(".css") ? "text/css" : file.endsWith(".json") ? "application/json" : "text/javascript")
            res.setHeader("Cache-Control", "max-age=31536000, immutable")
            fs.createReadStream(file).pipe(res)
            return
          }
        }
        for (const p of projects) {
          const pub = path.join(p.abs, p.publicDir ?? "public")
          const file = path.join(pub, url)
          if (file.startsWith(pub) && /\.\w+$/.test(url) && fs.existsSync(file) && fs.statSync(file).isFile()) {
            res.setHeader("Content-Type", MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream")
            res.setHeader("Cache-Control", "max-age=3600")
            fs.createReadStream(file).pipe(res)
            return
          }
        }
        next()
      })
    },
  }
}

/* ───────────────────────── drafts ───────────────────────── */

/** A draft fix: drafts/<entry>.tsx (a component copy), or for a page project drafts/<entry>/ (copies of its files). */
const draftPath = (id: string, entry: string) => path.join(root, "src/projects", id, "drafts", pageProjects.has(id) ? entry : `${entry}.tsx`)
/** A draft as text (the code, or a page draft's files in one JSON), and writing one back (null deletes it). */
const readDraft = (id: string, entry: string) => {
  const f = draftPath(id, entry)
  if (!fs.existsSync(f)) return null
  return pageProjects.has(id) ? readPageDraft(f) : fs.readFileSync(f, "utf8")
}
const writeDraft = (id: string, entry: string, code: string | null) => {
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
/** The consistency check's differences for a project (scan.json), for Autofix's consistency policy. */
function familyDeviations(project: string): FamilyDeviation[] {
  const file = path.join(root, "src/projects", project, "scan.json")
  return fs.existsSync(file) ? ((JSON.parse(fs.readFileSync(file, "utf8")) as { consistency?: { deviations: FamilyDeviation[] } }).consistency?.deviations ?? []) : []
}
/** The differences Autofix aligns: each family's decision (review/families.json) first, the consistency policy for the rest. */
function deviationsToAlign(project: string, policies: PolicyChoices): FamilyDeviation[] {
  let choices: FamilyChoices = {}
  try {
    choices = (JSON.parse(fs.readFileSync(path.join(root, "src/projects", project, "review", "families.json"), "utf8")) ?? {}) as FamilyChoices
  } catch {
    // no decisions yet
  }
  return toAlign(familyDeviations(project), choices, chosen(policies, "consistency"))
}

/** The design-system linter's findings in a component's source file (scan.json › lint), for Autofix's lint rule. */
/**
 * The controls the last live check of an entry measured as too small to tap, by the name it read for each: what the
 * touch-target rule may change (server/autofix.ts growTargets). Read from the saved measurements, so the rule acts on
 * evidence and not on a guess from class names.
 */
function smallTargets(project: string, entries: Array<string | undefined>, code: string): string[] {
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

function lintFor(project: string, where: string | undefined): LintFinding[] {
  const file = where?.replace(/:\d+$/, "")
  if (!file) return []
  try {
    const scan = JSON.parse(fs.readFileSync(path.join(root, "src/projects", project, "scan.json"), "utf8")) as { lint?: { findings?: LintFinding[] } }
    return (scan.lint?.findings ?? []).filter((f) => f.file === file)
  } catch {
    return []
  }
}

function draftFromSource(p: LoadedProject, where: string, title: string): string {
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
function screenWhere(p: LoadedProject, entry: string): string | null {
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

/* ───────────── a fix written into the repo as it is (no AI) ───────────── */

type Decl = { names: string[]; start: number; end: number; code: string }
/** A file's imports and top-level declarations. A declaration's code is without its export keywords, so a draft's copy compares with the source's. */
function topLevel(text: string, file: string): { imports: string[]; decls: Decl[] } {
  type Node = { type: string; start: number; end: number; declaration?: Node | null; id?: { name?: string } | null; declarations?: Array<{ id?: { name?: string } }> }
  const body = (parseAst(text, { lang: /x$/.test(file) ? "tsx" : "ts" } as never) as unknown as { body: Node[] }).body
  const namesOf = (n: Node): string[] => {
    const d = n.type === "ExportNamedDeclaration" || n.type === "ExportDefaultDeclaration" ? n.declaration : n
    if (!d) return []
    if (d.declarations) return d.declarations.map((x) => x.id?.name).filter((x): x is string => !!x)
    return d.id?.name ? [d.id.name] : []
  }
  const squash = (s: string) => s.replace(/\s+/g, " ").trim()
  return {
    imports: body.filter((n) => n.type === "ImportDeclaration").map((n) => squash(text.slice(n.start, n.end)).replace(/;$/, "")),
    decls: body
      .filter((n) => n.type !== "ImportDeclaration")
      .map((n) => ({ names: namesOf(n), start: n.start, end: n.end, code: text.slice(n.start, n.end).replace(/^export\s+(?:default\s+)?/, "") }))
      .filter((d) => d.names.length),
  }
}

export type DirectPlan = { file: string; names: string[]; edits: Array<{ name: string; code: string }> } | { reason: string }
/**
 * Whether a React fix can go into the repo as it is, and how. It can when the draft only changes code inside
 * declarations the source file already has: the same imports, no declaration added or removed. Then each changed
 * declaration replaces the one of the same name, and nothing else in the file moves. Anything more (a new import, a
 * new helper, a changed signature other files must follow) is for Claude. `repoDir` is the checkout to compare with.
 */
export function directPlan(p: LoadedProject, draftFile: string, repoDir: string): DirectPlan {
  try {
    const draft = fs.readFileSync(draftFile, "utf8")
    const from = /Copied from (\S+):\d+\./.exec(draft)?.[1]
    const parts = (draft.match(/export const parts\s*=\s*\{([^}]*)\}/)?.[1] ?? "").split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean)
    if (!from || parts.length !== 1) return { reason: "the fix is not a copy of one component" }
    const abs = path.join(repoDir, from)
    if (!fs.existsSync(abs)) return { reason: `${from} is no longer in the repo` }
    const source = fs.readFileSync(abs, "utf8")
    const own = topLevel(source, from).decls.find((d) => d.names.includes(parts[0]))
    if (!own) return { reason: `${parts[0]} is no longer in ${from}` }
    // what a fresh copy of the component would be now: the draft may differ from it only inside declarations
    const fresh = topLevel(draftFromSource({ ...p, abs: repoDir }, `${from}:${source.slice(0, own.start).split("\n").length}`, parts[0]), "draft.tsx")
    const mine = topLevel(draft, "draft.tsx")
    const set = (xs: string[]) => [...new Set(xs)].sort().join("\n")
    if (set(fresh.imports) !== set(mine.imports)) return { reason: "the fix adds or changes imports" }
    const key = (d: Decl) => d.names.join(",")
    const real = (d: Decl) => key(d) !== "parts"
    if (set(fresh.decls.filter(real).map(key)) !== set(mine.decls.filter(real).map(key))) return { reason: "the fix adds or removes a helper next to the component" }
    const before = new Map(fresh.decls.map((d) => [key(d), d.code]))
    const edits = mine.decls.filter((d) => real(d) && before.get(key(d)) !== d.code).map((d) => ({ name: d.names[0], code: d.code }))
    if (!edits.length) return { reason: "the fix is the same as the code the repo has" }
    return { file: from, names: edits.map((e) => e.name), edits }
  } catch (e) {
    return { reason: String((e as Error).message ?? e).split("\n")[0] }
  }
}

/** Carry out a direct plan in a checkout: each changed declaration replaces the one of the same name, keeping its export keywords. */
export function applyDirect(plan: Extract<DirectPlan, { edits: unknown }>, repoDir: string) {
  const abs = path.join(repoDir, plan.file)
  let text = fs.readFileSync(abs, "utf8")
  const decls = topLevel(text, plan.file).decls
  const todo = plan.edits.map((e) => ({ e, d: decls.find((d) => d.names[0] === e.name) }))
  const lost = todo.find((x) => !x.d)
  if (lost) throw new Error(`${lost.e.name} is no longer in ${plan.file}.`)
  // from the end of the file back, so earlier offsets stay true
  for (const { e, d } of todo.sort((a, b) => b.d!.start - a.d!.start)) {
    const old = text.slice(d!.start, d!.end)
    const exported = /^export\s+(?:default\s+)?/.exec(old)?.[0] ?? ""
    text = text.slice(0, d!.start) + exported + e.code + text.slice(d!.end)
  }
  fs.writeFileSync(abs, text)
}

function draftTemplate(title: string): string {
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

/* ───────────────────────── auto-fix ───────────────────────── */

/** The Claude Code binary bundled with the Claude desktop app on macOS (newest version; the path changes on update). */
function desktopAppClaude(home: string): string[] {
  const base = path.join(home, "Library/Application Support/Claude/claude-code")
  try {
    return fs
      .readdirSync(base)
      .flatMap((v) => fs.readdirSync(path.join(base, v)).map((h) => path.join(base, v, h, "claude.app/Contents/MacOS/claude")))
      .filter((f) => fs.existsSync(f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
  } catch {
    return []
  }
}

/** Claude Code CLI: $CANVAS_CLAUDE_BIN, then PATH, then the usual install locations, then the desktop app's copy. */
function findClaude(): string | null {
  const home = process.env.HOME ?? ""
  const candidates = [
    process.env.CANVAS_CLAUDE_BIN,
    ...(process.env.PATH ?? "").split(path.delimiter).map((d) => path.join(d, "claude")),
    path.join(home, ".claude/local/claude"),
    path.join(home, ".local/bin/claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
    ...desktopAppClaude(home),
  ]
  for (const c of candidates) {
    if (!c) continue
    try {
      fs.accessSync(c, fs.constants.X_OK)
      return c
    } catch {
      /* not here */
    }
  }
  return null
}

export type AutofixJob = { state: "running" | "done" | "error"; startedAt: string; endedAt?: string; summary?: string; error?: string }

/** A manual style edit made on the canvas (see src/project/manual.ts). */
export type ManualEdit = { selector: string; label: string; styles: Record<string, string>; text?: string }
/** What one edit changes, for a prompt: its styles, and its new words. */
const editLine = (m: ManualEdit) => `- ${m.label}: ${[...Object.entries(m.styles).map(([k, v]) => `${k} ${v}`), ...(m.text !== undefined ? [`text changed to “${m.text}”`] : [])].join("; ")}`

/** AI review of the flows: what code cannot judge (a step the goal needs, an expected action that is missing). */
function flowReviewPrompt(context: string) {
  return [
    "You review the user flows of an app for logic problems: not looks or accessibility (other checks cover those), but whether a user can do what each flow is for, get back, and recover from mistakes.",
    "Below are the app's flows (each a goal and its screens in order, with the action between them), what can be pressed on each screen that was checked live, and what deterministic checks already found. You may read the repo to confirm a guess before reporting it.",
    "",
    "Look for, for example: a step the goal needs that no flow shows (a review before paying, a way to edit what was entered); an action a user would expect on a screen that is missing (cancel, edit, undo, retry); a flow that ends without telling the user it worked; a choice that cannot be changed later; an error or empty state with no way forward.",
    "Do not repeat what the deterministic checks found. Report at most 8 problems, the clearest first. Be concrete: name the screen and the missing action. If you are unsure, say so in the detail or leave it out.",
    "",
    'Answer with JSON only: an array of {"screen": "<screen id from the list, or empty for the whole app>", "level": "warn" | "info", "title": "<under 12 words>", "detail": "<one or two sentences: what is missing and why it matters>"}.',
    "",
    context,
  ].join("\n")
}

/** AI fix: findings + the reviewer's instruction + their manual edits → a rewritten draft. */
function autofixPrompt(p: LoadedProject, o: { entry: string; title: string; where?: string; findings: string[]; draft: string; hasDraft: boolean; instruction?: string; options?: boolean; manual: ManualEdit[]; attempt: number; proposal?: string }) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { css?: string; library?: string[]; rules?: string; tokensFrom?: string; jsxImportSource?: string }
  const rel = (f: string) => path.join(p.abs, f)
  return [
    `You are fixing a UI component for the design system of the repo at ${p.abs}.`,
    `Component: ${o.title}${o.where ? ` (source: ${rel(o.where.split(":")[0])}, line ${o.where.split(":")[1]})` : ""}.`,
    ...(o.proposal
      ? ["", `This component does not exist in the repo yet: it is a proposal drawn on the canvas, in ${path.join(root, "src/projects", p.id, "previews.tsx")} (the preview named "${o.proposal}"). Write it as a real library component: give it a name, typed props and the states the proposal shows, built from the library's parts.`]
      : []),
    "",
    ...(o.instruction ? ["What the reviewer wants (this comes first):", o.instruction, ""] : []),
    o.attempt > 1
      ? `Attempt ${o.attempt}: the canvas re-checked your previous draft and these problems are STILL failing. Fix them without undoing the rest:`
      : "Problems the canvas found:",
    ...o.findings.map((f) => `- ${f}`),
    ...(o.manual.length
      ? [
          "",
          "The reviewer already adjusted these elements by hand on the canvas. Keep their choices and write them into the code properly (token classes where a value is a token):",
          ...o.manual.map(editLine),
        ]
      : []),
    ...(o.options
      ? ["", "Show 2 or 3 clearly different options in the Draft default export, side by side, each labelled (Option A, B, C) with a one-line rationale. Export your recommended option under the component's original name."]
      : []),
    "",
    ...policyBrief(readPolicies(p.id)),
    "",
    "Do not invent product behaviour or promises (response times, prices, policies). If the design needs copy you cannot know, keep it neutral and add a // ASSUMPTION: comment next to it.",
    "",
    "Read these first:",
    ...(cfg.library ?? []).map((f) => `- ${rel(f)}: the component library. Reuse its components instead of writing new buttons, inputs or cards.`),
    ...(cfg.tokensFrom
      ? [`- ${rel(cfg.tokensFrom)}: the theme's colour constants. Use them (import them) instead of hex values; when a colour the design needs has no constant, say so in the doc comment.`]
      : cfg.css
        ? [`- ${rel(cfg.css)}: the theme tokens and utilities. Use token classes (bg-ink, text-ink-2, bg-sea, glass, rounded-2xl…), never hard-coded colours.`]
        : []),
    ...(cfg.jsxImportSource ? [`- The repo styles components with ${cfg.jsxImportSource}'s css prop: keep that style, do not introduce class names or another styling system.`] : []),
    ...(cfg.rules ? [`- ${rel(cfg.rules)}: the product's design and accessibility rules.`] : []),
    `- Existing drafts in ${path.join(root, "src/projects", p.id, "drafts")} show the expected file shape.`,
    ...(o.hasDraft ? [`- ${o.draft}: the current draft. Improve it rather than starting over, unless the reviewer asks for a redesign.`] : []),
    "",
    `Write the fixed component to ${o.draft} and do not create or change any other file. Never edit the repo itself.`,
    "The draft file must:",
    `- start with a doc comment that lists, as short bullets, what you changed and why`,
    `- import repo modules as "@repo/${p.id}/<path from the repo root, without extension>" (for example "@repo/${p.id}/${(cfg.library?.[0] ?? "src/components/ui.tsx").replace(/\.(t|j)sx?$/, "")}")${p.aliasRoot ? `; the repo's own "@/" means "${p.aliasRoot}/", so its "@/x" is "@repo/${p.id}/${p.aliasRoot}/x" here` : ""}, and npm packages normally`,
    `- export the fixed component under its original name, keeping its props so callers do not change`,
    `- export const parts = { <ComponentName> }`,
    `- export default function Draft() that renders the fixed component on a padded container${cfg.jsxImportSource ? "" : ` (<div className="ambient min-h-full p-5"> in this repo)`}, showing its main states (empty, filled, after submit, disabled if it has one) with realistic sample content`,
    cfg.rules
      ? "Fix accessibility (semantic buttons and labels, 12px minimum text, 44px touch targets, AA contrast, visible focus, alt text, state not by colour alone) and make it match the brand."
      : "Fix accessibility to WCAG 2.2 AA (semantic buttons and labels, AA contrast, targets of at least 24px, visible focus, alt text, state not by colour alone) and keep the repo's look.",
    "When done, reply with one sentence summarising the fix.",
  ].join("\n")
}

type ScanTheme = { id: string; name: string; scope: string; appearances: Array<{ id: string; name: string; selector: string; tokens: Array<{ name: string; value: string }> }> }
type PageComponent = { name: string; selector: string; theme?: string; file: string; line: number; rules?: Array<{ file: string; line: number; selector: string }> }
const readScan = (id: string) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "scan.json"), "utf8")) as { themes?: ScanTheme[]; components: PageComponent[] }
  } catch {
    return { themes: [], components: [] }
  }
}
/** The component a page project's entry is about: by its source location, else by its name. */
const pageComponent = (id: string, where?: string, title?: string) => {
  const cs = readScan(id).components
  // by name first: two components can share their first rule (".segmented, .chat-view-switch")
  return cs.find((c) => c.name === title) ?? cs.find((c) => where && `${c.file}:${c.line}` === where)
}

/** AI fix for a page project: Claude edits copies of the app's files, for one component, within its own theme. */
function pagePrompt(p: LoadedProject, o: { title: string; where?: string; findings: string[]; draft: string; hasDraft: boolean; instruction?: string; manual: ManualEdit[]; attempt: number }) {
  const scan = readScan(p.id)
  const c = pageComponent(p.id, o.where, o.title)
  const theme = scan.themes?.find((t) => t.id === c?.theme) ?? scan.themes?.[0]
  const others = (scan.themes ?? []).filter((t) => t.id !== theme?.id)
  const files = [...new Set((c?.rules ?? []).map((r) => r.file))]
  return [
    `You are fixing one part of a web app built with plain HTML, CSS and JavaScript (no framework). The repo is at ${p.abs}; read anything there.`,
    `Component: ${o.title}: the elements matching \`${c?.selector ?? o.title}\`${files.length ? `, styled in ${files.join(", ")}` : ""}${c?.rules?.length ? ` (rules at ${c.rules.slice(0, 6).map((r) => `${r.file}:${r.line}`).join(", ")})` : ""}. Its markup is in the page and in the scripts that write HTML (template strings).`,
    ...(theme
      ? [
          "",
          `It belongs to the "${theme.name}" theme: colours come from the CSS variables defined on \`${theme.scope}\`${theme.appearances.length > 1 ? `, in ${theme.appearances.length} appearances (${theme.appearances.map((a) => `${a.name}: \`${a.selector}\``).join("; ")}). A fix must work in every appearance: the canvas checks each one` : ""}.`,
          `Use only this theme's variables: ${theme.appearances[0].tokens.map((t) => `--${t.name}`).join(", ")}.`,
          ...(others.length ? [`The app has other themes (${others.map((t) => `"${t.name}" on \`${t.scope}\``).join(", ")}). Never use their colours or variables here, and do not change their definitions.`] : []),
          "If a value the design needs has no variable, keep the closest variable and say so in your reply; do not add hex colours.",
        ]
      : []),
    "",
    ...(o.instruction ? ["What the reviewer wants (this comes first):", o.instruction, ""] : []),
    o.attempt > 1 ? `Attempt ${o.attempt}: the canvas re-checked your previous draft and these problems are STILL failing. Fix them without undoing the rest:` : "Problems the canvas found:",
    ...o.findings.map((f) => `- ${f}`),
    ...(o.manual.length ? ["", "The reviewer adjusted these elements by hand on the canvas. Keep their choices and write them into the CSS (variables where a value is a theme colour):", ...o.manual.map(editLine)] : []),
    "",
    ...policyBrief(readPolicies(p.id, theme?.id), "css"),
    "",
    `The fix is a draft: copies of the app's files are in ${o.draft}, at the same paths as in the repo (for example ${path.join(o.draft, p.page?.files[0] ?? "web/styles.css")}). Edit those copies only. Never edit the repo itself and do not create other files.`,
    "Change only what this component needs and leave every other line exactly as it is: the copies are merged back into the repo as a patch, so unrelated edits become conflicts.",
    "Prefer fixing a style in the component's own rules over adding overrides elsewhere. Keep the app's code style. Do not add dependencies.",
    "Fix accessibility to WCAG 2.2 AA (semantic controls and names, AA contrast in every appearance, targets of at least 24px, visible focus, state not by colour alone) and keep the app's look.",
    "When done, reply with one sentence summarising the fix.",
  ].join("\n")
}

/** The project's fix policy choices (src/projects/<id>/review/policies.json); defaults where none was chosen. */
function readPolicies(id: string, theme?: string): PolicyChoices {
  try {
    const all = (JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "review", "policies.json"), "utf8")) ?? {}) as PolicyChoices
    return forTheme(all, theme)
  } catch {
    return {}
  }
}

/** Why a draft's code cannot be used (it does not parse), or null. Every fix is checked before it is kept. */
async function parseError(code: string, file: string): Promise<string | null> {
  try {
    await transformWithOxc(code, file, { lang: "tsx" })
    return null
  } catch (e) {
    return String((e as Error).message ?? e).split("\n").slice(0, 4).join("\n")
  }
}

/* ───────────────────────── fix history (undo / redo) ───────────────────────── */

/**
 * Each fix (autofix, AI fix) records a version of the draft, starting from "Original" (no draft).
 * Undo and redo move between versions by rewriting the draft, or removing it to show the original.
 * Kept in .canvas/history/<project>/<entry>.json (git-ignored).
 */
type History = { versions: Array<{ label: string; at: string; code: string | null }>; index: number }
/** A page draft's scripts must still run: `node --check` on each changed script (a CSS mistake only drops a rule). */
async function pageParseError(p: LoadedProject, entry: string): Promise<string | null> {
  for (const c of await pageDraftChanges(p, entry)) {
    if (!/\.m?js$/.test(c.file)) continue
    const r = await run(process.execPath, ["--check", path.join(draftPath(p.id, entry), c.file)]).then(() => null, (e: { stderr?: string }) => String(e.stderr ?? "").trim().split("\n").slice(0, 6).join("\n"))
    if (r) return `${c.file}: ${r}`
  }
  return null
}

const historyFile = (id: string, entry: string) => path.join(stateDir, "history", id, `${entry}.json`)
function readHistory(id: string, entry: string): History | null {
  try {
    return JSON.parse(fs.readFileSync(historyFile(id, entry), "utf8"))
  } catch {
    return null
  }
}
function writeHistory(id: string, entry: string, h: History) {
  fs.mkdirSync(path.dirname(historyFile(id, entry)), { recursive: true })
  fs.writeFileSync(historyFile(id, entry), JSON.stringify(h))
}
const draftNow = readDraft
/** Call before a fix writes the draft: starts the history with the state before it. */
function beforeFix(id: string, entry: string) {
  if (readHistory(id, entry)) return
  const code = draftNow(id, entry)
  writeHistory(id, entry, { versions: [{ label: code === null ? "Original" : "Before", at: new Date().toISOString(), code }], index: 0 })
}
/** Call after a fix wrote the draft: records it as the newest version (dropping anything you had undone). */
function afterFix(id: string, entry: string, label: string) {
  const h = readHistory(id, entry) ?? { versions: [{ label: "Original", at: new Date().toISOString(), code: null }], index: 0 }
  const code = draftNow(id, entry)
  if (h.versions[h.index]?.code === code) return
  h.versions = [...h.versions.slice(0, h.index + 1), { label, at: new Date().toISOString(), code }]
  h.index = h.versions.length - 1
  writeHistory(id, entry, h)
}
/** The history, or for a fix made before history existed: Original → that fix, so it can still be undone. */
function historyOf(id: string, entry: string): History | null {
  const h = readHistory(id, entry)
  if (h) return h
  const code = draftNow(id, entry)
  return code === null ? null : { versions: [{ label: "Original", at: "", code: null }, { label: "Current fix", at: new Date().toISOString(), code }], index: 1 }
}
function moveHistory(id: string, entry: string, to: number): History | null {
  const h = historyOf(id, entry)
  if (!h || to < 0 || to >= h.versions.length) return h
  h.index = to
  writeDraft(id, entry, h.versions[to].code)
  writeHistory(id, entry, h)
  return h
}

/* ───────────────────────── manual edits ───────────────────────── */

/** Manual edits: style overrides per element, drafts/<entry>.manual.json, applied live in the fix frames. */
const manualPath = (id: string, entry: string) => path.join(root, "src/projects", id, "drafts", `${entry}.manual.json`)
function readManual(id: string, entry: string): ManualEdit[] {
  try {
    return JSON.parse(fs.readFileSync(manualPath(id, entry), "utf8"))
  } catch {
    return []
  }
}

/* ───────────────────────── applying to the repo ───────────────────────── */

/** Fixes applied to a repo branch: .canvas/applied/<project>.json (git-ignored), keyed by draft key. */
export type RepoChecks = { ok: boolean; ran: string[]; output?: string }
export type Pushed = { at: string; remote: string; sha: string; pr?: string; note?: string }
export type AppliedRecord = {
  entry: string
  /** Whether Claude wrote the change (false: the approved fix was written in as it is). */
  ai?: boolean
  /** The branch it was sent on was pushed (Send to repo): where, at which commit, and its pull request when one was opened. */
  pushed?: Pushed
  /** The canvas entry id (decisions are keyed by it). */
  id?: string
  title?: string
  kind?: ApplyKind
  branch: string
  sha: string
  worktree: string
  at: string
  files: string[]
  state: "running" | "done" | "error"
  summary?: string
  error?: string
  /** The repo's own checks (typecheck, lint) on the branch. */
  checks?: RepoChecks
  /** Merged into main and rescanned: the draft was retired. */
  retired?: string
  removes?: boolean
  /** What was sent for it. */
  request?: SendItem
}
/**
 * What Apply asks of the repo:
 * - fix: make the component match the approved draft
 * - new: add the drafted component to the library
 * - brief: follow written instructions (remove a component, merge duplicates, consolidate buttons, move a helper into the library)
 */
export type ApplyKind = "fix" | "new" | "brief"
type ApplyRequest = { project: string; entry: string; id?: string; title?: string; where?: string; note?: string; kind: ApplyKind; brief?: string; /** It deletes the component: once merged there is nothing left to check. */ removes?: boolean; /** changes written in without AI (server/ops.ts): when given, they are the whole change */ ops?: Op[] }
/** One change in a send: what Apply asked before, or only the Edit tab's changes (edits), or a fix with them on top. */
type SendItem = Omit<ApplyRequest, "kind"> & { kind: ApplyKind | "edits"; /** the Edit tab's changes go too (read from drafts/<entry>.manual.json) */ edits?: boolean }
/** A send, as the canvas shows it: the branch, each change and how it went, the checks, the push and its pull request. */
export type SendRecord = {
  id: string
  branch: string
  title: string
  at: string
  state: "running" | "done" | "error"
  /** what it is doing now, while it runs */
  step?: string
  worktree: string
  items: Array<{ entry: string; title: string; /** in a few words, for the overview and the pull request */ what: string; state: "waiting" | "writing" | "done" | "skipped"; ai?: boolean; files?: string[]; sha?: string; summary?: string; error?: string }>
  sha?: string
  files?: string[]
  checks?: RepoChecks
  /** Claude fixed what the checks reported, in a commit of its own */
  repaired?: boolean
  pushed?: Pushed
  note?: string
  error?: string
}

/** Changes waiting for Send to repo that are not a drafted fix (instructions, decisions, plans): .canvas/outbox/<project>.json. */
const outboxFile = (id: string) => path.join(stateDir, "outbox", `${id}.json`)
function readOutbox(id: string): Record<string, ApplyRequest & { at: string }> {
  try {
    return JSON.parse(fs.readFileSync(outboxFile(id), "utf8"))
  } catch {
    return {}
  }
}
function writeOutbox(id: string, box: Record<string, ApplyRequest & { at: string }>) {
  fs.mkdirSync(path.dirname(outboxFile(id)), { recursive: true })
  fs.writeFileSync(outboxFile(id), JSON.stringify(box, null, 2))
}

/** Why a change cannot go to the repo as it is asked, or null: the server's own limits on what the canvas may change. */
function itemProblem(p: LoadedProject, body: SendItem | ApplyRequest): string | null {
  const draft = fs.existsSync(draftPath(p.id, body.entry))
  if ((body.kind === "fix" || body.kind === "new") && !draft) return "there is no fix to send: draft one on the canvas first (Autofix or AI fix)."
  if ((body.kind === "edits" || ("edits" in body && body.edits)) && !readManual(p.id, body.entry).length) return "it has no visual edits any more."
  const ops = Array.isArray(body.ops) ? body.ops : []
  if (body.kind === "brief" && !body.brief?.trim() && !ops.length) return "the decision has no instructions."
  // a removal may only take what the scan found unused
  if (ops.some((o) => o.op === "remove" && o.path !== (readScan(p.id) as { unusedKit?: { dir?: string } }).unusedKit?.dir)) return "only the files the scan found unused can be removed this way."
  // a swap may only change what the scan found off the theme, into what it found the theme calls it (or a colour chosen)
  const drift = ((readScan(p.id) as { themeDrift?: Array<{ items?: Array<{ value: string; files: string[] }> }> }).themeDrift ?? []).flatMap((n) => n.items ?? [])
  if (ops.some((o) => o.op === "swap-classes" && o.swaps.some((w) => !drift.some((d) => d.value === w.from && d.files.includes(o.file)) || !/^[a-z]+(?:-[\w-]+)+(?:\/\d+)?$/.test(w.to)))) return "only what the scan found off the theme can be aligned this way. Rescan, then try again."
  if (ops.some((o) => o.op === "add-token" && o.file !== p.css)) return "a colour can only be added to the app's stylesheet."
  // a merge may only join two values the scan found on that component
  const lib = (readScan(p.id) as { libraryButtons?: Array<{ name: string; file: string; props?: Record<string, Record<string, unknown>> }> }).libraryButtons ?? []
  if (ops.some((o) => o.op === "merge-variant" && !lib.some((b) => b.name === o.component && b.file === o.file && !!b.props?.[o.prop]?.[o.from] && !!b.props?.[o.prop]?.[o.into] && o.from !== o.into && (o.classes === undefined || /^[\w:/.\-[\]#()%! ]*$/.test(o.classes)))))
    return "only two values the scan found on that component can be merged this way. Rescan, then try again."
  return null
}

/** A pull request's state on GitHub (OPEN, MERGED, CLOSED), asked at most once a minute. */
const prStates = new Map<string, { at: number; state: Promise<string> }>()
function prState(url: string): Promise<string> {
  const known = prStates.get(url)
  if (known && Date.now() - known.at < 60_000) return known.state
  const state = run("gh", ["pr", "view", url, "--json", "state", "-q", ".state"], { timeout: 20_000 }).then((o) => o.stdout.trim(), () => "")
  prStates.set(url, { at: Date.now(), state })
  return state
}
const appliedFile = (id: string) => path.join(stateDir, "applied", `${id}.json`)
function readApplied(id: string): Record<string, AppliedRecord> {
  try {
    return JSON.parse(fs.readFileSync(appliedFile(id), "utf8"))
  } catch {
    return {}
  }
}
function writeApplied(id: string, records: Record<string, AppliedRecord>) {
  fs.mkdirSync(path.dirname(appliedFile(id)), { recursive: true })
  fs.writeFileSync(appliedFile(id), JSON.stringify(records, null, 2))
}

/* ───────────────────────── watcher ───────────────────────── */

export type RepoStatus = {
  branch: string
  watch: string
  local: string
  remote: string | null
  dirty: boolean
  /** Remote main has commits the local clone could not fast-forward to (local changes or another branch). */
  behind: boolean
  lastCheck: string
  lastPull?: { from: string; to: string; at: string; subjects: string[] }
  error?: string
  /** The repo declares packages and none are installed: previews cannot load its code. `install` is the command to run there. */
  packages?: { missing: true; install: string }
}

/** Whether the repo's own packages are installed (a fresh clone has none), and how to install them. */
function packagesOfRepo(p: LoadedProject): RepoStatus["packages"] {
  const dirs = [...new Set([path.join(p.abs, (p as { appDir?: string }).appDir ?? ""), p.abs])]
  const declares = dirs.some((d) => {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(d, "package.json"), "utf8"))
      return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length > 0
    } catch {
      return false
    }
  })
  if (!declares || dirs.some((d) => fs.existsSync(path.join(d, "node_modules")))) return undefined
  const has = (f: string) => fs.existsSync(path.join(p.abs, f))
  return { missing: true, install: has("pnpm-lock.yaml") ? "pnpm install" : has("yarn.lock") ? "yarn install" : has("bun.lockb") || has("bun.lock") ? "bun install" : "npm install" }
}

const git = async (cwd: string, ...args: string[]) => (await run("git", args, { cwd, timeout: 30_000 })).stdout.trim()

function readBody(req: import("node:http").IncomingMessage): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    let data = ""
    req.on("data", (c) => (data += c))
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {})
      } catch (e) {
        reject(e)
      }
    })
  })
}

/** One git setup at a time per repo (worktrees and branches share the repo's config and index locks). */
const locks = new Map<string, Promise<unknown>>()
function repoLock<T>(repo: string, fn: () => Promise<T>): Promise<T> {
  const next = (locks.get(repo) ?? Promise.resolve()).then(fn, fn)
  locks.set(repo, next.catch(() => {}))
  return next
}

/** The dev server that is running now: a job started before an in-process restart reports through the new one. */
const live = (server: ViteDevServer) => (globalThis as { __canvasServer?: ViteDevServer }).__canvasServer ?? server

export function canvasApi(projects: LoadedProject[]): Plugin {
  const status: Record<string, RepoStatus> = {}
  const scanning = new Set<string>()
  // AI fix jobs are kept on disk: a dev server restart (editing its config, say) kills the Claude process, and the
  // canvas must say so instead of waiting for a result that will never come. The same goes for Send to repo.
  const jobsFile = path.join(stateDir, "jobs.json")
  const interrupted = "The dev server restarted while this was running, so it stopped. Run it again."
  // Vite restarts the server inside the same process (config edits), and Claude keeps running through that: the
  // jobs live on globalThis so the new server still knows them. Only a new process means they were stopped.
  const g = globalThis as { __canvasJobs?: Record<string, AutofixJob>; __canvasStarted?: boolean }
  const freshProcess = !g.__canvasStarted
  g.__canvasStarted = true
  const jobs: Record<string, AutofixJob> = (g.__canvasJobs ??= (() => {
    try {
      const saved = JSON.parse(fs.readFileSync(jobsFile, "utf8")) as Record<string, AutofixJob>
      for (const j of Object.values(saved)) if (j.state === "running") Object.assign(j, { state: "error", endedAt: new Date().toISOString(), error: interrupted })
      return saved
    } catch {
      return {}
    }
  })())
  const saveJobs = () => {
    fs.mkdirSync(stateDir, { recursive: true })
    fs.writeFileSync(jobsFile, JSON.stringify(jobs, null, 2))
  }
  saveJobs()
  for (const p of freshProcess ? projects : []) {
    const recs = readApplied(p.id)
    const stuck = Object.values(recs).filter((r) => r.state === "running")
    for (const r of stuck) Object.assign(r, { state: "error", error: interrupted })
    if (stuck.length) writeApplied(p.id, recs)
  }

  const scan = (id: string) => run(process.execPath, [path.join(root, "scripts/scan-project.mjs"), id], { cwd: root, timeout: 60_000 })
  const scannedCommit = (id: string) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "scan.json"), "utf8")).commit as string
    } catch {
      return ""
    }
  }

  async function check(server: ViteDevServer, p: LoadedProject) {
    // a project removed while the server runs: never fetch or rescan it back into existence
    if (!fs.existsSync(path.join(root, "src/projects", p.id, "config.json"))) return
    const watch = p.watch?.branch ?? "main"
    try {
      const branch = await git(p.abs, "rev-parse", "--abbrev-ref", "HEAD")
      await git(p.abs, "fetch", "--quiet", "origin", watch).catch((e) => {
        throw new Error(`fetch failed: ${String(e.message ?? e).split("\n")[0]}`)
      })
      const remote = await git(p.abs, "rev-parse", "--short", `origin/${watch}`)
      let local = await git(p.abs, "rev-parse", "--short", "HEAD")
      const dirty = (await git(p.abs, "status", "--porcelain", "--untracked-files=no")) !== ""
      let behind = false
      let pulled: RepoStatus["lastPull"]
      if (local !== remote) {
        const fastForward = await git(p.abs, "merge-base", "--is-ancestor", "HEAD", `origin/${watch}`).then(() => true, () => false)
        if (branch === watch && !dirty && fastForward) {
          const subjects = (await git(p.abs, "log", "--format=%s", `HEAD..origin/${watch}`)).split("\n").filter(Boolean)
          await git(p.abs, "merge", "--ff-only", "--quiet", `origin/${watch}`)
          pulled = { from: local, to: remote, at: new Date().toISOString(), subjects }
          local = remote
        } else behind = fastForward
      }
      status[p.id] = { branch, watch, local, remote, dirty, behind, lastCheck: new Date().toISOString(), lastPull: pulled ?? status[p.id]?.lastPull, packages: packagesOfRepo(p) }
      if (pulled) live(server).ws.send({ type: "custom", event: "canvas:pulled", data: { project: p.id, ...pulled } })
      // Rescan whenever the checked-out code differs from the last scan (a pull here, or a pull by hand).
      const short = local.slice(0, 7)
      if (!scannedCommit(p.id).startsWith(short) && !scanning.has(p.id)) {
        scanning.add(p.id)
        live(server).ws.send({ type: "custom", event: "canvas:scanning", data: { project: p.id } })
        try {
          await scan(p.id)
        } finally {
          scanning.delete(p.id)
        }
      }
      // fixes main now has, and the canvas has rescanned: retire their drafts
      await appliedList(server, p)
    } catch (e) {
      status[p.id] = { ...(status[p.id] ?? { branch: "?", watch, local: "?", remote: null, dirty: false, behind: false }), lastCheck: new Date().toISOString(), error: String((e as Error).message ?? e), packages: packagesOfRepo(p) }
    }
    live(server).ws.send({ type: "custom", event: "canvas:status", data: status })
  }

  /* ── applying to the repo ── */

  const projectConfig = (p: LoadedProject) =>
    JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { library?: string[]; checks?: Array<{ name: string; run: string[]; cwd?: string }>; checkLinks?: string[] }

  /**
   * The repo's own checks on a branch, from config.checks (e.g. TypeScript, ESLint on the changed files).
   * The worktree borrows the clone's node_modules; without them the checks cannot run, and the record says so.
   */
  async function repoChecks(p: LoadedProject, worktree: string, files: string[]): Promise<RepoChecks> {
    const checks = projectConfig(p).checks ?? []
    if (!checks.length) return { ok: true, ran: [], output: "This project lists no checks in its config.json." }
    // what the checks run with, borrowed from the clone: its node_modules, or e.g. a Python .venv (config.checkLinks)
    const links = (projectConfig(p).checkLinks ?? ["node_modules"]).filter((dep) => fs.existsSync(path.join(p.abs, dep)))
    if (!links.length) return { ok: false, ran: [], output: `Cannot run the repo's checks: ${p.repo} has none of ${(projectConfig(p).checkLinks ?? ["node_modules"]).join(", ")}. Install its dependencies once.` }
    for (const dep of links) {
      const link = path.join(worktree, dep)
      if (!fs.existsSync(link)) fs.symlinkSync(path.join(p.abs, dep), link)
    }
    const code = files.filter((f) => /\.(tsx?|jsx?)$/.test(f) && fs.existsSync(path.join(worktree, f)))
    const ran: string[] = []
    const out: string[] = []
    let ok = true
    for (const c of checks) {
      // a monorepo app's checks run in its folder, on its files
      const mine = c.cwd ? code.filter((f) => f.startsWith(c.cwd + "/")).map((f) => path.relative(c.cwd!, f)) : code
      const args = c.run.flatMap((a) => (a === "{files}" ? mine : [a]))
      if (c.run.includes("{files}") && !mine.length) continue
      ran.push(c.name)
      try {
        await run(args[0], args.slice(1), { cwd: path.join(worktree, c.cwd ?? ""), timeout: 180_000, maxBuffer: 10 * 1024 * 1024 })
      } catch (e) {
        ok = false
        const err = e as { stdout?: string; stderr?: string; message: string }
        out.push(`${c.name} failed:\n${(err.stdout || err.stderr || err.message).trim().slice(0, 3000)}`)
      }
    }
    return { ok, ran, output: out.join("\n\n") || undefined }
  }

  /**
   * Did the branch get what was approved? Every class the approved component uses must be in the changed files.
   * TypeScript and lint cannot see a dropped or mistyped class ("h-11items-center"); this can.
   */
  function matchesDraft(draft: string, worktree: string, files: string[]): { ok: boolean; output?: string } {
    const source = fs.readFileSync(draft, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
    // only the components the fix replaces (its `parts`), not the demo the draft renders around them
    const names = (source.match(/export const parts\s*=\s*\{([^}]*)\}/)?.[1] ?? "").split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean)
    const blocks = names.map((n) => {
      const at = source.search(new RegExp(`^(?:export )?(?:function|const) ${n}\\b`, "m"))
      if (at < 0) return ""
      const rest = source.slice(at)
      const next = rest.slice(1).search(/^(?:export |function |const [A-Z]|type |interface )/m)
      return next < 0 ? rest : rest.slice(0, next + 1)
    })
    const code = blocks.join("\n") || source.split(/^export default function Draft/m)[0]
    const strings = [...code.matchAll(/className="([^"]+)"|["'`]([^"'`]*\b(?:bg|text|h|w|size|p[xy]?|m[xy]?|rounded|border|flex|grid|gap|items|justify)-[^"'`]*)["'`]/g)].map((m) => m[1] ?? m[2])
    const single = /^(flex|grid|block|inline|hidden|relative|absolute|fixed|sticky|uppercase|lowercase|truncate|underline|italic|border|rounded|shadow|transition|grow|shrink|contents|isolate|antialiased)$/
    const utility = (c: string) => /^[a-z!-][\w:/.\-[\]%#()!]*$/.test(c) && !c.includes("${") && (c.includes("-") || c.includes(":") || single.test(c))
    const wanted = [...new Set(strings.flatMap((x) => x.split(/\s+/)).filter(utility))]
    const text = files.filter((f) => fs.existsSync(path.join(worktree, f))).map((f) => fs.readFileSync(path.join(worktree, f), "utf8")).join("\n")
    const has = (c: string) => new RegExp(`(^|[\\s"'\`])${c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?=[\\s"'\`]|$)`, "m").test(text)
    const missing = wanted.filter((c) => !has(c))
    return missing.length
      ? { ok: false, output: `Matches the approved fix: failed. These classes are in the approved version but not in the branch (dropped, or mistyped): ${missing.slice(0, 30).join(" ")}` }
      : { ok: true }
  }

  function applyPrompt(p: LoadedProject, body: SendItem, branch: string, draft: string | null) {
    const library = projectConfig(p).library?.[0] ?? "the component library"
    const title = body.title ?? body.entry
    const lines = [`Apply an approved design change to this repository (a working copy on branch ${branch}).`]
    if (body.kind === "brief") lines.push(`The change for "${title}"${body.where ? ` (${body.where})` : ""}:`, body.brief ?? "")
    else {
      lines.push(`The approved version of "${title}" is in ${draft}. It was drafted in a separate canvas app: it imports this repo as "@repo/${p.id}/<path>", which here is just the repo path ("@/<path>" or a relative import).`)
      lines.push(
        body.kind === "fix" && body.where
          ? `The component lives at ${body.where.split(":")[0]} (line ${body.where.split(":")[1]}). Make it match the approved version exactly: every class, colour, size and behaviour in the draft is part of what was approved.`
          : `It is a new library component: add it to ${library}, exported under its name.`,
      )
      lines.push("Ignore the draft's default export and its `parts` export: they only exist for the canvas preview.")
    }
    lines.push(
      "Then update every place it is used so callers keep working with the new props and behaviour.",
      ...(body.note ? [`Note from the reviewer: ${body.note}`] : []),
      ...policyBrief(readPolicies(p.id)),
      "Change only what this requires. Follow the repo's code style. Do not add dependencies. Do not touch files unrelated to this change.",
      "To delete a file or folder, run `git rm -r <path>` (the only shell command available).",
      "Keep every existing export importable from where it is today: if a component moves (into the library, say), re-export it from its old file under the same name.",
      "When done, reply with one sentence listing what you changed.",
    )
    return lines.join("\n")
  }

  /**
   * The Edit tab's changes as an instruction: the element (its label and where it sits in the rendered component) and
   * what changed. They are CSS values and text measured on the canvas; turning them into the component's code takes
   * judgment (which class, which prop), so Claude writes them.
   */
  function editsPrompt(edits: ManualEdit[]) {
    return [
      "Visual changes the reviewer made on the canvas, element by element (the selector is the element's path in the rendered component, from its root; the values are CSS):",
      ...edits.map((e) => `${editLine(e)}  [${e.selector}]`),
      "Make the component's code produce exactly these values: use the repo's own classes and the theme's tokens where one has the value, and keep everything else as it is.",
    ].join("\n")
  }

  /**
   * Writes one change into a worktree, and says whether AI did it. What the canvas can write by itself is written in
   * as it is (changes it proved, a fix that only changes code its file already declares, a page's own files); the rest
   * (instructions, visual edits, a fix that adds an import) is Claude's, and needs the Claude Code CLI.
   */
  async function writeChange(p: LoadedProject, body: SendItem, bin: string | null, worktree: string, branch: string): Promise<{ summary: string; ai: boolean }> {
    const draft = body.kind === "fix" || body.kind === "new" ? (fs.existsSync(draftPath(p.id, body.entry)) ? draftPath(p.id, body.entry) : null) : null
    const edits = body.edits ? readManual(p.id, body.entry) : []
    const claude = async (prompt: string) => {
      if (!bin) throw new Error("needs AI, and the Claude Code CLI is not installed")
      const { stdout } = await loggedAi(p.id, "apply", `Write the change into the code: ${body.title ?? body.entry}`, () =>
        run(bin, ["-p", prompt, ...(draft ? ["--add-dir", path.dirname(draft)] : []), "--allowedTools", "Read", "Glob", "Grep", "Edit(**)", "Write(**)", "Bash(git rm:*)"], { cwd: worktree, timeout: 900_000, maxBuffer: 10 * 1024 * 1024 }),
      )
      return { summary: stdout.trim().split("\n").pop() ?? "", ai: true }
    }
    // two values of a prop become one: written in by the canvas; what it cannot read from the code goes to Claude
    const merge = body.ops?.find((o): o is MergeVariantOp => o.op === "merge-variant")
    if (merge) {
      let done: { summary: string; left: string[] }
      try {
        done = applyMergeVariant(merge, worktree, p.aliasRoot)
      } catch (e) {
        // not written the plain way (cva, a map of classes): Claude makes the same merge
        return claude(`Apply an approved design change to this repository (a working copy on branch ${branch}).\n${body.brief ?? ""}\n${(e as Error).message}. Make the merge by hand: remove the value "${merge.from}" of ${merge.component}'s ${merge.prop} prop from its definition and type${merge.classes !== undefined ? `, give "${merge.into}" exactly these classes: ${merge.classes}` : ""}, and change every use of "${merge.from}" to "${merge.into}". Change nothing else. When done, reply with one sentence listing what you changed.`)
      }
      if (!done.left.length) return { summary: `${done.summary} No AI was used.`, ai: false }
      if (!bin) return { summary: `${done.summary} ${done.left.length} use${done.left.length === 1 ? "" : "s"} with a computed value ${done.left.length === 1 ? "was" : "were"} left as ${done.left.length === 1 ? "it is" : "they are"} (the code does not say which value): ${done.left.join(", ")}. Check ${done.left.length === 1 ? "it" : "them"}. No AI was used.`, ai: false }
      const more = await claude(`${merge.component}'s ${merge.prop} value "${merge.from}" was merged into "${merge.into}" on this branch, and "${merge.from}" no longer exists. These uses compute the ${merge.prop} instead of naming it, so they could not be changed by rule: ${done.left.join(", ")}. Make each of them never produce "${merge.from}" (use "${merge.into}" where it did), and change nothing else. When done, reply with one sentence listing what you changed.`)
      return { summary: `${done.summary} ${more.summary}`, ai: true }
    }
    if (Array.isArray(body.ops) && body.ops.length) return { summary: applyRepoOps(body.ops, worktree, p.aliasRoot), ai: false }
    // only the Edit tab's changes: Claude makes the component's code match them
    if (body.kind === "edits") {
      if (!edits.length) throw new Error("its visual edits were discarded")
      return claude([`Apply an approved design change to this repository (a working copy on branch ${branch}).`, `The component "${body.title ?? body.entry}"${body.where ? ` lives at ${body.where.split(":")[0]} (line ${body.where.split(":")[1]})` : ""}.`, editsPrompt(edits), ...policyBrief(readPolicies(p.id)), "Change only what this requires. Follow the repo's code style. Do not add dependencies.", "When done, reply with one sentence listing what you changed."].join("\n"))
    }
    if (body.kind === "fix" && !draft) throw new Error("its drafted fix is gone")
    // a fix and visual edits on top: Claude writes both, so the edits are not lost
    if (edits.length) return claude(`${applyPrompt(p, body, branch, draft)}\n\nOn top of the approved version:\n${editsPrompt(edits)}`)
    if (isPage(p) && body.kind === "fix" && draft) {
      const merged = await applyPageDraft(p, body.entry, worktree)
      if (merged.conflicts.length) throw new Error(`it no longer merges cleanly into ${merged.conflicts.join(", ")}: main changed the same lines since it was drafted`)
      return { summary: `Merged the approved fix into ${merged.files.join(", ")}.`, ai: false }
    }
    const plan = body.kind === "fix" && draft ? directPlan(p, draft, worktree) : null
    if (plan && "edits" in plan) {
      applyDirect(plan, worktree)
      return { summary: `Wrote the approved fix into ${plan.file} as it is (${plan.names.join(", ")}).`, ai: false }
    }
    return claude(applyPrompt(p, body, branch, draft))
  }

  const sentFile = (id: string) => path.join(stateDir, "sent", `${id}.json`)
  function readSent(id: string): SendRecord[] {
    try {
      return JSON.parse(fs.readFileSync(sentFile(id), "utf8"))
    } catch {
      return []
    }
  }
  function saveSend(server: ViteDevServer, p: LoadedProject, rec: SendRecord) {
    const all = readSent(p.id).filter((r) => r.id !== rec.id)
    fs.mkdirSync(path.dirname(sentFile(p.id)), { recursive: true })
    fs.writeFileSync(sentFile(p.id), JSON.stringify([rec, ...all].slice(0, 30), null, 2))
    live(server).ws.send({ type: "custom", event: "canvas:send", data: { project: p.id } })
  }

  /**
   * Send to repo: the one place the canvas writes to the repo. Every change the reviewer ticked goes onto one new
   * branch (named by them) from the watched branch, one commit each, in a worktree of its own; the repo's checks run
   * once on the result; then the branch is pushed and its pull request opened, with an overview of what it carries.
   * A change that cannot be written is left out and said so; the others still go.
   */
  async function sendToRepo(server: ViteDevServer, p: LoadedProject, rec: SendRecord, items: SendItem[]) {
    const bin = findClaude()
    const watch = p.watch?.branch ?? "main"
    const notify = (patch: Partial<SendRecord> = {}) => (Object.assign(rec, patch), saveSend(server, p, rec))
    const mark = (entry: string, patch: Partial<AppliedRecord> | null) => {
      const recs = readApplied(p.id)
      if (patch) recs[entry] = { ...recs[entry], ...patch } as AppliedRecord
      else delete recs[entry]
      writeApplied(p.id, recs)
      live(server).ws.send({ type: "custom", event: "canvas:applied", data: { project: p.id, entry } })
    }
    const before = readApplied(p.id)
    for (const it of items) mark(it.entry, { entry: it.entry, id: it.id, title: it.title, kind: it.kind === "edits" ? "fix" : it.kind, removes: it.removes, request: it, branch: rec.branch, sha: "", worktree: rec.worktree, at: rec.at, files: [], state: "running", retired: undefined, error: undefined, pushed: undefined })
    try {
      notify({ step: `Making ${rec.branch} from ${watch}` })
      await git(p.abs, "fetch", "--quiet", "origin", watch)
      await repoLock(p.abs, async () => {
        fs.mkdirSync(path.dirname(rec.worktree), { recursive: true })
        await git(p.abs, "worktree", "add", "--quiet", "--no-track", "-b", rec.branch, rec.worktree, `origin/${watch}`)
      })
      const base = await git(rec.worktree, "rev-parse", "HEAD")
      for (const it of items) {
        const row = rec.items.find((r) => r.entry === it.entry)!
        notify({ step: `Writing ${it.title ?? it.entry}` })
        row.state = "writing"
        try {
          const done = await writeChange(p, it, bin, rec.worktree, rec.branch)
          await git(rec.worktree, "add", "-A")
          const files = (await git(rec.worktree, "diff", "--cached", "--name-only")).split("\n").filter(Boolean)
          if (!files.length) throw new Error(done.ai ? `Claude changed nothing. ${done.summary.slice(0, 200)}` : "it changed nothing: main already has it")
          const draft = it.kind === "fix" && !it.edits && fs.existsSync(draftPath(p.id, it.entry)) ? draftPath(p.id, it.entry) : null
          const fidelity = draft ? (isPage(p) ? await pageMatchesDraft(p, it.entry, rec.worktree) : matchesDraft(draft, rec.worktree, files)) : null
          await git(rec.worktree, "commit", "--quiet", "-m", `${it.title ?? it.entry}`, "-m", `Approved on the Fettle UI canvas.${it.note ? `\n\n${it.note}` : ""}`)
          const sha = await git(rec.worktree, "rev-parse", "--short", "HEAD")
          Object.assign(row, { state: "done", ai: done.ai, files, sha, summary: done.summary, error: fidelity && !fidelity.ok ? fidelity.output : undefined })
          mark(it.entry, { sha, files, state: "done", summary: done.summary, ai: done.ai })
        } catch (e) {
          // left out: the branch goes back to where it was before this change, and the next one is written
          await git(rec.worktree, "reset", "--quiet", "--hard", "HEAD").catch(() => {})
          await git(rec.worktree, "clean", "-fdq", "-e", "node_modules").catch(() => {})
          const err = e as { stderr?: string; message: string }
          Object.assign(row, { state: "skipped", error: String(err.stderr || err.message).trim().slice(0, 400) })
          // it never reached a branch: the component is as it was before this send
          mark(it.entry, before[it.entry] ?? null)
        }
        notify()
      }
      const files = (await git(rec.worktree, "diff", "--name-only", base, "HEAD")).split("\n").filter(Boolean)
      if (!files.length) {
        await repoLock(p.abs, async () => {
          await git(p.abs, "worktree", "remove", "--force", rec.worktree).catch(() => {})
          await git(p.abs, "branch", "-D", rec.branch).catch(() => {})
        })
        return notify({ state: "error", step: undefined, error: "None of the changes could be written, so no branch was made." })
      }
      notify({ step: "Running the repo's checks" })
      let checks = await repoChecks(p, rec.worktree, files)
      // what failed the fidelity check counts as a failing check too
      const off = rec.items.filter((r) => r.state === "done" && r.error)
      if (off.length) checks = { ok: false, ran: [...checks.ran, "Matches the approved fix"], output: [checks.output, ...off.map((r) => `${r.title}: ${r.error}`)].filter(Boolean).join("\n\n") }
      // Claude gets one go at what the checks report, but only on a branch it already wrote part of
      if (!checks.ok && checks.ran.length && bin && rec.items.some((r) => r.state === "done" && r.ai)) {
        notify({ step: "The checks fail: Claude is fixing what they report" })
        await loggedAi(p.id, "repair", `Fix the repo's checks on ${rec.branch}`, () =>
          run(bin, ["-p", `Changes were applied on this branch, and the repo's checks now fail. Fix the errors without undoing the changes, and change nothing else.\n\n${checks.output}`, "--allowedTools", "Read", "Glob", "Grep", "Edit(**)", "Write(**)"], { cwd: rec.worktree, timeout: 900_000, maxBuffer: 10 * 1024 * 1024 }),
        ).catch(() => null)
        await git(rec.worktree, "add", "-A")
        if ((await git(rec.worktree, "diff", "--cached", "--name-only")).trim()) {
          await git(rec.worktree, "commit", "--quiet", "-m", "Fix what the repo's checks reported", "-m", "Written by Claude Code from the checks' output.")
          rec.repaired = true
        }
        checks = await repoChecks(p, rec.worktree, (await git(rec.worktree, "diff", "--name-only", base, "HEAD")).split("\n").filter(Boolean))
      }
      const sha = await git(rec.worktree, "rev-parse", "--short", "HEAD")
      notify({ sha, files: (await git(rec.worktree, "diff", "--name-only", base, "HEAD")).split("\n").filter(Boolean), checks })
      for (const r of rec.items) if (r.state === "done") mark(r.entry, { checks })
      // the push and the pull request
      const remote = await git(p.abs, "remote", "get-url", "origin").catch(() => "")
      if (!remote) return notify({ state: "done", step: undefined, note: "The repo has no remote called origin: the branch is local only." })
      notify({ step: `Pushing to ${remote}` })
      await run("git", ["push", "-u", "origin", rec.branch], { cwd: rec.worktree, timeout: 120_000 })
      const pushed: Pushed = { at: new Date().toISOString(), remote, sha }
      const github = /github\.com[:/]/.test(remote)
      const gh = github && (await run("gh", ["--version"], { timeout: 10_000 }).then(() => true, () => false))
      if (gh) {
        notify({ step: "Opening the pull request" })
        const made = await run("gh", ["pr", "create", "--head", rec.branch, "--base", watch, "--title", rec.title, "--body", prBody(rec)], { cwd: rec.worktree, timeout: 60_000 }).then(
          (o) => o.stdout,
          (e: { stderr?: string; message: string }) => String(e.stderr || e.message),
        )
        const link = /https:\/\/github\.com\/\S+\/pull\/\d+/.exec(made)?.[0]
        if (link) pushed.pr = link
        else pushed.note = `Pushed, but no pull request was opened: ${made.trim().split("\n").pop()?.slice(0, 200)}`
      } else pushed.note = github ? "Pushed. The GitHub CLI (gh) is not installed, so open the pull request on GitHub." : "Pushed. Open the pull request where the repo is hosted."
      for (const r of rec.items) if (r.state === "done") mark(r.entry, { pushed })
      notify({ state: "done", step: undefined, pushed })
    } catch (e) {
      const err = e as { stderr?: string; message: string }
      for (const r of rec.items) if (r.state === "waiting" || r.state === "writing") (r.state = "skipped"), mark(r.entry, before[r.entry] ?? null)
      notify({ state: "error", step: undefined, error: String(err.stderr || err.message).trim().split("\n").slice(-3).join(" ").slice(0, 500) })
    }
  }

  /** The pull request's description: what it carries, in a line each, and what the checks said. */
  function prBody(rec: SendRecord) {
    const done = rec.items.filter((r) => r.state === "done")
    const left = rec.items.filter((r) => r.state !== "done")
    return [
      `Sent from the Fettle UI canvas: ${done.length} change${done.length === 1 ? "" : "s"}, each approved there and in its own commit.`,
      "",
      ...done.map((r) => `- **${r.title}**: ${r.what}${r.ai ? " _(written by Claude Code)_" : ""}`),
      ...(left.length ? ["", "Not included (could not be written):", ...left.map((r) => `- ${r.title}: ${r.error ?? "skipped"}`)] : []),
      "",
      rec.checks ? (rec.checks.ok ? `Repo checks pass${rec.checks.ran.length ? `: ${rec.checks.ran.join(", ")}` : ""}.` : `Repo checks fail on this branch:\n\n\`\`\`\n${(rec.checks.output ?? "").slice(0, 3000)}\n\`\`\``) : "",
      ...(rec.repaired ? ["", "The last commit was written by Claude Code to fix what the checks reported."] : []),
    ].join("\n")
  }

  /** Each branch with whether main has it (merged) and whether the canvas has rescanned since (scanned). */
  /** "Is commit a in commit b?" never changes for the same two commits: asked of git once, then remembered. */
  const ancestry = new Map<string, Promise<boolean>>()
  async function appliedList(server: ViteDevServer, p: LoadedProject) {
    // the watched branch as a commit, so the answers can be remembered (one git call per list, not two per branch)
    const watchRef = (await git(p.abs, "rev-parse", "--verify", "--quiet", `origin/${p.watch?.branch ?? "main"}`).then((o) => String(o).trim(), () => "")) || `origin/${p.watch?.branch ?? "main"}`
    const scanned = scannedCommit(p.id)
    const ancestor = (sha: string, of: string) => {
      const k = `${p.abs}|${sha}|${of}`
      if (!/^[0-9a-f]{7,40}$/.test(of)) return git(p.abs, "merge-base", "--is-ancestor", sha, of).then(() => true, () => false)
      if (!ancestry.has(k)) ancestry.set(k, git(p.abs, "merge-base", "--is-ancestor", sha, of).then(() => true, () => false))
      return ancestry.get(k)!
    }
    const list = await Promise.all(
      Object.values(readApplied(p.id)).map(async (r) => {
        const merged = r.state === "done" && !!r.sha && (await ancestor(r.sha, watchRef))
        return { ...r, merged, scanned: merged && !!scanned && (await ancestor(r.sha, scanned)) }
      }),
    )
    for (const r of list) if (r.merged && r.scanned && !r.retired) retire(server, p, r)
    return list
  }

  /**
   * A fix that main now has is done: its draft and manual edits leave the canvas (kept in the state folder), so the
   * component shows main's code again, and its approval is cleared so a later fix starts a new round.
   */
  function retire(server: ViteDevServer, p: LoadedProject, r: AppliedRecord) {
    const dir = path.join(stateDir, "retired", p.id)
    fs.mkdirSync(dir, { recursive: true })
    for (const f of [draftPath(p.id, r.entry), manualPath(p.id, r.entry)])
      if (fs.existsSync(f)) {
        const ext = path.basename(f).match(/(\.manual)?\.(tsx|json)$/)?.[0] ?? ""
        const to = path.join(dir, `${path.basename(f).slice(0, path.basename(f).length - ext.length)}-${r.sha}${ext}`)
        fs.rmSync(to, { recursive: true, force: true })
        fs.renameSync(f, to)
      }
    fs.rmSync(historyFile(p.id, r.entry), { force: true })
    const decisions = path.join(root, "src/projects", p.id, "review", "decisions.json")
    if (r.id && fs.existsSync(decisions)) {
      const map = JSON.parse(fs.readFileSync(decisions, "utf8"))
      if (map[r.id]) {
        delete map[r.id]
        fs.writeFileSync(decisions, JSON.stringify(map, null, 2) + "\n")
        live(server).ws.send({ type: "custom", event: "canvas:store", data: { project: p.id, key: "decisions" } })
      }
    }
    const recs = readApplied(p.id)
    if (recs[r.entry]) recs[r.entry].retired = new Date().toISOString()
    writeApplied(p.id, recs)
    live(server).ws.send({ type: "custom", event: "canvas:retired", data: { project: p.id, entry: r.entry } })
  }

  return {
    name: "canvas-api",
    apply: "serve",
    configureServer(server) {
      ;(globalThis as { __canvasServer?: ViteDevServer }).__canvasServer = server
      // Tailwind only generates classes it has seen. When a draft appears or changes (autofix, AI fix,
      // you in an editor), reload the project's preview CSS so its new classes exist in the frames.
      server.watcher.on("all", (_event, file) => {
        // a page project's draft is files, not a module: tell the frames that show it to reload
        const pg = file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]drafts[\\/]([\w-]+)[\\/]/)
        if (pg && pageProjects.has(pg[1])) {
          clearTimeout(pageReload.get(pg[2]))
          pageReload.set(pg[2], setTimeout(() => live(server).ws.send({ type: "custom", event: "canvas:page-draft", data: { project: pg[1], entry: pg[2] } }), 250))
        }
      })
      const pageReload = new Map<string, ReturnType<typeof setTimeout>>()
      server.watcher.on("all", (event, file) => {
        const m = file.match(/src[\\/]projects[\\/]([\w-]+)[\\/]drafts[\\/][^\\/]+\.tsx$/)
        if (!m || event === "unlinkDir" || event === "addDir") return
        const css = path.join(root, "src/projects", m[1], "preview.css")
        for (const mod of server.moduleGraph.getModulesByFile(css) ?? []) server.reloadModule(mod)
      })
      const checkAll = () => Promise.all(projects.map((p) => check(server, p)))
      const first = setTimeout(checkAll, 1500)
      const timers = projects.map((p) => setInterval(() => check(server, p), (p.watch?.intervalSec ?? 30) * 1000))
      server.httpServer?.on("close", () => {
        clearTimeout(first)
        timers.forEach(clearInterval)
      })

      server.middlewares.use("/__canvas", async (req, res) => {
        const send = (code: number, body: unknown) => {
          res.statusCode = code
          res.setHeader("Content-Type", "application/json")
          res.end(JSON.stringify(body))
        }
        try {
          const url = new URL(req.url ?? "/", "http://x")
          // a page project's own files and API, for its frames (server/page-draft.ts)
          const pageRoute = url.pathname.match(/^\/(page|page-api)\/([\w-]+)\/(.*)$/)
          if (pageRoute) {
            const pp = pageProjects.get(pageRoute[2])
            if (!pp) return send(404, { error: "not a page project" })
            return await servePage(pp, pageRoute[1] === "page" ? "file" : "api", pageRoute[3], url.searchParams, req, res)
          }
          if (url.pathname === "/status") return send(200, status)
          if (url.pathname === "/ai") {
            // whether AI is available here, and what it did for a project (newest first)
            const id = url.searchParams.get("project") ?? ""
            const file = /^[\w-]+$/.test(id) ? path.join(stateDir, "ai-log", `${id}.jsonl`) : ""
            const calls = file && fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as AiCall).reverse().slice(0, 200) : []
            return send(200, { available: !!findClaude(), calls })
          }
          if (url.pathname === "/reload" && req.method === "POST") {
            // a project was added (onboarding): restart so the dev server loads its repo
            send(202, { ok: true })
            setTimeout(() => void live(server).restart(), 100)
            return
          }
          if (url.pathname === "/onboard") {
            // Add a project from a repo link: scripts/onboard/onboard.mjs runs on its own (it survives the restart it asks
            // for), writing its progress to <state>/onboard/<id>.json
            const dir = path.join(stateDir, "onboard")
            if (req.method === "GET") {
              const id = url.searchParams.get("id")
              const f = id && path.join(dir, `${id}.json`)
              return send(200, f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null)
            }
            if (req.method === "POST") {
              const body = await readBody(req)
              const link = String(body.url ?? "").trim()
              if (!/^(https:\/\/|git@|\/)[\w@:./~-]+$/.test(link)) return send(400, { error: "Give a git link (https://… or git@…) or a folder path." })
              let id = (body.id || path.basename(link).replace(/\.git$/, "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
              if (fs.existsSync(path.join(root, "src/projects", id, "config.json"))) return send(409, { error: `A project called “${id}” exists already.`, id })
              if (typeof body.app === "string" && !body.id) {
                // the second run for a monorepo's app gets its own id: <repo>-<app>
                const withApp = `${id}-${path.basename(body.app)}`.toLowerCase().replace(/[^a-z0-9]+/g, "-")
                if (fs.existsSync(path.join(root, "src/projects", withApp, "config.json"))) return send(409, { error: `A project called “${withApp}” exists already.`, id: withApp })
                body.id = withApp
                id = withApp
              }
              const origin = `http://localhost:${server.config.server.port ?? 5173}`
              const { spawn } = await import("node:child_process")
              const app = typeof body.app === "string" && /^[\w./-]+$/.test(body.app) ? ["--app", body.app] : []
              // AI (sample content and flows) only when the person chose it: without, both come from the code
              const noAi = (body.ai as unknown) === false ? ["--no-ai"] : []
              const child = spawn(process.execPath, [path.join(root, "scripts/onboard/onboard.mjs"), link, "--id", id, "--server", origin, ...app, ...noAi, ...(process.env.CANVAS_ONBOARD_INTO ? ["--into", process.env.CANVAS_ONBOARD_INTO] : [])], { cwd: root, detached: true, stdio: "ignore", env: process.env })
              child.unref()
              fs.mkdirSync(dir, { recursive: true })
              fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ source: link, id, state: "running", steps: [], notes: [], log: [] }))
              return send(202, { id })
            }
          }
          if (url.pathname === "/autofix") {
            if (req.method === "GET") {
              const job = jobs[`${url.searchParams.get("project")}/${url.searchParams.get("entry")}`]
              return send(200, { cli: !!findClaude(), job: job ?? null })
            }
            const body = (await readBody(req)) as unknown as { project: string; entry: string; title?: string; where?: string; findings?: string[]; instruction?: string; options?: boolean; attempt?: number; proposal?: string }
            const p = projects.find((x) => x.id === body.project)
            if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
            const bin = findClaude()
            if (!bin) return send(501, { error: "claude-cli-missing" })
            const jobKey = `${p.id}/${body.entry}`
            if (jobs[jobKey]?.state === "running") return send(409, { error: "already running" })
            const draft = draftPath(p.id, body.entry)
            // the Edit tab's changes are visual: an AI fix neither takes them into the code nor removes them
            const manual: ManualEdit[] = []
            const o = { entry: body.entry, title: body.title ?? body.entry, where: body.where, findings: body.findings ?? [], draft, hasDraft: fs.existsSync(draft), instruction: body.instruction, options: !!body.options, manual, attempt: body.attempt ?? 1, proposal: body.proposal }
            const prompt = isPage(p) ? pagePrompt(p, o) : autofixPrompt(p, o)
            fs.mkdirSync(path.dirname(draft), { recursive: true })
            beforeFix(p.id, body.entry)
            const existed = fs.existsSync(draft)
            const before = existed ? fs.statSync(draft).mtimeMs : 0
            // a page project's draft is a folder of the app's files: Claude edits the copies
            const page = isPage(p)
            const hashBefore = page && existed ? await pageDraftHash(p, body.entry) : ""
            if (page && !existed) await createPageDraft(p, body.entry)
            jobs[jobKey] = { state: "running", startedAt: new Date().toISOString() }
            const notify = () => (saveJobs(), live(server).ws.send({ type: "custom", event: "canvas:autofix", data: { project: p.id, entry: body.entry, job: jobs[jobKey] } }))
            notify()
            // Headless Claude Code: may read anything, may only edit this project's drafts, never runs commands.
            loggedAi(p.id, "fix", `AI fix: ${body.title ?? body.entry}`, () => run(bin, ["-p", prompt, "--add-dir", p.abs, "--allowedTools", "Read", "Glob", "Grep", `Edit(src/projects/${p.id}/drafts/**)`, "--disallowedTools", "Bash"], { cwd: root, timeout: 600_000, maxBuffer: 10 * 1024 * 1024 }))
              .then(async ({ stdout }) => {
                let wrote = page ? (await pageDraftHash(p, body.entry)) !== hashBefore && (await pageDraftHash(p, body.entry)) !== "" : fs.existsSync(draft) && fs.statSync(draft).mtimeMs > before
                // a page draft that changes nothing is no draft (the copies were only made for Claude to edit)
                if (page && !existed && !wrote) fs.rmSync(draft, { recursive: true, force: true })
                const broken = wrote ? (page ? await pageParseError(p, body.entry) : await parseError(fs.readFileSync(draft, "utf8"), draft)) : null
                if (broken) {
                  // never keep a draft that cannot run: back to the version before this fix
                  const h = historyOf(p.id, body.entry)
                  if (h) moveHistory(p.id, body.entry, h.index)
                  else fs.rmSync(draft, { recursive: true, force: true })
                  wrote = false
                  jobs[jobKey] = { ...jobs[jobKey], state: "error", endedAt: new Date().toISOString(), error: `Claude's draft does not parse, so it was not kept:\n${broken}` }
                  return
                }
                const reply = stdout.trim()
                const endedAt = new Date().toISOString()
                // Improving an existing draft can rightly end with "nothing to change"; only a missing draft is a failure.
                // Claude wrote the manual edits into the code, so the canvas overlay is no longer needed.
                if (wrote && manual.length) fs.rmSync(manualPath(p.id, body.entry), { force: true })
                if (wrote) {
                  afterFix(p.id, body.entry, body.attempt && body.attempt > 1 ? `AI fix (attempt ${body.attempt})` : "AI fix")
                  live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
                }
                const baked = manual.length ? ` (Your ${manual.length} manual edit${manual.length > 1 ? "s are" : " is"} now in the code.)` : ""
                jobs[jobKey] = wrote
                  ? { ...jobs[jobKey], state: "done", endedAt, summary: reply + baked }
                  : existed
                    ? { ...jobs[jobKey], state: "done", endedAt, summary: `No changes made. ${reply}` }
                    : { ...jobs[jobKey], state: "error", endedAt, error: reply.slice(0, 600) || "Claude finished without writing the draft." }
              })
              .catch((e) => (jobs[jobKey] = { ...jobs[jobKey], state: "error", endedAt: new Date().toISOString(), error: String(e.stderr || e.message).slice(-400) }))
              .finally(notify)
            return send(202, jobs[jobKey])
          }
          if (url.pathname === "/flow-review") {
            // AI review of the flows' logic (Map and User flows): suggestions only, labelled as AI, saved per project
            const id = url.searchParams.get("project") ?? ""
            const file = (pid: string) => path.join(stateDir, "flow-review", `${pid}.json`)
            if (req.method === "GET") {
              if (!/^[\w-]+$/.test(id)) return send(400, { error: "unknown project" })
              return send(200, { available: !!findClaude(), review: fs.existsSync(file(id)) ? JSON.parse(fs.readFileSync(file(id), "utf8")) : null })
            }
            const body = (await readBody(req)) as unknown as { project: string; context: string }
            const p = projects.find((x) => x.id === body.project)
            if (!p || typeof body.context !== "string") return send(400, { error: "unknown project" })
            const bin = findClaude()
            if (!bin) return send(501, { error: "claude-cli-missing" })
            const prompt = flowReviewPrompt(body.context.slice(0, 60_000))
            try {
              // reads the repo to check its guesses, never edits or runs anything
              const { stdout } = await loggedAi(p.id, "review", "AI review of the flows' logic", () => run(bin, ["-p", prompt, "--add-dir", p.abs, "--allowedTools", "Read", "Glob", "Grep", "--disallowedTools", "Bash", "Edit", "Write"], { cwd: p.abs, timeout: 300_000, maxBuffer: 10 * 1024 * 1024 }))
              const json = stdout.slice(stdout.indexOf("["), stdout.lastIndexOf("]") + 1)
              const raw = JSON.parse(json || "[]") as Array<Record<string, unknown>>
              const findings = raw
                .filter((f) => typeof f.title === "string")
                .slice(0, 20)
                .map((f) => ({ screen: String(f.screen ?? ""), level: f.level === "warn" ? "warn" : "info", title: String(f.title).slice(0, 160), detail: String(f.detail ?? "").slice(0, 800) }))
              const review = { at: new Date().toISOString(), findings }
              fs.mkdirSync(path.dirname(file(p.id)), { recursive: true })
              fs.writeFileSync(file(p.id), JSON.stringify(review, null, 2))
              return send(200, { review })
            } catch (e) {
              return send(500, { error: String((e as { stderr?: string }).stderr || (e as Error).message).slice(-400) })
            }
          }
          if (url.pathname === "/placements") {
            // Where approved components live on the canvas: src/projects/<id>/placements.json (kept in git,
            // so a placed component stays on its page whatever later scans say).
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            if (!p) return send(400, { error: "unknown project" })
            const file = path.join(root, "src/projects", p.id, "placements.json")
            if (req.method === "GET") return send(200, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [])
            if (req.method === "PUT") {
              const body = (await readBody(req)) as unknown as { placements: unknown[] }
              if (!Array.isArray(body.placements)) return send(400, { error: "placements required" })
              fs.writeFileSync(file, JSON.stringify(body.placements, null, 2) + "\n")
              live(server).ws.send({ type: "custom", event: "canvas:placements", data: { project: p.id } })
              return send(200, { ok: true })
            }
          }
          if (url.pathname === "/store") {
            // Review state shared by everyone working on the project: decisions, finding dispositions, consolidation.
            // src/projects/<id>/review/<key>.json, kept in git like placements.
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            const k = url.searchParams.get("key") ?? ""
            if (!p || !/^[\w-]+$/.test(k)) return send(400, { error: "unknown project or key" })
            const file = path.join(root, "src/projects", p.id, "review", `${k}.json`)
            // a file that is not JSON, or not the shape its key needs, is reported, never handed over as if it were fine
            const current = (): { value: unknown; problems: string[] } => {
              if (!fs.existsSync(file)) return { value: null, problems: [] }
              try {
                const value = JSON.parse(fs.readFileSync(file, "utf8"))
                return { value, problems: problemsOf(k, value) }
              } catch (e) {
                return { value: null, problems: [`${path.relative(root, file)} is not valid JSON: ${(e as Error).message}`] }
              }
            }
            // written whole to a temporary file first, so a reader never sees half a file
            const write = (value: unknown) => {
              fs.mkdirSync(path.dirname(file), { recursive: true })
              const tmp = `${file}.${process.pid}.tmp`
              fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n")
              fs.renameSync(tmp, file)
            }
            if (req.method === "GET") {
              const c = current()
              return c.problems.length ? send(422, { error: `The saved ${k} cannot be used: ${c.problems.slice(0, 5).join("; ")}`, problems: c.problems }) : send(200, { value: c.value })
            }
            if (req.method === "PUT" || req.method === "PATCH") {
              const body = (await readBody(req)) as unknown as { value?: unknown; ops?: StoreOp[]; from?: string }
              let next: unknown
              if (req.method === "PATCH") {
                // record by record, on top of what is saved now: changes to different records from two people both stay
                if (!Array.isArray(body.ops) || body.ops.some((o) => !Array.isArray(o?.path) || o.path.some((x) => typeof x !== "string"))) return send(400, { error: "ops must be a list of { path, value }" })
                const c = current()
                if (c.problems.length) return send(409, { error: `The saved ${k} cannot be used, so nothing was changed: ${c.problems.slice(0, 3).join("; ")}` })
                next = applyOps(c.value, body.ops)
              } else next = body.value
              const problems = problemsOf(k, next)
              if (problems.length) return send(400, { error: `Not saved: ${problems.slice(0, 5).join("; ")}`, problems })
              write(next)
              live(server).ws.send({ type: "custom", event: "canvas:store", data: { project: p.id, key: k, from: body.from } })
              return send(200, { ok: true, value: next })
            }
          }
          if (url.pathname === "/export") {
            // Export for agents (Audit canvas). The browser builds the files, since only it has the live checks. Each
            // export is kept as its own version (exports/<id>/versions/<when>/, the last ten), and exports/<id>/agent/
            // is always the latest, for agents pointed at it. Every path is checked first (src/project/export-paths.ts).
            // GET lists the versions; GET with ?version= downloads one as a .tar.gz.
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            if (!p || !/^[\w-]+$/.test(p.id)) return send(400, { error: "unknown project" })
            const base = path.join(root, "exports", p.id)
            const versionsDir = path.join(base, "versions")
            const versions = () => (fs.existsSync(versionsDir) ? fs.readdirSync(versionsDir).filter(isVersionName).sort().reverse() : [])
            if (req.method === "GET") {
              const v = url.searchParams.get("version")
              if (!v) return send(200, { versions: versions() })
              if (!isVersionName(v) || !versions().includes(v)) return send(404, { error: "no such export" })
              const dir = path.join(versionsDir, v)
              const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
              const files = walk(dir).map((f) => [`${p.id}-audit-${v}/${path.relative(dir, f).split(path.sep).join("/")}`, new Uint8Array(fs.readFileSync(f))] as [string, Uint8Array])
              res.setHeader("Content-Type", "application/gzip")
              res.setHeader("Content-Disposition", `attachment; filename="${p.id}-audit-${v}.tar.gz"`)
              return res.end(zlib.gzipSync(tarOf(files)))
            }
            if (req.method !== "POST") return send(405, { error: "GET or POST" })
            const checked = checkExport(((await readBody(req)) as unknown as { files?: unknown }).files)
            if (!checked.ok) return send(400, { error: checked.error })
            const version = versionName(new Date())
            const write = (dir: string) => {
              const targets = Object.entries(checked.files).map(([rel, text]) => [path.resolve(dir, rel), text] as const)
              if (targets.some(([file]) => !file.startsWith(dir + path.sep))) return false
              fs.rmSync(dir, { recursive: true, force: true })
              for (const [file, text] of targets) {
                fs.mkdirSync(path.dirname(file), { recursive: true })
                fs.writeFileSync(file, text)
              }
              return true
            }
            const latest = path.join(base, "agent")
            if (!write(path.join(versionsDir, version)) || !write(latest)) return send(400, { error: "refused path" })
            for (const old of versions().slice(10)) fs.rmSync(path.join(versionsDir, old), { recursive: true, force: true })
            return send(200, { dir: latest, version, versions: versions(), count: Object.keys(checked.files).length })
          }
          if (url.pathname === "/results") {
            // The last live check of each entry's current version, for the commit it was scanned at. Statuses are then
            // known on every page. Each failing check also remembers the commit where it first appeared (compared with
            // the entry's result on the commit before), so a problem a merge caused is told apart from an old one.
            // Kept in the state folder: they are measurements.
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            if (!p) return send(400, { error: "unknown project" })
            const file = path.join(stateDir, "results", `${p.id}.json`)
            type Finding = { check: string; what: string; level: string; viewport?: string }
            type Result = { findings?: Finding[]; shown?: string; viewports?: string[]; themes?: string[]; theme?: string; issues?: number; warnings?: number; at?: number; unseen?: boolean; views?: Record<string, { findings: Finding[]; at?: number; theme?: string; viewport?: string }> }
            type Saved = { commit: string; results: Record<string, Result>; previous?: { commit: string; results: Record<string, Result> }; firstSeen: Record<string, Record<string, string>>; logs: Record<string, string[]> }
            const all: Saved = fs.existsSync(file) ? { firstSeen: {}, logs: {}, ...JSON.parse(fs.readFileSync(file, "utf8")) } : { commit: "", results: {}, firstSeen: {}, logs: {} }
            const commit = scannedCommit(p.id)
            const now: Saved =
              all.commit === commit
                ? all
                : { commit, results: {}, previous: all.commit ? { commit: all.commit, results: { ...(all.previous?.results ?? {}), ...all.results } } : all.previous, firstSeen: all.firstSeen, logs: all.logs }
            if (now.previous && !now.logs[commit])
              now.logs[commit] = (await git(p.abs, "log", "--format=%h %s", `${now.previous.commit}..${commit}`).catch(() => "")).split("\n").filter(Boolean)
            // the same element whatever its numbers say today (a countdown, a date)
            const failing = (r?: Result) => new Set((r?.findings ?? []).filter((f) => f.level === "fail").map((f) => `${f.check} on ${f.what.replace(/\d+/g, "#")}`))
            // a frame that failed to load its code (the dev server was restarting or preparing packages) measured
            // nothing: such results are not kept, and old ones are dropped
            const hiccup = (r?: Result) => (r?.findings ?? []).some((f) => f.check === "Renders" && /dynamically imported module|Importing a module script failed|Outdated Optimize Dep/i.test((f as { value?: string }).value ?? ""))
            for (const [k, r] of Object.entries(now.results)) if (hiccup(r)) (delete now.results[k], delete now.firstSeen[k])
            // "does not render" is about the code and its sample content, not the width: once a newer check of it
            // rendered, an older view's render failure is out of date (onboarding checks before sample content exists)
            const dropStaleRenders = (r: Result) => {
              const views = Object.values(r.views ?? {})
              const rendered = views.filter((v) => !v.findings.some((f) => f.check === "Renders")).map((v) => v.at ?? 0)
              if (!rendered.length) return false
              const latest = Math.max(...rendered)
              let changed = false
              for (const v of views)
                if ((v.at ?? 0) < latest && v.findings.some((f) => f.check === "Renders")) {
                  v.findings = v.findings.filter((f) => f.check !== "Renders")
                  changed = true
                }
              if (!changed) return false
              r.findings = (r.findings ?? []).filter((f) => f.check !== "Renders" || views.some((v) => v.findings.some((g) => g.check === "Renders" && g.what === f.what && g.viewport === f.viewport)))
              r.issues = r.findings.filter((f) => f.level === "fail").length
              r.warnings = r.findings.filter((f) => f.level === "warn").length
              return true
            }
            for (const r of Object.values(now.results)) dropStaleRenders(r)
            if (req.method === "GET") return send(200, { results: now.results, firstSeen: now.firstSeen, logs: now.logs })
            if (req.method === "PUT") {
              const body = (await readBody(req)) as unknown as { entry: string; result: Result }
              if (hiccup(body.result)) return send(200, { ok: true, firstSeen: now.firstSeen[body.entry] ?? {} })
              // Each width keeps its own result: checking desktop replaces desktop, never phone. A frame says which widths
              // it covered (one with no findings passed there); the result is all of them together. A frame now showing
              // another state (shown) starts over.
              // "on none of its screens" does not erase what was measured where it was found
              if (body.result.unseen && Object.keys(now.results[body.entry]?.views ?? {}).length) return send(200, { ok: true, firstSeen: now.firstSeen[body.entry] ?? {}, result: now.results[body.entry] })
              if (!body.result.unseen) {
                const prev = now.results[body.entry]
                const views = prev && (prev.shown ?? "") === (body.result.shown ?? "") && !prev.unseen ? { ...(prev.views ?? {}) } : {}
                // one measurement per theme and width: a theme that passes never erases another theme's failure
                const theme = body.result.theme ?? ""
                const covered = body.result.viewports ?? [...new Set((body.result.findings ?? []).map((f) => f.viewport ?? "Frame"))]
                // results saved before themes were kept apart (keyed by width alone) give way to themed ones
                for (const vp of covered.length ? covered : ["Frame"]) delete views[vp]
                for (const vp of covered.length ? covered : ["Frame"]) views[`${theme}::${vp}`] = { theme, viewport: vp, findings: (body.result.findings ?? []).filter((f) => (f.viewport ?? "Frame") === vp), at: body.result.at }
                // a newer check that rendered makes older render failures out of date (see dropStaleRenders)
                if (!(body.result.findings ?? []).some((f) => f.check === "Renders")) for (const v of Object.values(views)) v.findings = v.findings.filter((f) => f.check !== "Renders")
                // the same element failing in two themes is one finding, said once per theme
                const findings = Object.values(views).flatMap((v) => v.findings.map((f) => (v.theme && Object.values(views).some((o) => o.theme !== v.theme) ? { ...f, value: /· in /.test(String((f as { value?: string }).value)) ? (f as { value?: string }).value : `${(f as { value?: string }).value ?? ""} · in ${v.theme}` } : f)))
                const uniq = [...new Map(findings.map((f) => [`${f.check}|${f.what}|${f.viewport}|${(f as { value?: string }).value}`, f])).values()]
                body.result = { ...body.result, views, viewports: [...new Set(Object.values(views).map((v) => v.viewport ?? "Frame"))], themes: [...new Set(Object.values(views).map((v) => v.theme ?? ""))].filter(Boolean), findings: uniq, issues: uniq.filter((f) => f.level === "fail").length, warnings: uniq.filter((f) => f.level === "warn").length }
              }
              // a frame now showing another state than it did (the canvas changed, not the code) has nothing to compare
              const prior = now.previous?.results[body.entry]
              const before = prior && (prior.shown ?? "") === (body.result.shown ?? "") ? prior : undefined
              const was = failing(before)
              const seen = prior && !before ? {} : { ...(now.firstSeen[body.entry] ?? {}) }
              const current = failing(body.result)
              for (const k of Object.keys(seen)) if (!current.has(k)) delete seen[k]
              for (const k of current) if (!seen[k] && before && !was.has(k)) seen[k] = commit
              now.firstSeen[body.entry] = seen
              now.results[body.entry] = body.result
              fs.mkdirSync(path.dirname(file), { recursive: true })
              fs.writeFileSync(file, JSON.stringify(now))
              return send(200, { ok: true, firstSeen: seen, result: now.results[body.entry] })
            }
          }
          if (url.pathname === "/history") {
            const body = req.method === "GET" ? Object.fromEntries(url.searchParams) : await readBody(req)
            const p = projects.find((x) => x.id === body.project)
            if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
            const view = (h: History | null) => (h ? { index: h.index, versions: h.versions.map((v) => ({ label: v.label, at: v.at, original: v.code === null })) } : { index: 0, versions: [] })
            if (req.method === "GET") return send(200, view(historyOf(p.id, body.entry)))
            const h = historyOf(p.id, body.entry)
            if (!h) return send(200, view(null))
            const to = body.action === "undo" ? h.index - 1 : body.action === "redo" ? h.index + 1 : Number(body.to)
            const next = moveHistory(p.id, body.entry, to)
            live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
            return send(200, view(next))
          }
          if (url.pathname === "/draft-findings") {
            // Re-check a draft fix with the same off-brand rules the scanner used on the original.
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            const entry = url.searchParams.get("entry") ?? ""
            if (!p || !/^[\w-]+$/.test(entry)) return send(400, { error: "unknown project or entry" })
            const file = draftPath(p.id, entry)
            if (!fs.existsSync(file)) return send(404, { error: "no draft" })
            if (isPage(p)) {
              // the same rules the scanner used, on the component's rules in the draft's files
              const c = pageComponent(p.id, url.searchParams.get("where") ?? undefined, url.searchParams.get("title") ?? undefined)
              if (!c) return send(200, [])
              const { stdout } = await run(process.execPath, [path.join(root, "scripts/scan-project.mjs"), p.id, "--check-page", file, "--component", c.name], { cwd: root, timeout: 30_000 })
              return send(200, JSON.parse(stdout.trim().split("\n").pop() ?? "[]"))
            }
            const source = url.searchParams.get("where")?.split(":")[0]
            const { stdout } = await run(process.execPath, [path.join(root, "scripts/scan-project.mjs"), p.id, "--check", file, ...(source ? ["--source", source] : [])], { cwd: root, timeout: 30_000 })
            return send(200, JSON.parse(stdout.trim().split("\n").pop() ?? "[]"))
          }
          if (url.pathname === "/manuals") {
            const dir = path.join(root, "src/projects", url.searchParams.get("project") ?? "", "drafts")
            return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".manual.json")).map((f) => f.slice(0, -".manual.json".length)) : [])
          }
          if (url.pathname === "/manual") {
            const body = req.method === "GET" || req.method === "DELETE" ? Object.fromEntries(url.searchParams) : await readBody(req)
            const p = projects.find((x) => x.id === body.project)
            if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
            if (req.method === "GET") return send(200, readManual(p.id, body.entry))
            if (req.method === "DELETE") {
              fs.rmSync(manualPath(p.id, body.entry), { force: true })
              return send(200, { ok: true })
            }
            if (req.method === "PUT" || req.method === "PATCH") {
              // PATCH: property changes, applied to what is saved now, so two people editing one component both keep
              // theirs; a change to a property someone else changed in between still wins, and both are told
              const b = body as unknown as { edits?: ManualEdit[]; ops?: ManualOp[]; from?: string; by?: string }
              let edits: ManualEdit[]
              let conflicts: ManualOp[] = []
              if (req.method === "PATCH") {
                const okOp = (o: ManualOp) => o && typeof o.selector === "string" && typeof o.key === "string" && typeof o.label === "string" && (o.value === null || typeof o.value === "string") && (o.was === null || typeof o.was === "string")
                if (!Array.isArray(b.ops) || !b.ops.every(okOp)) return send(400, { error: "ops must be a list of { selector, label, key, value, was }" })
                ;({ edits, conflicts } = applyManualOps(readManual(p.id, body.entry), b.ops))
              } else if (Array.isArray(b.edits)) edits = b.edits
              else return send(400, { error: "edits required" })
              fs.mkdirSync(path.dirname(manualPath(p.id, body.entry)), { recursive: true })
              if (edits.length) fs.writeFileSync(manualPath(p.id, body.entry), JSON.stringify(edits, null, 2))
              else fs.rmSync(manualPath(p.id, body.entry), { force: true })
              const by = typeof b.by === "string" ? b.by.slice(0, 40) : undefined
              live(server).ws.send({ type: "custom", event: "canvas:manual", data: { project: p.id, entry: body.entry, from: b.from, by, ops: b.ops ?? [], conflicts } })
              return send(200, { ok: true, edits, conflicts })
            }
          }
          if (url.pathname === "/autofix-code" && req.method === "POST") {
            // Rule-based fixes on the draft (made from the source first if there is none). No AI.
            const body = await readBody(req)
            const p = projects.find((x) => x.id === body.project)
            if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
            const cfgFile = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { autofix?: AutofixConfig }
            if (!cfgFile.autofix) return send(400, { error: "This project has no autofix settings in its config.json." })
            const file = draftPath(p.id, body.entry)
            const created = !fs.existsSync(file)
            if (isPage(p)) {
              // plain CSS: the component's own rules, within its theme (server/autofix.ts autofixCss)
              const c = pageComponent(p.id, body.where, body.title)
              if (!c) return send(400, { error: "Autofix needs the component's selector (it is not in the scan)." })
              const scanned = readScan(p.id)
              const theme = scanned.themes?.find((t) => t.id === c.theme) ?? scanned.themes?.[0]
              const policies = readPolicies(p.id, theme?.id)
              const read = (f: string) => (fs.existsSync(path.join(file, f)) ? fs.readFileSync(path.join(file, f), "utf8") : fs.readFileSync(path.join(p.abs, f), "utf8"))
              const files = [...new Set((c.rules ?? []).map((r) => r.file))]
              const results = files.map((f) => ({ f, before: read(f), ...autofixCss(read(f), { selector: c.selector, rules: (c.rules ?? []).filter((r) => r.file === f).map((r) => r.selector), theme, themes: scanned.themes ?? [], policies }) }))
              // and the markup (the page, the scripts' templates): what the component's own rules make scroll
              const own = new Set((c.rules ?? []).map((r) => `${r.file}\0${r.selector}`))
              const ruleBodies = files.flatMap((f) => cssRules(read(f)).filter((r) => own.has(`${f}\0${r.selector.replace(/\s+/g, " ").trim()}`)).map((r) => ({ selector: r.selector, body: r.body })))
              for (const f of (p.page?.files ?? []).filter((x) => /\.(html|js)$/.test(x))) {
                const m = autofixMarkup(read(f), { rules: ruleBodies, policies })
                if (m.changes.length) results.push({ f, before: read(f), code: m.code, changes: m.changes, notes: [] })
              }
              const changes = results.flatMap((r) => r.changes)
              if (body.dry) return send(200, { created: false, dry: true, changes })
              if (!results.some((r) => r.code !== r.before)) return send(200, { created: false, changes })
              beforeFix(p.id, body.entry)
              if (created) await createPageDraft(p, body.entry)
              for (const r of results) if (r.code !== r.before) fs.writeFileSync(path.join(file, r.f), r.code)
              afterFix(p.id, body.entry, "Autofix")
              live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
              return send(200, { created, changes })
            }
            // copy the source first: if it cannot be read, fail before recording anything in the history
            // a screen that is one of the app's own pages: its page component, found from setup.json
            let where: string | undefined
            try {
              where = body.where && /:\d+$/.test(body.where) ? body.where : (screenWhere(p, body.entry) ?? undefined)
            } catch (e) {
              return send(body.dry ? 200 : 400, body.dry ? { created: false, dry: true, changes: [], blocked: String((e as Error).message) } : { error: String((e as Error).message) })
            }
            const copied = created ? (where ? draftFromSource(p, where, body.title ?? body.entry) : null) : null
            if (created && !copied) return send(400, { error: "The rules cannot reach this one: it is not a component or a page with its own file (a server-rendered page, or the whole app)." })
            // Dry run: what the rules would change on the version shown (the draft, or the source), writing nothing.
            if (body.dry) {
              const code = created ? copied! : fs.readFileSync(file, "utf8")
              const tokens = (JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "scan.json"), "utf8")) as { tokens: Array<{ name: string; value: string }> }).tokens
              const policies = readPolicies(p.id)
              if (cfgFile.autofix.styling === "css-in-js") return send(200, { created: false, dry: true, changes: autofixCssInJs(code, tokens, p.id).changes })
              const one = autofixCode(code, tokens, cfgFile.autofix, policies)
              const two = cfgFile.autofix.recipes && chosen(policies, "theme-alignment") === "inline-only" ? restyleByRole(one.code, cfgFile.autofix.recipes, p.id) : { code: one.code, changes: [] }
              const three = alignToFamilies(two.code, deviationsToAlign(p.id, policies))
              const four = lintSwaps(three.code, lintFor(p.id, where), policies, tokens.map((t) => t.name), Object.fromEntries(tokens.map((t) => [t.name, t.value])))
              const five = growTargets(four.code, smallTargets(p.id, [body.entry, body.id], four.code), policies)
              return send(200, { created: false, dry: true, changes: [...one.changes, ...two.changes, ...three.changes, ...four.changes, ...five.changes], left: four.left })
            }
            beforeFix(p.id, body.entry)
            if (created && copied) {
              fs.mkdirSync(path.dirname(file), { recursive: true })
              fs.writeFileSync(file, copied)
            }
            const scanJson = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "scan.json"), "utf8")) as { tokens: Array<{ name: string; value: string }> }
            const before = fs.readFileSync(file, "utf8")
            const policies = readPolicies(p.id)
            const cssInJs = cfgFile.autofix.styling === "css-in-js"
            const first = cssInJs ? autofixCssInJs(before, scanJson.tokens, p.id) : autofixCode(before, scanJson.tokens, cfgFile.autofix, policies)
            // then, if the theme-alignment policy says so, give inline-styled elements the app's styling for their role
            const second = !cssInJs && cfgFile.autofix.recipes && chosen(policies, "theme-alignment") === "inline-only" ? restyleByRole(first.code, cfgFile.autofix.recipes, p.id) : { code: first.code, changes: [] }
            // then the consistency policy: class lists that differ from their family, aligned with the majority
            const third = !cssInJs ? alignToFamilies(second.code, deviationsToAlign(p.id, policies)) : { code: second.code, changes: [] }
            // then the design-system linter's own replacements (same value always; nearest step under a "snap" policy)
            const fourth = !cssInJs ? lintSwaps(third.code, lintFor(p.id, where), policies, scanJson.tokens.map((t) => t.name), Object.fromEntries(scanJson.tokens.map((t) => [t.name, t.value]))) : { code: third.code, changes: [], left: [] as string[] }
            // then the controls the live check measured as too small to tap
            const fifth = !cssInJs ? growTargets(fourth.code, smallTargets(p.id, [body.entry, body.id], fourth.code), policies) : { code: fourth.code, changes: [] }
            const result = { code: fifth.code, changes: [...first.changes, ...second.changes, ...third.changes, ...fourth.changes, ...fifth.changes] }
            const broken = result.code !== before ? await parseError(result.code, file) : null
            if (broken) {
              if (created) fs.rmSync(file)
              return send(422, { error: `Autofix stopped: its rules produced code that does not parse, so nothing was changed. Use AI fix for this one.\n${broken}` })
            }
            if (result.code !== before) fs.writeFileSync(file, result.code)
            // nothing to fix by rule: do not leave a copy behind that would mark the component as fixed
            else if (created) fs.rmSync(file)
            afterFix(p.id, body.entry, "Autofix")
            live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
            return send(200, { created: created && result.code !== before, changes: result.changes, left: fourth.left })
          }
          if (url.pathname === "/applied") {
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            if (!p) return send(400, { error: "unknown project" })
            return send(200, await appliedList(server, p))
          }
          if (url.pathname === "/variant-uses") {
            // how many uses each value of a component's prop has in the repo (merges show what moves)
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            const component = url.searchParams.get("component") ?? ""
            const prop = url.searchParams.get("prop") ?? ""
            const lib = p && ((readScan(p.id) as { libraryButtons?: Array<{ name: string; file: string }> }).libraryButtons ?? []).find((b) => b.name === component)
            if (!p || !lib || !/^\w+$/.test(prop)) return send(400, { error: "unknown project, component or prop" })
            const c = countUses(p.abs, lib.file, component, prop, p.aliasRoot)
            return send(200, { ...c, unknown: c.unknown.map((u) => ({ file: u.file, line: u.line, expr: u.expr })) })
          }
          if (url.pathname === "/outbox") {
            // Changes waiting for Send to repo that are not a drafted fix: instructions, decisions, consolidation plans,
            // a folder to remove. Adding one touches nothing in the repo.
            const body = req.method === "PUT" ? ((await readBody(req)) as unknown as { project: string; item: ApplyRequest }) : { project: url.searchParams.get("project") ?? "", item: null }
            const p = projects.find((x) => x.id === body.project)
            if (!p) return send(400, { error: "unknown project" })
            const box = readOutbox(p.id)
            if (req.method === "GET") return send(200, box)
            if (req.method === "PUT") {
              const item = body.item
              if (!item || !/^[\w-]+$/.test(item.entry ?? "")) return send(400, { error: "unknown entry" })
              const bad = itemProblem(p, item)
              if (bad) return send(400, { error: bad })
              box[item.entry] = { ...item, project: p.id, at: new Date().toISOString() }
            } else if (req.method === "DELETE") delete box[url.searchParams.get("entry") ?? ""]
            else return send(405, { error: "GET, PUT or DELETE" })
            writeOutbox(p.id, box)
            live(server).ws.send({ type: "custom", event: "canvas:outbox", data: { project: p.id } })
            return send(200, box)
          }
          if (url.pathname === "/send") {
            const p = projects.find((x) => x.id === (url.searchParams.get("project") ?? ""))
            if (!p) return send(400, { error: "unknown project" })
            if (req.method === "GET") {
              const remote = await git(p.abs, "remote", "get-url", "origin").catch(() => "")
              const github = /github\.com[:/]/.test(remote)
              const gh = github && (await run("gh", ["--version"], { timeout: 10_000 }).then(() => true, () => false))
              const watchRef = `origin/${p.watch?.branch ?? "main"}`
              // sent and since merged: every commit it carries is in main (a squash merge is seen by its pull request)
              const sends = await Promise.all(
                readSent(p.id).map(async (r) => {
                  if (r.state !== "done" || !r.sha) return r
                  const merged = await git(p.abs, "merge-base", "--is-ancestor", r.sha, watchRef).then(() => true, () => false)
                  if (merged || !r.pushed?.pr || !gh) return { ...r, merged }
                  const state = await prState(r.pushed.pr)
                  return { ...r, merged: state === "MERGED", closed: state === "CLOSED" }
                }),
              )
              return send(200, { remote, gh, claude: !!findClaude(), watch: p.watch?.branch ?? "main", sends })
            }
            if (req.method !== "POST") return send(405, { error: "GET or POST" })
            const body = (await readBody(req)) as unknown as { branch: string; title?: string; items: Array<SendItem & { what: string }> }
            const branch = String(body.branch ?? "").trim()
            if (!branch || !(await run("git", ["check-ref-format", "--branch", branch]).then(() => true, () => false)) || branch.startsWith("-")) return send(400, { error: `“${branch}” cannot be a branch name: use letters, numbers, - and /, without spaces.` })
            if (await git(p.abs, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`).then(() => true, () => false)) return send(409, { error: `${p.repo} already has a branch called ${branch}: choose another name.` })
            if (readSent(p.id).some((r) => r.state === "running")) return send(409, { error: "A send is still running: wait for it to finish." })
            const items = (Array.isArray(body.items) ? body.items : []).filter((it) => it && /^[\w-]+$/.test(it.entry ?? ""))
            if (!items.length) return send(400, { error: "Nothing is ticked to send." })
            for (const it of items) {
              const bad = itemProblem(p, it)
              if (bad) return send(400, { error: `${it.title ?? it.entry}: ${bad}` })
              if (readApplied(p.id)[it.entry]?.state === "running") return send(409, { error: `${it.title ?? it.entry} is being written already.` })
            }
            // what the canvas can write by itself first, then Claude's, which then sees the others
            const order = (it: SendItem) => (it.ops?.length ? 0 : it.kind === "fix" && !it.edits ? 1 : 2)
            items.sort((a, b) => order(a) - order(b))
            const at = new Date().toISOString()
            const rec: SendRecord = {
              id: Date.now().toString(36),
              branch,
              title: String(body.title ?? "").trim() || `Canvas: ${items.length === 1 ? (items[0].title ?? items[0].entry) : `${items.length} changes`}`,
              at,
              state: "running",
              worktree: path.join(stateDir, "worktrees", `${p.id}-send-${branch.replace(/[^\w-]+/g, "-")}`),
              items: items.map((it) => ({ entry: it.entry, title: it.title ?? it.entry, what: String(it.what ?? "").slice(0, 200), state: "waiting" })),
            }
            if (fs.existsSync(rec.worktree)) return send(409, { error: `A worktree for ${branch} is left from before (${rec.worktree}): choose another name.` })
            saveSend(server, p, rec)
            void sendToRepo(server, p, rec, items).then(() => {
              // what was sent is no longer waiting
              const box = readOutbox(p.id)
              for (const r of rec.items) if (r.state === "done") delete box[r.entry]
              writeOutbox(p.id, box)
              live(server).ws.send({ type: "custom", event: "canvas:outbox", data: { project: p.id } })
            })
            return send(202, rec)
          }
          if (url.pathname === "/apply-plan") {
            const p = projects.find((x) => x.id === url.searchParams.get("project"))
            const entry = url.searchParams.get("entry") ?? ""
            if (!p || !/^[\w-]+$/.test(entry)) return send(400, { error: "unknown project or entry" })
            const draft = draftPath(p.id, entry)
            const plan = !isPage(p) && fs.existsSync(draft) ? directPlan(p, draft, p.abs) : null
            return send(200, { direct: isPage(p) || (!!plan && "edits" in plan), reason: plan && "reason" in plan ? plan.reason : undefined, names: plan && "edits" in plan ? plan.names : undefined, file: plan && "edits" in plan ? plan.file : undefined, claude: !!findClaude() })
          }
          if (url.pathname === "/draft-versions") {
            // A short hash of each draft's code: an approval is for one version, and a changed draft needs approving again.
            const dir = path.join(root, "src/projects", url.searchParams.get("project") ?? "", "drafts")
            const pp = pageProjects.get(url.searchParams.get("project") ?? "")
            if (pp) {
              const keys = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => isPageDraft(path.join(dir, f))) : []
              const hashes = await Promise.all(keys.map(async (k) => [k, await pageDraftHash(pp, k)] as const))
              return send(200, Object.fromEntries(hashes.filter(([, h]) => h)))
            }
            const { createHash } = await import("node:crypto")
            return send(200, fs.existsSync(dir) ? Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => [f.slice(0, -4), createHash("sha1").update(fs.readFileSync(path.join(dir, f))).digest("hex").slice(0, 10)])) : {})
          }
          if (url.pathname === "/drafts") {
            const dir = path.join(root, "src/projects", url.searchParams.get("project") ?? "", "drafts")
            if (pageProjects.has(url.searchParams.get("project") ?? "")) return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => isPageDraft(path.join(dir, f))) : [])
            return send(200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => f.slice(0, -4)) : [])
          }
          if (url.pathname === "/check" && req.method === "POST") {
            await checkAll()
            return send(200, status)
          }
          if (url.pathname === "/draft") {
            const body = req.method === "GET" || req.method === "DELETE" ? Object.fromEntries(url.searchParams) : await readBody(req)
            const p = projects.find((x) => x.id === body.project)
            if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
            const file = draftPath(p.id, body.entry)
            const rel = path.relative(root, file)
            if (isPage(p)) {
              // a page draft is a folder of files: its code, for reading, is the diff against where it started
              if (req.method === "DELETE") return writePageDraft(file, null), send(200, { ok: true })
              if (req.method === "POST" && !fs.existsSync(file)) await createPageDraft(p, body.entry)
              if (req.method === "PUT") return send(400, { error: "Edit a page fix's files in its folder: " + rel })
              return fs.existsSync(file) ? send(200, { file: rel, abs: file, code: await pageDraftDiff(p, body.entry) }) : send(404, { error: "no draft" })
            }
            if (req.method === "GET") return fs.existsSync(file) ? send(200, { file: rel, abs: file, code: fs.readFileSync(file, "utf8") }) : send(404, { error: "no draft" })
            if (req.method === "DELETE") {
              if (fs.existsSync(file)) fs.rmSync(file)
              return send(200, { ok: true })
            }
            if (req.method === "POST") {
              if (!fs.existsSync(file)) {
                fs.mkdirSync(path.dirname(file), { recursive: true })
                const code = body.where && /:\d+$/.test(body.where) ? draftFromSource(p, body.where, body.title ?? body.entry) : draftTemplate(body.title ?? body.entry)
                fs.writeFileSync(file, code)
              }
              return send(200, { file: rel, abs: file, code: fs.readFileSync(file, "utf8") })
            }
            if (req.method === "PUT") {
              if (typeof body.code !== "string") return send(400, { error: "code required" })
              fs.mkdirSync(path.dirname(file), { recursive: true })
              fs.writeFileSync(file, body.code)
              return send(200, { ok: true })
            }
          }
          send(404, { error: "not found" })
        } catch (e) {
          send(500, { error: String((e as Error).message ?? e) })
        }
      })
    },
  }
}
