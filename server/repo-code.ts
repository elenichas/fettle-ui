/**
 * Running a scanned repo's code inside this app without installing that repo: its imports, its JSX runtime, its
 * public files, and its components made swappable so a preview can show a fix in place.
 */
import fs from "node:fs"
import path from "node:path"
import type { Plugin } from "vite"
import { root } from "./paths.ts"
import type { LoadedProject } from "./projects.ts"
import { repoDeps } from "./repo-deps.ts"
import { serverActionStub } from "./stubs.ts"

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
    async transform(code, id) {
      const file = id.split("?")[0]
      // JSX in a .js file (Create React App writes components that way; Vite reads .js as plain JavaScript and fails on
      // the first tag): compiled as JSX, only in a repo's own files, only when the file has a tag in it
      if (file.endsWith(".js") && !file.includes("node_modules") && projects.some((x) => file.startsWith(x.abs + path.sep)) && /(^|[\s(=,:?&|{[}])<(\/?[A-Za-z][\w.]*|\/?>)/m.test(code) && /\breact\b|React/.test(code)) {
        const { transformWithOxc } = await import("vite")
        const r = await transformWithOxc(code, file, { lang: "jsx", jsx: { runtime: "automatic" } }).catch(() => null)
        if (r) return { code: r.code, map: r.map ?? null }
      }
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
      // a module shown as a placeholder (config "stubs": a 3D scene), imported through @repo/ (router-app.tsx, the
      // specimens), which Vite's alias has already made an absolute path: the placeholder too, not only when the repo's
      // own files import it relatively
      if (path.isAbsolute(source) && !source.endsWith(".css")) {
        const stubbing = projects.find((p) => p.stubs && source.startsWith(p.abs + path.sep))
        if (stubbing) {
          const bare = (f: string) => f.split("?")[0].replace(/\.(m?[tj]sx?)$/, "")
          const stub = Object.entries(stubbing.stubs ?? {}).find(([from]) => bare(path.join(stubbing.abs, from)) === bare(source))
          if (stub) return path.resolve(root, stub[1])
        }
      }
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
      const file = id.split("?")[0]
      // A stylesheet of the repo's that a component imports (App.css) and that uses Tailwind (@apply border-border,
      // v3's @tailwind lines): Tailwind compiles each CSS file on its own, where the app's theme is unknown, and the
      // whole module fails. It is compiled against the project's own stylesheet (@reference: the theme and the v3
      // config it loads, no CSS of its own), and v3's @tailwind lines go (preview.css brings Tailwind in once).
      if (file.endsWith(".css") && /@apply\b|@tailwind\s/.test(code)) {
        const css = owner(file)
        const preview = css && path.join(root, "src/projects", css.id, "preview.css")
        if (preview && fs.existsSync(preview) && /@import\s+["']tailwindcss/.test(fs.readFileSync(preview, "utf8")) && !/@reference\b/.test(code))
          return { code: `@reference ${JSON.stringify(preview)};\n${code.replace(/^\s*@tailwind\s+[\w-]+\s*;?\s*$/gm, "")}`, map: null }
      }
      // next/font in a Next.js app: the canvas loads its fonts itself (preview.css), so a font call only needs to
      // give the class names and variables the app passes on, here empty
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
