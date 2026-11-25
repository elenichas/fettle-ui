/**
 * Onboarding, step 2: what the canvas needs to show the repo, worked out from its code. Writes the project folder
 * (src/projects/<id>/): config.json, preview.css, previews.tsx, manifest.ts, flows.ts and stubs. The parts a scan
 * cannot know (sample props, which parts of a page are components, user flows) are left to the AI step
 * (scripts/onboard/ai.mjs) and start empty here, so the project works without it.
 */
import fs from "node:fs"
import path from "node:path"
import { spawn } from "node:child_process"
import { walk } from "./detect.mjs"

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")
const write = (f, s) => (fs.mkdirSync(path.dirname(f), { recursive: true }), fs.writeFileSync(f, s))

/** Exported components of a file: capitalised functions and consts (default export too). */
export function exportsOf(text) {
  const out = new Set()
  for (const m of text.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Z]\w*)/gm)) out.add(m[1])
  for (const m of text.matchAll(/^export\s+const\s+([A-Z]\w*)\s*(?::[^=]+)?=/gm)) out.add(m[1])
  for (const m of text.matchAll(/^export\s*{([^}]+)}/gm)) for (const n of m[1].split(",").map((x) => x.trim().split(/\s+as\s+/).pop()))
    if (/^[A-Z]/.test(n ?? "")) out.add(n)
  return [...out]
}

/**
 * The component library: files whose components the rest of the app imports from several places
 * (a ui.tsx, components/button/…). Ranked by how many files use them.
 */
export function findLibrary(repo, config) {
  const stubbed = new Set(Object.keys(config.stubs ?? {}))
  const shared = (f) => !!config.appDir && !path.relative(repo, f).startsWith(config.appDir + "/") && exportsOf(read(f)).length > 0
  const excluded = (f) => (config.exclude ?? []).some((e) => path.relative(repo, f).startsWith(e))
  const files = config.sourceDirs.flatMap((d) => walk(path.join(repo, d), (f) => /\.(tsx|jsx)$/.test(f))).filter((f) => !excluded(f) && !/\.(test|spec|stories)\./.test(f))
  const alias = path.join(repo, config.aliasRoot ?? "")
  const resolve = (from, spec) => {
    const base = spec.startsWith("@/") ? path.join(alias, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null
    if (!base) return null
    return [base, `${base}.tsx`, `${base}.jsx`, `${base}.ts`, path.join(base, "index.tsx")].find((f) => fs.existsSync(f) && fs.statSync(f).isFile()) ?? null
  }
  const users = new Map()
  for (const f of files) for (const m of read(f).matchAll(/from\s+["']([^"']+)["']/g)) {
    const to = resolve(f, m[1])
    if (to && to !== f && files.includes(to)) users.set(to, new Set([...(users.get(to) ?? []), f]))
  }
  // screens are not the library: route files, files in a tabs/screens/views folder, an app's root
  const pages = (f) => /(^|\/)(app|pages)\/.*(page|layout|route)\.(t|j)sx$/.test(path.relative(repo, f)) || /(^|\/)(tabs|screens|views|routes)\//.test(path.relative(repo, f)) || /(^|\/|-)(App|app|main)\.(t|j)sx$/.test(f)
  return files
    // used from several places, or a small file in a components folder used at all (a screen file is big)
    // a monorepo's shared package (outside the app's folder) is a library by definition
    .filter((f) => !shared(f) || exportsOf(read(f)).length)
    // a kit file (ui.tsx, shared.tsx, or one many screens import several parts from) can be long; any other long
    // file is a screen. Providers alone draw nothing.
    .filter((f) => /(^|\/|-)(ui|shared|primitives|common|kit)\.(t|j)sx$/.test(f) || read(f).split("\n").length <= 400 || ((users.get(f)?.size ?? 0) >= 3 && exportsOf(read(f)).length >= 3))
    .filter((f) => !exportsOf(read(f)).every((n) => /Provider$|Context$/.test(n)))
    .filter((f) => shared(f) || (!stubbed.has(path.relative(repo, f)) && !pages(f) && exportsOf(read(f)).length && ((users.get(f)?.size ?? 0) >= 2 || (/(^|\/)components\//.test(path.relative(repo, f)) && (users.get(f)?.size ?? 0) >= 1 && read(f).split("\n").length <= 250))))
    .sort((a, b) => (users.get(b)?.size ?? 0) - (users.get(a)?.size ?? 0))
    .slice(0, 24)
    .map((f) => path.relative(repo, f))
}

/** Tailwind's text steps in px, with the theme's own (--text-<name> in rem or px) replacing or adding to them. */
const TAILWIND_TEXT = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30, "4xl": 36, "5xl": 48, "6xl": 60, "7xl": 72, "8xl": 96, "9xl": 128 }
export function typeSteps(tokens) {
  const own = {}
  for (const t of tokens ?? []) {
    const m = /^text-([\w-]+)$/.exec(t.name)
    if (!m || /--/.test(m[1]) || /line-height|letter-spacing|font-weight/.test(m[1])) continue
    const v = /^([\d.]+)(rem|px)$/.exec(String(t.value).trim())
    if (v) own[m[1]] = v[2] === "rem" ? +v[1] * 16 : +v[1]
  }
  return { ...TAILWIND_TEXT, ...own }
}

/** For Tailwind: which tokens the app uses as text, surface and border colours, and its type and radius steps. */
export function tailwindRoles(repo, config, tokens) {
  const names = tokens.map((t) => t.name).filter((n) => !/^(radius|font|shadow|spacing|breakpoint|ease|animate)/.test(n)).map((n) => n.replace(/^color-/, ""))
  const text = config.sourceDirs.flatMap((d) => walk(path.join(repo, d), (f) => /\.(tsx|jsx)$/.test(f))).map(read).join("\n")
  const count = (prefix) =>
    names.map((n) => ({ n, c: (text.match(new RegExp(`(?<![\\w-])${prefix}-${n.replace(/[-]/g, "\\-")}(?![\\w-])`, "g")) ?? []).length })).filter((x) => x.c > 0).sort((a, b) => b.c - a.c).map((x) => x.n)
  const sizes = [...text.matchAll(/text-\[([\d.]+)px\]/g)].map((m) => +m[1])
  const radii = [...text.matchAll(/rounded(?:-[tblr]{1,2})?-\[([\d.]+)px\]/g)].map((m) => +m[1])
  const steps = (xs, min = 2) => [...new Set(xs)].filter((x) => xs.filter((y) => y === x).length >= min).sort((a, b) => a - b)
  const surface = count("bg")
  return {
    text: count("text").slice(0, 8),
    surface: surface.slice(0, 12),
    border: count("border").slice(0, 6),
    // the theme's named text steps (Tailwind's, with the theme's own --text-* on top): the same scale the design-system
    // linter checks against, so Autofix and the linter agree on what is "on the scale"
    typeScale: [...new Set(Object.values(typeSteps(tokens)))].sort((a, b) => a - b),
    typeSteps: typeSteps(tokens),
    minText: 12,
    radius: steps(radii, 1).length ? steps(radii, 1) : [8, 12, 16],
    grid: 4,
    // the page's own colour: the theme's token for it when it has one by name (the most used fill is often a button's)
    page: names.find((n) => /^(background|page|canvas|app-background|bg)$/.test(n)) ?? surface[0] ?? "white",
  }
}

/** A stand-in for a module the canvas does not run (a 3D scene): every component it exports draws a labelled box. */
export function stubFor(source, rel) {
  const names = new Set()
  const out = [`/** Stand-in for ${rel} (3D): the canvas shows a placeholder, the app shows the real scene. Generated by onboarding. */`, `import type { ReactNode } from "react"`, ""]
  const box = `function Placeholder({ label }: { label: string }): ReactNode {\n  return <div style={{ display: "grid", placeItems: "center", minHeight: 220, height: "100%", borderRadius: 12, background: "repeating-linear-gradient(45deg,#eef1f4,#eef1f4 10px,#e3e8ed 10px,#e3e8ed 20px)", color: "#475467", font: "13px ui-sans-serif, system-ui" }}>{label} · 3D, not rendered on the canvas</div>\n}`
  out.push(box, "")
  for (const m of source.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?(function|const|let|class)\s+(\w+)/gm)) {
    const n = m[2]
    if (names.has(n)) continue
    names.add(n)
    if (/^[A-Z]/.test(n)) out.push(`// eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any\nexport function ${n}(_props: any) {\n  return <Placeholder label="${n}" />\n}`)
    else if (/^use[A-Z]/.test(n)) out.push(`// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const ${n} = (..._args: any[]): any => ({})`)
    // eslint-disable-next-line no-template-curly-in-string
    else out.push(`// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const ${n}: any = undefined`)
  }
  for (const m of source.matchAll(/^export\s*{([^}]+)}/gm)) for (const n of m[1].split(",").map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean)) if (!names.has(n) && /^[A-Z]/.test(n)) (names.add(n), out.push(`// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport function ${n}(_props: any) {\n  return <Placeholder label="${n}" />\n}`))
  const def = source.match(/^export\s+default\s+(?:function\s+)?([A-Z]\w*)?/m)
  if (def) out.push(`export default ${def[1] && names.has(def[1]) ? def[1] : "function Scene() {\n  return <Placeholder label=\"Scene\" />\n}"}`)
  return out.join("\n") + "\n"
}

/** Run a command, with its output going to the log. */
export function sh(cmd, args, cwd, log, timeout = 600_000) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, CI: "1", npm_config_yes: "true" } })
    let out = ""
    const take = (d) => (out = (out + d).slice(-4000))
    p.stdout.on("data", take)
    p.stderr.on("data", take)
    const t = setTimeout(() => p.kill("SIGKILL"), timeout)
    p.on("error", reject)
    p.on("close", (code) => (clearTimeout(t), code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args.join(" ")} failed (${code}):\n${out.slice(-1500)}`))))
    log?.(`$ ${cmd} ${args.join(" ")}`)
  })
}

/** Install what the repo needs to run its code and its checks: its node packages, or a Python environment. */
const NODE_BUILTINS = new Set(["assert", "buffer", "child_process", "crypto", "events", "fs", "http", "https", "module", "net", "os", "path", "process", "querystring", "stream", "string_decoder", "timers", "tty", "url", "util", "vm", "worker_threads", "zlib"])
/** Packages the source imports that are installed nowhere the app could find them (its folder, the repo root). */
export function missingPackages(repo, config) {
  const app = path.join(repo, config.appDir ?? "")
  const local = new Set(["@/", "~/", "#", "virtual:", "figma:", "/", ".", ...Object.keys(config.aliases ?? {})])
  const names = new Set()
  for (const d of config.sourceDirs ?? [])
    for (const f of walk(path.join(repo, d), (x) => /\.(t|j)sx?$/.test(x) && !/\.(test|spec|stories)\./.test(x) && !/\/(tests?|__tests__)\//.test(x)))
      for (const m of read(f).matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm)) {
        const spec = m[1]
        if ([...local].some((p) => spec.startsWith(p)) || spec.startsWith("node:") || /\.(css|scss|sass|less|svg|png|jpe?g|webp|gif|json|glsl)(\?.*)?$/.test(spec)) continue
        const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]
        if (!NODE_BUILTINS.has(name) && /^(@[\w.-]+\/)?[\w.-]+$/.test(name)) names.add(name)
      }
  return [...names].filter((n) => ![app, repo].some((d) => fs.existsSync(path.join(d, "node_modules", n, "package.json")))).sort()
}

export async function install(repo, info, log) {
  const done = []
  // an app in a folder of a repo that is not a workspace (site/): its packages are installed there
  const at = !fs.existsSync(path.join(repo, "package.json")) && info.config?.appDir ? path.join(repo, info.config.appDir) : repo
  // installed by onboarding, to the end: a node_modules left by a failed install is not an install
  const marker = path.join(at, "node_modules", ".canvas-installed")
  if (fs.existsSync(path.join(at, "package.json")) && (!fs.existsSync(path.join(at, "node_modules")) || (fs.existsSync(path.join(at, "node_modules", ".canvas-install-started")) && !fs.existsSync(marker)))) {
    fs.mkdirSync(path.join(at, "node_modules"), { recursive: true })
    fs.writeFileSync(path.join(at, "node_modules", ".canvas-install-started"), new Date().toISOString())
    // the package manager the repo declares (packageManager: "pnpm@10.19.0"), run through npx so it need not be installed
    const declared = String(JSON.parse(read(path.join(at, "package.json")) || "{}").packageManager ?? "").split("+")[0]
    const which = declared.split("@")[0] || (fs.existsSync(path.join(at, "pnpm-lock.yaml")) ? "pnpm" : fs.existsSync(path.join(at, "yarn.lock")) ? "yarn" : "npm")
    const spec = declared || `${which}@latest`
    const pm =
      // pnpm 10+ skips dependencies' build scripts unless approved, and newer versions fail the install over it:
      // the canvas needs no build scripts to show components, so skipping them is not a failure
      which === "pnpm" ? ["npx", ["--yes", spec, "install", "--frozen-lockfile=false", "--config.strict-dep-builds=false"]] : which === "yarn" ? ["npx", ["--yes", spec, "install"]] : ["npm", ["install", "--no-audit", "--no-fund"]]
    await sh(pm[0], pm[1], at, log, 900_000).catch(async (e) => {
      // npm cannot install a pnpm or yarn workspace ("workspace:" links): only fall back for a plain repo
      if (pm[0] === "npm" || /workspace:/.test(read(path.join(at, "package.json"))) || fs.existsSync(path.join(at, "pnpm-workspace.yaml"))) throw e
      log?.(`${spec} failed, trying npm`)
      await sh("npm", ["install", "--no-audit", "--no-fund", "--legacy-peer-deps"], at, log, 900_000)
    })
    fs.writeFileSync(marker, new Date().toISOString())
    done.push("node packages")
  }
  // packages the code imports that package.json does not list (the app works on its author's machine because they
  // were installed by hand): installed for the canvas without changing package.json
  const missing = missingPackages(repo, info.config ?? {})
  if (missing.length) {
    const npmManaged = !fs.existsSync(path.join(repo, "pnpm-lock.yaml")) && !fs.existsSync(path.join(repo, "yarn.lock")) && !fs.existsSync(path.join(repo, "bun.lockb"))
    if (npmManaged) {
      await sh("npm", ["install", "--no-save", "--no-audit", "--no-fund", "--legacy-peer-deps", ...missing], path.join(repo, info.config?.appDir ?? ""), log, 600_000).then(
        () => done.push(`${missing.join(", ")} (imported by the code, missing from package.json)`),
        (e) => log?.(`could not install ${missing.join(", ")}, which the code imports but package.json does not list: ${String(e.message).split("\n")[0]}`),
      )
    } else log?.(`the code imports ${missing.join(", ")}, which package.json does not list: the components that use them will not render`)
  }
  if (info.py && !fs.existsSync(path.join(repo, ".venv"))) {
    const want = read(path.join(repo, ".python-version")).trim().split(".").slice(0, 2).join(".")
    const python = (await sh("sh", ["-c", `command -v python${want} || command -v python3`], repo).catch(() => "python3")).trim().split("\n").pop()
    await sh(python, ["-m", "venv", ".venv"], repo, log)
    const req = ["requirements.lock.txt", "requirements.txt"].find((f) => fs.existsSync(path.join(repo, f)))
    if (req) await sh(path.join(repo, ".venv/bin/python"), ["-m", "pip", "install", "-q", "-r", req], repo, log, 900_000)
    else if (fs.existsSync(path.join(repo, "pyproject.toml"))) await sh(path.join(repo, ".venv/bin/python"), ["-m", "pip", "install", "-q", "-e", "."], repo, log, 900_000)
    done.push("a Python environment")
  }
  return done
}

/**
 * A page project's backend: if it is a Python web app the canvas can start (FastAPI/Flask), start it on a spare port,
 * ask it every GET endpoint the page's scripts call, and keep the answers as recorded responses. Calls that change
 * data or need a model (POST) are not made: the canvas answers them with "no recorded answer".
 */
export async function recordBackend(repo, config, root, log) {
  const scripts = config.page.files.filter((f) => f.endsWith(".js")).map((f) => read(path.join(repo, f))).join("\n")
  // GET calls written out in the scripts, queries included ("/api/items?status=active")
  const gets = [...new Set([...scripts.matchAll(/fetch\(\s*["'`](\/[^"'`$]+)["'`]\s*(?:\)|,\s*{(?![^}]*method\s*:\s*["']POST))/g)].map((m) => m[1]))]
  if (!gets.length) return { recorded: [], note: "The page's scripts call no API." }
  const app = walk(repo, (f) => f.endsWith(".py")).map((f) => ({ f, t: read(f) })).find(({ t }) => /=\s*FastAPI\(|=\s*Flask\(/.test(t))
  if (!app || !fs.existsSync(path.join(repo, ".venv/bin/python"))) return { recorded: [], note: `The page calls ${gets.length} API endpoints, but no backend the canvas can start was found: they show as unavailable.` }
  const mod = path.relative(repo, app.f).replace(/\.py$/, "").split(path.sep).join(".")
  const varName = app.t.match(/(\w+)\s*=\s*(?:FastAPI|Flask)\(/)[1]
  const port = 8900 + Math.floor(Math.random() * 90)
  const fastapi = /FastAPI\(/.test(app.t)
  const proc = spawn(path.join(repo, ".venv/bin/python"), fastapi ? ["-m", "uvicorn", `${mod}:${varName}`, "--port", String(port)] : ["-m", "flask", "--app", `${mod}:${varName}`, "run", "--port", String(port)], { cwd: repo, stdio: "ignore" })
  try {
    let up = false
    for (let i = 0; i < 40 && !up; i++) {
      await new Promise((r) => setTimeout(r, 500))
      up = await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)
    }
    if (!up) return { recorded: [], note: "The backend did not start, so API calls show as unavailable." }
    const dir = path.join(root, config.page.fixtures)
    const recorded = []
    // two URLs whose plain names are the same ("/a/b" and "/a_b") each get their exact name instead, so neither
    // answers for the other
    const plain = (g) => {
      const u = new URL(g, "http://x")
      return recordingName("GET", u.pathname, u.searchParams)
    }
    const clash = new Set(gets.map(plain).filter((n, i, all) => all.indexOf(n) !== i))
    for (const g of gets) {
      const r = await fetch(`http://127.0.0.1:${port}${g}`).catch(() => null)
      if (!r?.ok) continue
      const u = new URL(g, "http://x")
      write(path.join(dir, `${clash.has(plain(g)) ? exactRecordingName("GET", u.pathname, u.searchParams) : plain(g)}.json`), await r.text())
      recorded.push(g)
    }
    log?.(`recorded ${recorded.join(", ")}`)
    return { recorded, note: `Recorded ${recorded.length} of the backend's answers (${recorded.join(", ")}); calls that send data (POST) are not recorded.` }
  } finally {
    proc.kill()
  }
}

/** Query parameters that only defeat caches. The same naming as recordingName in server/page-draft.ts (the server reads these). */
const CACHE_BUSTERS = new Set(["_", "t", "ts", "v", "cache", "nocache", "cb"])
export function recordingName(method, rest, search) {
  const base = `${method.toUpperCase()}_${rest.replace(/^\//, "").replace(/[^\w]+/g, "_").replace(/_+$/, "")}`
  const q = [...(search ?? new URLSearchParams())].filter(([k]) => !CACHE_BUSTERS.has(k)).sort(([a], [b]) => a.localeCompare(b))
  return q.length ? `${base}__${q.map(([k, v]) => `${k}-${v}`.replace(/[^\w-]+/g, "_")).join("__")}` : base
}
/** The name for this exact path and query ("<name>~<hash>"): recordingCandidates in server/page-draft.ts reads it first. */
export function exactRecordingName(method, rest, search) {
  const q = [...(search ?? new URLSearchParams())].filter(([k]) => !CACHE_BUSTERS.has(k)).sort(([a], [b]) => a.localeCompare(b))
  const exact = `${method.toUpperCase()} /${rest.replace(/^\//, "")}${q.length ? `?${new URLSearchParams(q)}` : ""}`
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(exact)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return `${recordingName(method, rest, search)}~${h.toString(16).padStart(8, "0")}`
}

/** preview.css: the repo's styles for its frames (Tailwind built from its theme, or its global CSS), and its fonts. */
export function previewCss(config, info) {
  const fonts =
    (config.fonts?.length ? `@import url("https://fonts.googleapis.com/css2?${config.fonts.map((f) => `family=${f.family.replace(/ /g, "+")}:wght@400..700`).join("&")}&display=swap");\n` : "") +
    (config.fontLinks ?? []).map((u) => `@import url(${JSON.stringify(u)});\n`).join("")
  const vars = config.fonts?.filter((f) => f.variable).length ? `\n:root {\n${config.fonts.filter((f) => f.variable).map((f) => `  ${f.variable}: "${f.family}";`).join("\n")}\n}\n` : ""
  // a page project's frames load the page's own stylesheets, at the URLs the page uses (src/preview/repo-page.tsx):
  // compiled here instead, its URLs ("/fonts.css", meant for its web server) would be read as files on disk
  if (config.kind === "page") return `/* Generated by onboarding: a page project's frames load the page's own stylesheets (src/preview/repo-page.tsx), so nothing here. */\n`
  if (info.styling === "tailwind")
    return `/* Generated by onboarding: Tailwind with the repo's own theme (theme.css, written by the scan), and its fonts. */\n${fonts}@import "tailwindcss" source(none);\n${info.twAnimate ? '@import "tw-animate-css";\n' : ""}${config.tailwindConfig ? `@config "${path.relative(path.join(info.root, "src/projects", config.id), path.join(info.repo, config.tailwindConfig)).split(path.sep).join("/")}";\n` : ""}@source "./";\n@import "./theme.css";\n${vars}`
  return `/* Generated by onboarding: the repo's own global CSS, nothing from motioncn. */\n${fonts}${config.css ? `@import "@repo/${config.id}/${config.css}";\n` : ""}${vars}`
}

/**
 * parts.tsx: the library's components, which drafts can swap; specimens read them through useParts(). Each library
 * file is loaded on its own, so a file that fails to load (a syntax error, an import that throws) breaks only its own
 * components: they render as a failure that names the file and the error, and every other component still renders.
 */
export function reactParts(config, library, repo) {
  // no library (an app whose components each live in one place): nothing to load, and no unused names
  if (!library.length)
    return `/** The ${config.name} library's components (generated by onboarding): none, each component lives in one place. */
import * as React from "react"
import { partsLoader } from "@/preview/parts-loader"

const { failed: partsFailed } = partsLoader()
export { partsFailed }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const parts: Record<string, React.ComponentType<any>> = {}
export const Parts = React.createContext(parts)
export const useParts = () => React.useContext(Parts)
`
  const loads = library.map((f) => `load(${JSON.stringify(f)}, () => import("@repo/${config.id}/${f.replace(/\.(t|j)sx$/, "")}"))`)
  const picks = library.map((f, i) => exportsOf(read(path.join(repo, f))).map((n) => `${n}: pick(L[${i}], ${JSON.stringify(f)}, "${n}")`).join(", ")).filter(Boolean)
  return `/** The ${config.name} library's components (generated by onboarding). A draft fix can replace any of them in a frame. */
import * as React from "react"
import { partsLoader } from "@/preview/parts-loader"

/** Each file loads on its own: one that fails breaks only its own components (partsFailed says which and why). */
const { failed: partsFailed, load, pick } = partsLoader()
export { partsFailed }
const L = await Promise.all([
  ${loads.join(",\n  ")},
])

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const parts: Record<string, React.ComponentType<any>> = { ${picks.join(", ")} } as never
export const Parts = React.createContext(parts)
export const useParts = () => React.useContext(Parts)
`
}

/** previews.tsx for a React project: the parts, the AI-written specimens, and a plain render for the rest. */
export function reactPreviews(config) {
  const dirs = config.sourceDirs.map((d) => `"@repo/${config.id}/${d}/**/*.tsx"`)
  // the app's pages: a Next.js app's (routes.tsx, read from its app/ folder), the app itself starting at each page; or a
  // React Router app's own entry (router-app.tsx) started at each route. A router app's come after the samples, so
  // they win: a sample with the same id (an AI-written "screen-app") would mount a second copy of the app inside the
  // first one's providers, and the two would fight over the screen.
  const screens = `  ...Object.fromEntries((setup.screens as Array<{ id: string; route?: string }>).filter((s) => s.route).map((s) => [s.id, () => ${config.routerApp ? `<RouterScreen load={loadApp} route={s.route!} />` : `<NextApp routes={routes} start={s.route} />`}])),\n`
  return `/**
 * Previews for the ${config.name} canvas (generated by onboarding). Sample content for each component is in
 * specimens.tsx; a component without one renders with no props.
 */
import "./preview.css"
import * as React from "react"
import { parts, Parts } from "./parts"
import { reasonOf } from "@/preview/parts-loader"
import setup from "./setup.json"
import { ThemeSwatches } from "@/preview/repo-page"
import type { ScanTheme } from "@/preview/theme-view"
${config.routerApp ? "" : `import { NextApp } from "@/preview/next/app"\nimport { routes } from "./routes"\n`}${config.routerApp ? `import { InApp, RouterScreen } from "@/preview/router-screen"\n// the app's own entry with a memory router (router-app.tsx): its screens, and its providers around lone components\nconst loadApp = () => import("./router-app")\n` : ""}
export { parts, Parts }
// sample content loads on its own: if specimens.tsx is broken, every component still renders, with no props and a
// note that says why
let specimensFailed = ""
const specimens: Record<string, () => React.ReactNode> = await import("./specimens").then(
  (m) => m.specimens,
  async (e) => {
    specimensFailed = await reasonOf(e)
    console.error("[canvas] specimens.tsx could not be loaded; components render with no props.", specimensFailed)
    return {}
  },
)
const scan = Object.values(import.meta.glob<{ tokens?: Array<{ name: string; value: string }>; theme?: ScanTheme }>("./scan.json", { eager: true, import: "default" }))[0]
export const modules = import.meta.glob<Record<string, unknown>>([${dirs.join(", ")}])
export function AutoFrame({ children }: { children: React.ReactNode }) {
  return <div style={{ padding: 20, minHeight: "100%", boxSizing: "border-box" }}>{children}</div>
}
/** A component with no specimen yet renders with no props (swappable like the others). */
function Bare({ name }: { name: string }) {
  const C = React.useContext(Parts)[name]
  return (
    <AutoFrame>
      {specimensFailed && <p data-canvas-label style={{ margin: "0 0 12px", font: "12px ui-sans-serif, system-ui", color: "#b42318" }}>Sample content did not load (specimens.tsx: {specimensFailed}), so this renders with no props.</p>}
      {C ? <C /> : <p>{name} is not exported where onboarding expected it.</p>}
    </AutoFrame>
  )
}
/** Sample content exists for it but did not load: say so as an error (the card reads Broken), never as a clean render. */
function SampleFailed({ name }: { name: string }): React.ReactNode {
  throw new Error(\`Sample content for \${name} did not load (specimens.tsx: \${specimensFailed}). Are the project's packages installed?\`)
}
/** Each specimen renders as a component of its own, so it can use hooks (the parts context). */
export const previews: Record<string, () => React.ReactNode> = {
  themes: () => <ThemeSwatches themes={[{ id: "app", name: ${JSON.stringify(config.name)}, scope: ":root", appearances: [{ id: "default", name: "Variables", selector: ":root", tokens: scan?.tokens ?? [] }] }]} theme={scan?.theme} source={${JSON.stringify(config.css ?? "")}} />,
  ...Object.fromEntries((setup.entries as Array<{ id: string; title: string; specimen?: boolean }>).map((e) => [e.id, () => (specimensFailed && (e as { specimen?: boolean }).specimen ? <SampleFailed name={e.title} /> : ${config.routerApp ? `<InApp load={loadApp}><Bare name={e.title} /></InApp>` : `<Bare name={e.title} />`})])),
${config.routerApp ? "" : screens}  ...Object.fromEntries(Object.entries(specimens).map(([id, Spec]) => [id, () => ${config.routerApp ? `<InApp load={loadApp}>{React.createElement(Spec as React.FC)}</InApp>` : `React.createElement(Spec as React.FC)`}])),
${config.routerApp ? screens : ""}}
`
}

export const emptySpecimens = (config) => `/**
 * Sample content for the ${config.name} canvas: one entry per component id (see manifest.ts), plus "screen-app" for the
 * whole app. Written by onboarding's AI step; empty means each component renders with no props.
 */
import type * as React from "react"

export const specimens: Record<string, () => React.ReactNode> = {}
`
