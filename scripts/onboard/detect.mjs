/**
 * Onboarding, step 1: what kind of repo is this? Reads files only (no code runs) and returns a config for
 * src/projects/<id>/config.json, plus notes on what it decided and why.
 */
import fs from "node:fs"
import { appEntry } from "./react-router-app.mjs"
import path from "node:path"
import { execSync } from "node:child_process"

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")
/** JSON with comments and trailing commas (tsconfig): comments are removed outside strings only (a glob in a path is not a comment). */
export function jsonc(text) {
  let out = ""
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      let j = i + 1
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1
      out += text.slice(i, j + 1)
      i = j
    } else if (c === "/" && text[i + 1] === "/") while (i < text.length && text[i] !== "\n") i++
    else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1
      if (i === 0) break
    } else out += c
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"))
}
const json = (f) => {
  try {
    return jsonc(read(f))
  } catch {
    return null
  }
}
const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", "out", ".venv", "venv", "__pycache__", "coverage", ".turbo", ".vercel"])
export function walk(dir, test, out = [], depth = 0) {
  if (!fs.existsSync(dir) || depth > 8) return out
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(d.name) || d.name.startsWith(".")) continue
    const p = path.join(dir, d.name)
    if (d.isDirectory()) walk(p, test, out, depth + 1)
    else if (test(p)) out.push(p)
  }
  return out
}

/** CSS variable blocks: every rule that defines three or more custom properties, with its selector and context. */
export function variableBlocks(css) {
  const out = []
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (c) => " ".repeat(c.length))
  // rules inside @media (prefers-color-scheme: dark) are an appearance too
  const media = [...clean.matchAll(/@media\s*\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)\s*{/g)].map((m) => ({ at: m.index, scheme: m[1], end: blockEnd(clean, m.index + m[0].length - 1) }))
  for (const m of clean.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const vars = [...m[2].matchAll(/--([\w-]+)\s*:\s*([^;]+)/g)]
    if (vars.length < 3) continue
    const selector = m[1].trim().replace(/\s+/g, " ")
    if (selector.startsWith("@")) continue
    const inMedia = media.find((x) => m.index > x.at && m.index < x.end)
    out.push({ selector, scheme: inMedia?.scheme, vars: vars.map((v) => ({ name: v[1], value: v[2].trim() })) })
  }
  return out
}
function blockEnd(s, open) {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    if (s[i] === "{") depth++
    else if (s[i] === "}" && --depth === 0) return i
  }
  return s.length
}

/**
 * Themes from the variable blocks. The app-wide one is :root (or html, or @theme for Tailwind); a block for the same
 * root with a dark marker is an appearance of it; a block on another selector (".developer-panel") is a theme of
 * its own, for the part of the app inside it.
 */
/** [data-theme="alder"] (or :root[data-brand=x]): an attribute that names a brand, not a light or dark mode. */
const brandOf = (s) => {
  const m = s.match(/^(?::root|html)?\[(data-[\w-]+)=["']?([\w-]+)["']?\]$/)
  return m && !/^(dark|light)$/.test(m[2]) ? { attr: m[1], value: m[2] } : null
}
const titleOf = (v) => v.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase())

export function detectThemes(cssFiles, repo) {
  const blocks = cssFiles.flatMap((f) => variableBlocks(read(f)).map((b) => ({ ...b, file: path.relative(repo, f) })))
  const isRoot = (s) => /^(:root|html|:host)$/.test(s)
  const darkOf = (s) => {
    let m = s.match(/^(?::root|html)?\s*\[data-(theme|mode|color-scheme|appearance)=["']?(dark|light)["']?\]$/) || s.match(/^(?::root|html)\[data-(theme|mode|color-scheme|appearance)=["']?(dark|light)["']?\]/)
    if (m) return { attrs: { [`data-${m[1]}`]: m[2] }, scheme: m[2] }
    m = s.match(/^(?:html|:root)?\.(dark|light)$|^(?:html|:root)\.(dark|light)\b/)
    if (m) return { attrs: { class: m[1] ?? m[2] }, scheme: m[1] ?? m[2] }
    return null
  }
  const themes = []
  const root = blocks.filter((b) => b.selector.split(",").some((s) => isRoot(s.trim())) && !b.scheme)
  const appearances = []
  const darkBlocks = blocks.filter((b) => b.scheme || b.selector.split(",").some((s) => darkOf(s.trim())))
  if (root.length) {
    const attrName = darkBlocks.map((b) => darkOf(b.selector.split(",")[0].trim())?.attrs).find(Boolean)
    const lightAttrs = attrName ? Object.fromEntries(Object.entries(attrName).map(([k]) => [k, k === "class" ? "" : "light"])) : undefined
    appearances.push({ id: "light", name: "Light", selector: root[0].selector.split(",")[0].trim(), ...(darkBlocks.length && lightAttrs ? { attrs: lightAttrs } : {}) })
    for (const b of darkBlocks) {
      const d = darkOf(b.selector.split(",")[0].trim())
      const scheme = d?.scheme ?? b.scheme
      if (scheme !== "dark" || appearances.some((a) => a.id === "dark")) continue
      appearances.push({ id: "dark", name: "Dark", selector: b.scheme ? `@media (prefers-color-scheme: dark) ${b.selector}` : b.selector.split(",")[0].trim(), ...(d ? { attrs: d.attrs } : { scheme: "dark" }) })
    }
    // brands on the same root: [data-theme="alder"] redefines the app's variables for one tenant, as an appearance
    // the canvas switches to (the root's own [data-theme="x"], when it names one, is the default brand)
    const rootNames0 = new Set(root.flatMap((b) => b.vars.map((v) => v.name)))
    const brands = blocks.filter((b) => !b.scheme && !root.includes(b) && !darkBlocks.includes(b) && brandOf(b.selector.split(",")[0].trim()) && b.vars.filter((v) => rootNames0.has(v.name)).length >= 3)
    if (brands.length) {
      const first = brandOf(brands[0].selector.split(",")[0].trim())
      const own = root.flatMap((r) => r.selector.split(",")).map((x) => brandOf(x.trim())).find((b) => b && b.attr === first.attr)
      appearances[0] = { ...appearances[0], ...(own ? { id: own.value, name: titleOf(own.value), attrs: { ...appearances[0].attrs, [own.attr]: own.value } } : { attrs: { ...appearances[0].attrs, [first.attr]: "" } }) }
      for (const b of brands) {
        const d = brandOf(b.selector.split(",")[0].trim())
        if (appearances.some((a) => a.id === d.value)) continue
        appearances.push({ id: d.value, name: titleOf(d.value), selector: b.selector.split(",")[0].trim(), attrs: { [d.attr]: d.value } })
      }
    }
    themes.push({ id: "app", name: "App", scope: ":root", ...(appearances.length > 1 ? { appearances } : {}) })
  }
  // other scopes: a class or id that redefines several of the app's variables (or many of its own)
  const rootNames = new Set(root.flatMap((b) => b.vars.map((v) => v.name)))
  for (const b of blocks) {
    if (b.scheme || root.includes(b) || darkBlocks.includes(b)) continue
    const sel = b.selector.split(",")[0].trim()
    if (!/^[.#][\w-]+$/.test(sel)) continue
    const shared = b.vars.filter((v) => rootNames.has(v.name)).length
    if (shared < 3 && b.vars.length < 6) continue
    if (themes.some((t) => t.scope === sel)) continue
    const name = sel.replace(/^[.#]/, "").replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase())
    themes.push({ id: sel.replace(/^[.#]/, ""), name, scope: sel })
  }
  return { themes, blocks }
}

/** next/font in the app's layout: the same families from Google Fonts, under the variables the app expects. */
function nextFonts(repo) {
  const layout = ["app", "src/app"].flatMap((d) => [path.join(repo, d, "layout.tsx"), path.join(repo, d, "layout.jsx")]).find(fs.existsSync)
  const text = read(layout)
  const fonts = []
  for (const m of text.matchAll(/const\s+\w+\s*=\s*([A-Z][\w]*)\(\s*{([\s\S]*?)}\s*\)/g)) {
    const family = m[1].replace(/_/g, " ")
    const variable = m[2].match(/variable\s*:\s*["'](--[\w-]+)["']/)?.[1]
    if (new RegExp(`import\\s*{[^}]*\\b${m[1]}\\b[^}]*}\\s*from\\s*["']next/font/google["']`).test(text)) fonts.push({ family, variable })
  }
  return fonts
}

/** Path aliases in a Vite config: { "@": "src", "~": "app" } (folders from the repo root). */
export function viteAliasesOf(text) {
  const out = {}
  const code = text.replace(/\/\/[^\n]*/g, "")
  const at = code.search(/\balias\s*:/)
  if (at < 0) return out
  const block = code.slice(at, at + 1500)
  // each key, and what follows it up to the next key: the first path literal there is where it points
  const keys = [...block.matchAll(/(?:["']([@~#$][\w-]*)["']\s*:|find\s*:\s*["']([@~#$][\w-]*)["'])/g)]
  const pairs = keys.map((m, i) => [m[1] ?? m[2], block.slice(m.index + m[0].length, keys[i + 1]?.index ?? m.index + 300)])
  for (const [key, expr] of pairs) {
    const to = [...expr.matchAll(/["'](\.{0,2}\/?[\w./-]+)["']/g)].map((m) => m[1]).find((x) => !/^(path|url|node:)/.test(x))
    const dir = to?.replace(/^\.?\//, "").replace(/\/$/, "")
    if (dir && !dir.startsWith("..") && !(key in out)) out[key] = dir
  }
  return out
}

export function detect(repo, { id: wantId, url } = {}) {
  const notes = []
  const pkg = json(path.join(repo, "package.json")) ?? {}
  // peerDependencies too: a Figma Make export lists react and react-dom only there
  const deps = { ...(pkg.peerDependencies ?? {}), ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) }
  const has = (d) => d in deps
  const name = path.basename(repo)
  const id = (wantId ?? name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  const react = has("react")
  const framework = has("next") ? "next" : has("vite") ? "vite" : react ? "react" : "page"
  notes.push(react ? `React app (${framework === "next" ? "Next.js" : framework === "vite" ? "Vite" : "React"}).` : "No React: a page project (the app's own HTML, CSS and scripts run in each frame).")
  const exists = (p) => fs.existsSync(path.join(repo, p))
  let defaultBranch = "main"
  try {
    defaultBranch = execSync("git rev-parse --abbrev-ref origin/HEAD", { cwd: repo }).toString().trim().replace(/^origin\//, "") || "main"
  } catch {
    /* no remote HEAD */
  }

  const config = { id, name: pkg.name && !/demo|app$/.test(pkg.name) ? pkg.name : name, repo: "", generated: { by: "scripts/onboard", at: new Date().toISOString(), from: url ?? repo } }

  /* ── checks the repo runs ── */
  const checks = []
  const checkLinks = []
  if (react) {
    checkLinks.push("node_modules")
    const tsconfigs = ["tsconfig.app.json", "tsconfig.json"].filter(exists)
    if (has("typescript") && tsconfigs.length) {
      // a solution tsconfig (references only) checks nothing itself: use the app's own
      const main = json(path.join(repo, "tsconfig.json"))
      const p = main?.references?.length && !main?.include?.length && exists("tsconfig.app.json") ? "tsconfig.app.json" : tsconfigs.includes("tsconfig.json") ? "tsconfig.json" : tsconfigs[0]
      checks.push({ name: "TypeScript", run: ["npx", "tsc", "--noEmit", "--incremental", "false", "-p", p] })
    }
    if (["eslint.config.js", "eslint.config.mjs", "eslint.config.ts", ".eslintrc.json", ".eslintrc.js", ".eslintrc.cjs"].some(exists) && has("eslint")) checks.push({ name: "ESLint", run: ["npx", "eslint", "{files}"] })
    if (has("vitest")) checks.push({ name: "Tests", run: ["npx", "vitest", "run"] })
    else if (has("jest")) checks.push({ name: "Tests", run: ["npx", "jest"] })
  }
  const py = exists("requirements.txt") || exists("pyproject.toml")
  if (py && exists("tests")) {
    checkLinks.push(".venv")
    const pytest = /pytest/.test(read(path.join(repo, "requirements.txt")) + read(path.join(repo, "pyproject.toml")))
    checks.push({ name: "Python tests", run: pytest ? [".venv/bin/python", "-m", "pytest", "-q"] : [".venv/bin/python", "-m", "unittest", "discover", "-s", "tests", "-q"] })
  }

  /* ── styles and themes ── */
  const cssFiles = walk(repo, (f) => f.endsWith(".css"))
  const { themes } = detectThemes(cssFiles, repo)
  const rootCss = cssFiles.find((f) => /:root\s*{|@theme\b/.test(read(f)))
  const tailwind = has("tailwindcss") || cssFiles.some((f) => /@import\s+["']tailwindcss["']|@tailwind\s+base/.test(read(f)))
  const cssInJs = ["@emotion/react", "@emotion/styled", "styled-components", "@stitches/react"].some(has)
  const styling = tailwind ? "tailwind" : cssInJs ? "css-in-js" : "css"
  notes.push(`Styling: ${styling === "tailwind" ? "Tailwind" : styling === "css-in-js" ? "CSS-in-JS" : "plain CSS"}.`)
  // Tailwind v3 keeps its theme in tailwind.config.js: the canvas (Tailwind v4) loads it with @config
  const twConfig = ["tailwind.config.js", "tailwind.config.ts", "tailwind.config.cjs", "tailwind.config.mjs"].find(exists)
  if (tailwind && twConfig) {
    config.tailwindConfig = twConfig
    notes.push(`Tailwind's theme is in ${twConfig} (Tailwind v3): the canvas loads it as it is.`)
  }
  if (themes.length) notes.push(`Themes: ${themes.map((t) => `${t.name} on ${t.scope}${t.appearances ? ` (${t.appearances.map((a) => a.name).join(", ")})` : ""}`).join("; ")}.`)

  if (react) {
    /* ── where code lives ── */
    const tsc = [json(path.join(repo, "tsconfig.app.json")), json(path.join(repo, "tsconfig.json"))].filter(Boolean)
    const viteCfg = ["vite.config.ts", "vite.config.js", "vite.config.mjs", "vite.config.mts"].map((f) => read(path.join(repo, f))).join("\n")
    // aliases set in vite.config only (a Figma Make export has no tsconfig): "@": path.resolve(__dirname, "./src"),
    // { find: "@", replacement: "/src" }, "~": fileURLToPath(new URL("./app", import.meta.url))
    const viteAliases = viteAliasesOf(viteCfg)
    const alias = tsc.map((t) => t.compilerOptions?.paths?.["@/*"]?.[0]).find(Boolean)
    config.aliasRoot = alias ? alias.replace(/^\.\//, "").replace(/\/?\*$/, "") : (viteAliases["@"] ?? (framework === "vite" ? "src" : ""))
    // other aliases ("~/*": ["./src/*"]): prefix → folder
    const paths = Object.assign({}, ...tsc.map((t) => t.compilerOptions?.paths ?? {}).reverse())
    const aliases = Object.fromEntries(Object.entries(paths).filter(([k, v]) => k.endsWith("/*") && k !== "@/*" && Array.isArray(v) && v[0]?.endsWith("/*")).map(([k, v]) => [k.slice(0, -1), v[0].replace(/^\.\//, "").slice(0, -2)]))
    for (const [k, v] of Object.entries(viteAliases)) if (k !== "@" && !(`${k}/` in aliases)) aliases[`${k}/`] = v
    if (Object.keys(aliases).length) config.aliases = aliases
    const jsxSource = tsc.map((t) => t.compilerOptions?.jsxImportSource).find(Boolean) ?? viteCfg.match(/jsxImportSource\s*:\s*["']([^"']+)["']/)?.[1]
    if (jsxSource && jsxSource !== "react") config.jsxImportSource = jsxSource
    // the global stylesheet the app loads
    const entry = framework === "next" ? ["app", "src/app"].map((d) => path.join(repo, d, "layout.tsx")).concat(["app", "src/app"].map((d) => path.join(repo, d, "layout.jsx"))).find(fs.existsSync) : (appEntry(repo) ?? ["src/main.tsx", "src/main.jsx", "src/index.tsx", "src/index.jsx", "src/index.js"].map((f) => path.join(repo, f)).find(fs.existsSync))
    const viaAlias = (spec) => {
      for (const [prefix, dir] of Object.entries({ "@/": config.aliasRoot ?? "", ...(config.aliases ?? {}) })) if (spec.startsWith(prefix)) return path.join(repo, dir, spec.slice(prefix.length))
      return path.resolve(path.dirname(entry ?? repo), spec)
    }
    const imported = [...read(entry).matchAll(/import\s+["']([^"']+\.css)["']/g)].map((m) => viaAlias(m[1])).find(fs.existsSync)
    const css = imported ?? rootCss
    if (css) config.css = path.relative(repo, css)
    if (exists("public")) config.publicDir = "public"
    config.sourceDirs = ["src", "app", "components", "pages"].filter((d) => exists(d) && walk(path.join(repo, d), (f) => /\.(tsx|jsx)$/.test(f)).length)
    if (framework === "next" && config.sourceDirs.includes("app") && config.sourceDirs.includes("components")) config.sourceDirs = config.sourceDirs.filter((d) => d !== "app").concat("app")
    // a shadcn kit copied in but barely used is noise on the canvas: left out, and said so
    const kit = json(path.join(repo, "components.json"))?.aliases?.ui?.replace(/^@\//, "")
    if (kit && exists(kit)) {
      const kitAlias = new RegExp(`from\\s+["']@/${kit.replace(/\//g, "\\/")}/`)
      const users = config.sourceDirs.flatMap((d) => walk(path.join(repo, d), (f) => /\.(tsx|ts)$/.test(f) && !f.includes(path.join(repo, kit)))).filter((f) => kitAlias.test(read(f)))
      if (users.length <= 2) {
        config.unusedKit = kit
        config.exclude = [kit]
        notes.push(`${kit} is a component kit used by ${users.length} file${users.length === 1 ? "" : "s"}: left off the canvas.`)
      }
    }
    if (styling === "css-in-js") {
      // a module of colour constants (export const PRIMARY = "#...") is the theme
      const consts = config.sourceDirs.flatMap((d) => walk(path.join(repo, d), (f) => /\.(ts|js)$/.test(f))).map((f) => ({ f, n: (read(f).match(/^export const [A-Z][A-Z0-9_]*\s*=\s*["'`]#[0-9a-fA-F]{3,8}["'`]/gm) ?? []).length })).sort((a, b) => b.n - a.n)[0]
      if (consts?.n >= 2) {
        config.tokensFrom = path.relative(repo, consts.f)
        notes.push(`Colour constants in ${config.tokensFrom}.`)
      }
    }
    // modules the canvas cannot run well (3D scenes, maps of the world): shown as a placeholder
    const heavy = config.sourceDirs.flatMap((d) => walk(path.join(repo, d), (f) => /\.(tsx|jsx)$/.test(f))).filter((f) => /from\s+["'](three|@react-three\/[\w-]+)["']/.test(read(f)))
    if (heavy.length) config.stubs = Object.fromEntries(heavy.map((f) => [path.relative(repo, f), `src/projects/${id}/stubs/${path.basename(f).replace(/\.(t|j)sx$/, ".tsx")}`]))
    if (heavy.length) notes.push(`${heavy.length} 3D module${heavy.length > 1 ? "s" : ""} shown as placeholders: ${heavy.map((f) => path.relative(repo, f)).join(", ")}.`)
    if (framework === "next") config.fonts = nextFonts(repo)
    // web fonts the app links outside its CSS (index.html, a TanStack root route's head): frames load only the CSS
    const fontLinks = [read(path.join(repo, "index.html")), ...config.sourceDirs.flatMap((d) => walk(path.join(repo, d), (f) => /__root\.(t|j)sx$|root\.(t|j)sx$/.test(f))).map(read)]
      .flatMap((t) => [...t.matchAll(/["'](https:\/\/(?:fonts\.googleapis\.com|fonts\.bunny\.net|use\.typekit\.net|api\.fontshare\.com)\/[^"']+)["']/g)].map((m) => m[1].replace(/&amp;/g, "&")))
      .filter((u) => !/fonts\.googleapis\.com\/?$/.test(u))
    if (fontLinks.length) config.fontLinks = [...new Set(fontLinks)]
    // the app's own package versions, bundled for its frames (server/repo-deps.ts), so it renders as it does for its users
    config.deps = "own"
  } else {
    /* ── page project ── */
    // a server's templates (Flask, Django, Jinja: {% … %}, {{ … }}) are not pages until its server fills them in
    const template = (f) => /\{%[\s\S]*?%\}|\{\{[^}]*\}\}/.test(read(f))
    const byDepth = (a, b) => a.split(path.sep).length - b.split(path.sep).length
    const found = walk(repo, (f) => f.endsWith(".html") && !/node_modules|docs|tests?\//.test(f)).sort(byDepth)
    let htmls = found.filter((f) => !template(f))
    // only a built site in the repo (dist/, build/, out/): shown as it is
    if (!htmls.length)
      for (const d of ["dist", "build", "out", "public"]) {
        const built = exists(d) ? fs.readdirSync(path.join(repo, d)).filter((f) => f.endsWith(".html")).map((f) => path.join(repo, d, f)) : []
        if (built.length) {
          htmls = built.sort((a, b) => (path.basename(a) === "index.html" ? -1 : path.basename(b) === "index.html" ? 1 : 0))
          notes.push(`Only a built site is in the repo (${d}/): the canvas shows it as it is.`)
          break
        }
      }
    const html = htmls.find((f) => /<script[^>]+src=/.test(read(f)) && path.basename(f) === "index.html") ?? htmls.find((f) => /<script[^>]+src=/.test(read(f))) ?? htmls[0]
    if (!html && found.length)
      throw new Error(`Out of scope: a server-rendered app. Its pages are templates (${path.relative(repo, found[0])}) that only become pages when its server fills them in, so there is no front end the canvas can show on its own.`)
    if (!html) throw new Error("Out of scope: no front end found. The repo has no React app and no HTML page (a backend, a library or scripts), so there is nothing for the canvas to show.")
    const page = read(html)
    const refs = [...page.matchAll(/<(?:link[^>]+href|script[^>]+src)=["']([^"'?#]+)/g)].map((m) => m[1]).filter((u) => !/^https?:/.test(u) && /\.(css|js)$/.test(u))
    // where the page's URLs point in the repo: "/static/styles.css" → web/styles.css
    const mount = {}
    const files = [path.relative(repo, html)]
    for (const u of refs) {
      const base = path.basename(u)
      const found = walk(repo, (f) => path.basename(f) === base && !f.includes("node_modules")).find((f) => f.endsWith(u.replace(/^\/[^/]+\//, "")) || f.endsWith(u.replace(/^\//, ""))) ?? walk(repo, (f) => path.basename(f) === base)[0]
      if (!found) continue
      const rel = path.relative(repo, found)
      files.push(rel)
      // as the browser asks for it: the page is served at "/", so "./static/" and "static/" are "/static/"
      const prefix = u.slice(0, u.length - base.length).replace(/^\.\//, "/").replace(/^(?!\/)(?=.)/, "/")
      const dir = rel.slice(0, rel.length - base.length)
      if (prefix && !mount[prefix]) mount[prefix] = dir
    }
    config.kind = "page"
    // a Vite page app's "@/" (a Vue app's imports): where its vite.config points it
    const pageAlias = viteAliasesOf(["vite.config.ts", "vite.config.js", "vite.config.mjs", "vite.config.mts"].map((f) => read(path.join(repo, f))).join("\n"))
    if (pageAlias["@"]) config.aliasRoot = pageAlias["@"]
    // a page app with packages of its own (a Vite app: Vue, three): one bundle of them, so every module gets the same
    // copy (Vue and vue-router each with their own Vue would render nothing)
    if (Object.keys(pkg.dependencies ?? {}).length) config.deps = "own"
    config.page = { html: path.relative(repo, html), mount, files: [...new Set(files)], fixtures: `src/projects/${id}/fixtures` }
    config.css = files.find((f) => f.endsWith(".css")) ?? ""
    config.sourceDirs = [path.dirname(path.relative(repo, html))]
    config.library = []
    if (files.some((f) => f.endsWith(".js"))) checks.push({ name: "JavaScript syntax", run: ["sh", "-c", `for f in ${[...new Set(files.filter((f) => f.endsWith(".js")).map((f) => path.dirname(f)))].map((d) => `${d}/*.js`).join(" ")}; do node --check "$f" || exit 1; done`] })
    notes.push(`The page is ${config.page.html}, with ${files.length - 1} stylesheets and scripts.`)
  }
  if (themes.length) config.themes = themes.map((t) => ({ ...t, appearances: t.appearances?.map(({ scheme, ...a }) => ({ ...a, ...(scheme ? { scheme } : {}) })) }))
  if (["PRODUCT.md", "DESIGN.md", "design.md"].some(exists)) {
    config.rules = ["PRODUCT.md", "DESIGN.md", "design.md"].find(exists)
    notes.push(`${config.rules} holds the product's design rules: its 44px targets and 12px minimum text apply.`)
  }
  config.watch = { branch: defaultBranch, intervalSec: 20 }
  config.autofix = { styling }
  config.checks = checks
  if (checkLinks.length) config.checkLinks = checkLinks
  notes.push(checks.length ? `Repo checks: ${checks.map((c) => c.name).join(", ")}.` : "No checks found in the repo (types, lint or tests): branches are applied without them.")
  return { config, notes, react, framework, styling, py }
}

/**
 * A monorepo's apps: workspace packages (npm/yarn "workspaces", pnpm-workspace.yaml) that are apps (Next.js, or Vite
 * with an index.html), not libraries. [] when the repo is not a monorepo.
 */
/** Every workspace package of a monorepo: its folder and name. */
export function listWorkspaces(repo) {
  const pkg = json(path.join(repo, "package.json")) ?? {}
  const globs = [...(Array.isArray(pkg.workspaces) ? pkg.workspaces : (pkg.workspaces?.packages ?? []))]
  for (const m of read(path.join(repo, "pnpm-workspace.yaml")).matchAll(/^\s*-\s*["']?([^"'\n#]+?)["']?\s*$/gm)) globs.push(m[1].trim())
  const dirs = new Set()
  for (const g of globs.filter((x) => !x.startsWith("!"))) {
    const base = g.replace(/\/\*\*?$/, "")
    if (g.endsWith("*")) {
      const parent = path.join(repo, base)
      if (fs.existsSync(parent)) for (const d of fs.readdirSync(parent, { withFileTypes: true })) if (d.isDirectory()) dirs.add(path.join(base, d.name))
    } else dirs.add(base)
  }
  return [...dirs].filter((d) => fs.existsSync(path.join(repo, d, "package.json"))).map((d) => ({ dir: d, name: json(path.join(repo, d, "package.json"))?.name }))
}

export function listApps(repo) {
  const pkg = json(path.join(repo, "package.json")) ?? {}
  const globs = [...(Array.isArray(pkg.workspaces) ? pkg.workspaces : (pkg.workspaces?.packages ?? []))]
  const pnpm = read(path.join(repo, "pnpm-workspace.yaml"))
  for (const m of pnpm.matchAll(/^\s*-\s*["']?([^"'\n#]+?)["']?\s*$/gm)) globs.push(m[1].trim())
  if (!globs.length) return nestedApps(repo)
  const dirs = new Set()
  for (const g of globs.filter((x) => !x.startsWith("!"))) {
    const base = g.replace(/\/\*\*?$/, "")
    if (g.endsWith("*")) {
      const parent = path.join(repo, base)
      if (fs.existsSync(parent)) for (const d of fs.readdirSync(parent, { withFileTypes: true })) if (d.isDirectory()) dirs.add(path.join(base, d.name))
    } else dirs.add(base)
  }
  return [...dirs]
    .filter((d) => fs.existsSync(path.join(repo, d, "package.json")))
    .map((d) => {
      const p = json(path.join(repo, d, "package.json")) ?? {}
      const deps = { ...(p.peerDependencies ?? {}), ...(p.dependencies ?? {}), ...(p.devDependencies ?? {}) }
      const kind = "next" in deps ? "Next.js" : "vite" in deps && fs.existsSync(path.join(repo, d, "index.html")) ? "Vite" : "react-scripts" in deps ? "Create React App" : null
      return kind ? { dir: d, name: p.name ?? path.basename(d), kind, react: "react" in deps } : null
    })
    .filter(Boolean)
}

/**
 * An app in a folder of a repo that is not a workspace (site/, frontend/, web/app/): the repo's root is not an app
 * itself (no React, Next.js or Vite of its own), and a folder one or two levels down is. [] otherwise.
 */
function nestedApps(repo) {
  const isApp = (dir) => {
    const p = json(path.join(dir, "package.json"))
    if (!p) return null
    const deps = { ...(p.peerDependencies ?? {}), ...(p.dependencies ?? {}), ...(p.devDependencies ?? {}) }
    return "next" in deps ? "Next.js" : ("vite" in deps || "react" in deps) && fs.existsSync(path.join(dir, "index.html")) ? "Vite" : "react-scripts" in deps ? "Create React App" : null
  }
  if (isApp(repo) || json(path.join(repo, "package.json"))?.dependencies?.react) return []
  const found = []
  const look = (dir, depth) => {
    for (const d of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
      if (!d.isDirectory() || SKIP.has(d.name) || d.name.startsWith(".")) continue
      const sub = path.join(dir, d.name)
      const kind = isApp(sub)
      if (kind) found.push({ dir: path.relative(repo, sub).split(path.sep).join("/"), name: json(path.join(sub, "package.json"))?.name ?? d.name, kind, react: kind !== null })
      else if (depth < 2) look(sub, depth + 1)
    }
  }
  look(repo, 1)
  return found
}

/**
 * Detect one app of a monorepo: the detection runs in the app's folder, and every path it found is then made relative
 * to the repo root (where git, the canvas branches and the scan work), with the repo's checks run in the app's folder.
 */
export function detectApp(repo, appDir, opts) {
  const d = detect(path.join(repo, appDir), opts)
  const c = d.config
  const at = (p) => (p === undefined || p === null ? p : path.posix.join(appDir, p))
  for (const k of ["css", "tokensFrom", "tailwindConfig", "rules", "unusedKit", "publicDir"]) if (c[k]) c[k] = at(c[k])
  if (c.aliasRoot !== undefined) c.aliasRoot = at(c.aliasRoot)
  if (c.aliases) c.aliases = Object.fromEntries(Object.entries(c.aliases).map(([k, v]) => [k, at(v)]))
  for (const k of ["sourceDirs", "exclude"]) if (c[k]) c[k] = c[k].map(at)
  if (c.stubs) c.stubs = Object.fromEntries(Object.entries(c.stubs).map(([from, to]) => [at(from), to]))
  if (c.page) c.page = { ...c.page, html: at(c.page.html), files: c.page.files.map(at), mount: Object.fromEntries(Object.entries(c.page.mount).map(([u, dir]) => [u, at(dir)])) }
  c.checks = (c.checks ?? []).map((x) => ({ ...x, cwd: appDir }))
  // packages are installed at the root and in the app (pnpm links an app's own into its folder)
  if (c.checkLinks) c.checkLinks = [...new Set(c.checkLinks.flatMap((l) => [l, at(l)]))]
  c.appDir = appDir
  // the workspace packages the app uses that hold components (a shared packages/ui): their code is the library
  const appPkg = json(path.join(repo, appDir, "package.json")) ?? {}
  const uses = new Set(Object.entries({ ...(appPkg.dependencies ?? {}), ...(appPkg.devDependencies ?? {}) }).filter(([, v]) => String(v).startsWith("workspace:")).map(([k]) => k))
  for (const w of listWorkspaces(repo).filter((w) => uses.has(w.name))) {
    const src = fs.existsSync(path.join(repo, w.dir, "src")) ? path.posix.join(w.dir, "src") : w.dir
    if (walk(path.join(repo, src), (f) => /\.(tsx|jsx)$/.test(f)).length) {
      c.sourceDirs = [...(c.sourceDirs ?? []), src]
      d.notes.push(`Shared components from ${w.name} (${src}).`)
    }
  }
  d.notes.unshift(`A monorepo: the canvas shows ${appDir}.`)
  // the default branch is the repo's
  try {
    c.watch.branch = execSync("git rev-parse --abbrev-ref origin/HEAD", { cwd: repo }).toString().trim().replace(/^origin\//, "") || c.watch.branch
  } catch {
    /* keep */
  }
  return d
}
