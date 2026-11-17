/**
 * A project's own packages, pre-bundled from its own node_modules (config "deps": "own").
 *
 * Vite pre-bundles packages once for the whole app and keys them by name, so a repo using another version of a
 * package than motioncn (framer-motion 12 against 14, an older lucide-react) would get motioncn's. Here each such
 * project gets its own bundle of the packages its code imports, built with rolldown in .canvas-deps/<id>/<hash>/,
 * with shared chunks so packages that share internals (emotion's cache, radix's primitives) stay one copy.
 *
 * React stays single: inside the bundle, react, react-dom and their runtimes are stand-ins that hand over the
 * frame's own React (src/preview/main.tsx puts it on globalThis.__canvasShared before any project code loads).
 * That also covers CommonJS code inside a package that calls require("react").
 */
import fs from "node:fs"
import path from "node:path"
import { createHash } from "node:crypto"

const root = path.resolve(import.meta.dirname, "..")
const SHARED = ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"]
const BUILTIN = /^(node:|fs$|path$|url$|crypto$|stream$|util$|events$|buffer$|os$|child_process$)/
/** Modules the canvas stands in for itself (server/canvas.ts › externalRepos): never resolved from the bundle. */
const STOOD_IN = /^(next\/(navigation|link|image|headers|server|og|font\/.*)|server-only|client-only)$/

type P = { id: string; abs: string; appDir?: string; sourceDirs?: string[]; stubs?: Record<string, string>; jsxImportSource?: string }

const walk = (dir: string, out: string[] = []): string[] => {
  if (!fs.existsSync(dir)) return out
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name === "node_modules" || d.name.startsWith(".")) continue
    const f = path.join(dir, d.name)
    if (d.isDirectory()) walk(f, out)
    else if (/\.(tsx?|jsx?|mjs)$/.test(d.name)) out.push(f)
  }
  return out
}
const nameOf = (spec: string) => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0])

/** Where a package is installed for the project: the app's folder first (pnpm links an app's own there), then the root. */
function installed(p: P, spec: string): string | null {
  const name = nameOf(spec)
  for (const d of [path.join(p.abs, p.appDir ?? "", "node_modules", name), path.join(p.abs, "node_modules", name)]) {
    if (!fs.existsSync(path.join(d, "package.json"))) continue
    const real = fs.realpathSync(d)
    // a workspace package is the repo's own source: Vite compiles it like the rest of the repo
    if (real.startsWith(p.abs + path.sep) && !real.split(path.sep).includes("node_modules")) return null
    return real
  }
  return null
}

/** The packages the project's code (and its canvas files: specimens, drafts) imports, that it has installed itself. */
const seen = new Map<string, { at: number; specs: string[] }>()
export function packagesOf(p: P): string[] {
  // read at most every few seconds: resolving every import would otherwise walk the repo each time
  const s = seen.get(p.id)
  if (s && Date.now() - s.at < 4000) return s.specs
  const specs = readPackages(p)
  seen.set(p.id, { at: Date.now(), specs })
  return specs
}
function readPackages(p: P): string[] {
  const files = [...(p.sourceDirs ?? []).flatMap((d) => walk(path.join(p.abs, d))), ...walk(path.join(root, "src/projects", p.id))]
  const specs = new Set<string>()
  for (const f of files)
    for (const m of fs.readFileSync(f, "utf8").matchAll(/(?:^|[^\w.])(?:import|export)\s+(?!type\b)(?:[^"';]*?\s+from\s+)?["']([^"'.\/][^"']*)["']|import\(\s*["']([^"'.\/][^"']*)["']\s*\)/gm)) {
      const s = m[1] ?? m[2]
      if (!s || s.startsWith("@/") || s.startsWith("@repo/") || s.startsWith("~") || BUILTIN.test(s) || /\.(css|scss|svg|png|jpe?g|webp|json|glsl)$/.test(s)) continue
      if (SHARED.includes(s) || /^react(-dom)?(\/|$)/.test(s) || STOOD_IN.test(s)) continue
      specs.add(s)
    }
  if (p.jsxImportSource && p.jsxImportSource !== "react") for (const s of ["jsx-runtime", "jsx-dev-runtime"]) specs.add(`${p.jsxImportSource}/${s}`)
  return [...specs].filter((s) => installed(p, s)).sort()
}

type Built = { dir: string; files: Map<string, string> }
const builds = new Map<string, Promise<Built | null>>()
/** The builds that finished with a bundle on disk */
const built = new Set<string>()

/** The project's bundle (built once per set of packages and lockfile), or null when it cannot be built. */
export function repoDeps(p: P, log: (m: string) => void = () => {}): Promise<Built | null> {
  const specs = packagesOf(p)
  const lock = ["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lockb"].map((f) => path.join(p.abs, f)).find(fs.existsSync)
  const key = createHash("sha1").update(`${specs.join("\n")}\n${lock ? fs.statSync(lock).mtimeMs : ""}`).digest("hex").slice(0, 12)
  const id = `${p.id}/${key}`
  // a finished bundle whose folder was removed (cleared by hand, a fresh checkout): built again, not served as 404s
  if (built.has(id) && !fs.existsSync(path.join(root, ".canvas-deps", p.id, key, "manifest.json"))) (builds.delete(id), built.delete(id))
  if (!builds.has(id)) builds.set(id, build(p, specs, key, log).then((b) => (built.add(id), b)).catch((e) => (log(`could not bundle ${p.id}'s packages, so it uses the shared ones: ${((e?.errors as Array<{ message: string }> | undefined)?.map((x) => x.message).join("; ") ?? String(e?.message ?? e)).replace(/\u001b\[[0-9;]*m/g, "").slice(0, 600)}`), null)))
  return builds.get(id)!
}

async function build(p: P, wanted: string[], key: string, log: (m: string) => void): Promise<Built> {
  let specs = wanted
  const dir = path.join(root, ".canvas-deps", p.id, key)
  const safe = (s: string) => s.replace(/^@/, "").replace(/[^\w.-]+/g, "_")
  const manifest = path.join(dir, "manifest.json")
  if (fs.existsSync(manifest)) {
    const m = JSON.parse(fs.readFileSync(manifest, "utf8")) as Record<string, string>
    return { dir, files: new Map(Object.entries(m).map(([s, f]) => [s, path.join(dir, f)])) }
  }
  const { build: rolldown } = await import("rolldown")
  const appRoot = path.join(p.abs, p.appDir ?? "")
  const started = Date.now()
  // an import of types only (csstype, "pkg/dist/types") has no code to bundle and disappears when compiled: drop
  // entries that cannot be resolved and build again
  let probed = false
  for (let tries = 0; ; tries++) {
    try {
      await bundle(specs)
      break
    } catch (e) {
      const missing = ((e as { errors?: Array<{ message: string }> }).errors ?? []).map((x) => x.message.match(/Cannot resolve entry module ([^\s.][^\s]*?)\.?(\s|$)/)?.[1]).filter(Boolean) as string[]
      if (missing.length && tries <= 4) {
        specs = specs.filter((s) => !missing.includes(s))
        continue
      }
      // Some package does not bundle for the browser (server code, a .wasm it loads): one such package used to send
      // the whole project to the shared packages. Each is tried alone (nothing written), the ones that fail are left
      // to Vite, and the rest keep their own versions.
      if (probed) throw e
      probed = true
      const bad = (await Promise.all(specs.map((s) => bundle([s], false).then(() => null, () => s)))).filter((s): s is string => !!s)
      if (!bad.length) throw e
      log(`left out of ${p.id}'s own packages (they do not bundle for the browser): ${bad.join(", ")}`)
      specs = specs.filter((s) => !bad.includes(s))
    }
  }
  async function bundle(specs: string[], write = true) {
  await rolldown({
    write,
    input: Object.fromEntries(specs.map((s) => [safe(s), s])),
    cwd: appRoot,
    platform: "browser",
    resolve: { conditionNames: ["browser", "import", "module", "default"], mainFields: ["browser", "module", "main"] },
    transform: { define: { "process.env.NODE_ENV": JSON.stringify("development") } },
    plugins: [
      {
        name: "canvas-shared-react",
        resolveId(source: string) {
          if (SHARED.includes(source) || /^react(-dom)?\//.test(source)) return `\0shared:${source}`
          // a package that calls next/font/local (geist's fonts): the canvas's stand-in, as in the dev server
          // (vite.config.ts). Without it such a package was left to Vite's optimizer, found only once frames asked for
          // it, and every frame of a page that uses it got an outdated copy (504) while Vite bundled it again.
          if (source === "next/font/local") return path.join(root, "src/preview/next/font-local.ts")
          return null
        },
        load(id: string) {
          if (!id.startsWith("\0shared:")) return null
          const spec = id.slice("\0shared:".length)
          return `const s = globalThis.__canvasShared?.[${JSON.stringify(spec)}]\nif (!s) throw new Error(${JSON.stringify(`The canvas did not provide ${spec}`)})\nmodule.exports = s\n`
        },
      },
    ],
    output: { dir, format: "esm", entryFileNames: "[name].js", chunkFileNames: "chunk-[hash].js" },
    logLevel: "silent",
  })
  }
  const files = Object.fromEntries(specs.map((s) => [s, `${safe(s)}.js`]))
  fs.writeFileSync(manifest, JSON.stringify(files, null, 2))
  log(`bundled ${specs.length} of ${p.id}'s packages in ${((Date.now() - started) / 1000).toFixed(1)}s`)
  return { dir, files: new Map(Object.entries(files).map(([s, f]) => [s, path.join(dir, f)])) }
}
