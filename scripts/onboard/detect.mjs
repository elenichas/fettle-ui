/**
 * Onboarding, step 1: what kind of repo is this? Reads files only (no code runs) and returns a config for
 * src/projects/<id>/config.json, plus notes on what it decided and why.
 */
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")
const json = (f) => {
  try {
    // tsconfig files allow comments and trailing commas
    return JSON.parse(read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1").replace(/,(\s*[}\]])/g, "$1"))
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
  const layout = walk(path.join(repo, "app"), (f) => /layout\.(t|j)sx?$/.test(f))[0]
  const text = read(layout)
  const fonts = []
  for (const m of text.matchAll(/const\s+\w+\s*=\s*([A-Z][\w]*)\(\s*{([\s\S]*?)}\s*\)/g)) {
    const family = m[1].replace(/_/g, " ")
    const variable = m[2].match(/variable\s*:\s*["'](--[\w-]+)["']/)?.[1]
    if (new RegExp(`import\\s*{[^}]*\\b${m[1]}\\b[^}]*}\\s*from\\s*["']next/font/google["']`).test(text)) fonts.push({ family, variable })
  }
  return fonts
}

export function detect(repo, { id: wantId, url } = {}) {
  const notes = []
  const pkg = json(path.join(repo, "package.json")) ?? {}
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) }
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
    const alias = tsc.map((t) => t.compilerOptions?.paths?.["@/*"]?.[0]).find(Boolean)
    config.aliasRoot = alias ? alias.replace(/^\.\//, "").replace(/\/?\*$/, "") : framework === "vite" ? "src" : ""
    const viteCfg = ["vite.config.ts", "vite.config.js", "vite.config.mjs"].map((f) => read(path.join(repo, f))).join("\n")
    const jsxSource = tsc.map((t) => t.compilerOptions?.jsxImportSource).find(Boolean) ?? viteCfg.match(/jsxImportSource\s*:\s*["']([^"']+)["']/)?.[1]
    if (jsxSource && jsxSource !== "react") config.jsxImportSource = jsxSource
    // the global stylesheet the app loads
    const entry = framework === "next" ? walk(path.join(repo, "app"), (f) => /layout\.(t|j)sx?$/.test(f))[0] : ["src/main.tsx", "src/main.jsx", "src/index.tsx"].map((f) => path.join(repo, f)).find(fs.existsSync)
    const imported = [...read(entry).matchAll(/import\s+["']([^"']+\.css)["']/g)].map((m) => path.resolve(path.dirname(entry ?? repo), m[1])).find(fs.existsSync)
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
  } else {
    /* ── page project ── */
    const htmls = walk(repo, (f) => f.endsWith(".html") && !/node_modules|docs|tests?\//.test(f)).sort((a, b) => a.split(path.sep).length - b.split(path.sep).length)
    const html = htmls.find((f) => /<script[^>]+src=/.test(read(f))) ?? htmls[0]
    if (!html) throw new Error("No React and no HTML page found: the canvas does not know how to show this repo.")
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
      const prefix = u.slice(0, u.length - base.length)
      const dir = rel.slice(0, rel.length - base.length)
      if (prefix && !mount[prefix]) mount[prefix] = dir
    }
    config.kind = "page"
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
