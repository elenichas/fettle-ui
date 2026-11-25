/**
 * A React Router app on the canvas, without AI.
 *
 * An app that routes with React Router mounts itself on the page's address: `<BrowserRouter>` (or
 * `createBrowserRouter`) in its entry file, around its providers and its routes. In a preview frame the address is the
 * canvas's, so nothing would match. This writes `router-app.tsx` for the project: the app's own entry, copied, with
 * three changes and nothing else:
 *
 * - the browser router becomes a memory router that starts at the screen's route;
 * - the line that mounts the app on the page is dropped, and what it mounted is the module's default export;
 * - its imports point at the repo (`@repo/<id>/…`), and stylesheet imports are left out (the canvas loads the app's CSS).
 *
 * It also exports the app's providers on their own (`CanvasProviders`: everything the app wraps around its routes: the
 * router, a store, Suspense), so a component shown alone gets the context it expects ("Store unavailable" otherwise).
 *
 * The app's routes are read from the same file: each `path` without a parameter is a screen, and the file its element
 * comes from is where the links between screens are read (next-routes.mjs › linkFlows).
 */
import fs from "node:fs"
import path from "node:path"
import { parseAst } from "vite"

const ROUTERS = ["BrowserRouter", "HashRouter", "createBrowserRouter", "createHashRouter"]
/** Where "@/" points, from the repo root: a monorepo app's alias root already starts with its folder (detectApp). */
const aliasDir = (config) => {
  const a = config.aliasRoot ?? ""
  return config.appDir && !(a + "/").startsWith(config.appDir + "/") ? path.posix.join(config.appDir, a) : a
}
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name === "node_modules" || d.name.startsWith(".")) continue
    const f = path.join(dir, d.name)
    if (d.isDirectory()) walk(f, out)
    else if (/\.(tsx|jsx)$/.test(d.name)) out.push(f)
  }
  return out
}

/** The text between a "(" at `open` and its matching ")". */
function balanced(text, open) {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++
    else if (text[i] === ")" && --depth === 0) return text.slice(open + 1, i)
  }
  return null
}
/** The first of a call's arguments (split at a comma that is not inside brackets, JSX or a string). */
function firstArg(args) {
  let depth = 0
  let quote = ""
  for (let i = 0; i < args.length; i++) {
    const c = args[i]
    if (quote) {
      if (c === quote && args[i - 1] !== "\\") quote = ""
    } else if (c === '"' || c === "'" || c === "`") quote = c
    else if ("([{<".includes(c)) depth++
    else if (")]}>".includes(c)) depth--
    else if (c === "," && depth <= 0) return args.slice(0, i)
  }
  return args
}

/**
 * Where a file mounts the app, and what it mounts: `createRoot(el).render(<App />)`, `ReactDOM.render(…)`, or
 * `const root = createRoot(el)` then `root.render(<App />)` (the root's declaration goes too: its element is the page's).
 */
function mountOf(text, body) {
  const rootDecl = body.find((n) => n.type === "VariableDeclaration" && n.declarations.length === 1 && /\b(createRoot|hydrateRoot)\s*\(/.test(text.slice(n.start, n.end)))
  const rootVar = rootDecl?.declarations[0]?.id?.name
  const mount = body.find(
    (n) =>
      n.type === "ExpressionStatement" &&
      (/\b(createRoot|hydrateRoot)\s*\(|ReactDOM\.render\s*\(/.test(text.slice(n.start, n.end)) || (rootVar && new RegExp(`^\\s*${rootVar}\\.render\\s*\\(`).test(text.slice(n.start, n.end)))),
  )
  let rendered = null
  if (mount) {
    const m = text.slice(mount.start, mount.end)
    const at = m.search(/\.render\s*\(|hydrateRoot\s*\(/)
    const args = at >= 0 ? balanced(m, m.indexOf("(", at)) : null
    if (args) rendered = /hydrateRoot/.test(m.slice(at, at + 12)) ? args.split(",").slice(1).join(",").trim() : firstArg(args).trim().replace(/,\s*$/, "")
  }
  return { rootDecl, mount, rendered }
}
const langOf = (f) => (/\.tsx$/.test(f) ? "tsx" : /\.ts$/.test(f) ? "ts" : "jsx")

/** The module index.html loads (Vite), else the usual entry files (Create React App and others). */
export function appEntry(base) {
  const script = read(path.join(base, "index.html")).match(/<script[^>]*type=["']module["'][^>]*src=["']\/?([^"'?#]+\.(?:t|j)sx?)["']/)?.[1]
  return [script, "src/main.tsx", "src/main.jsx", "src/index.tsx", "src/index.jsx", "src/main.ts", "src/main.js", "src/index.js", "src/index.ts"]
    .filter(Boolean)
    .map((f) => path.join(base, f))
    .find((f) => fs.existsSync(f) && /\b(createRoot|hydrateRoot|ReactDOM\.render)\b/.test(read(f)))
}

/**
 * @returns {null | { entry: string, source: string, routes: Array<{ path: string, page: string, layouts: string[] }>, redirects: string[], dynamic: string[] }}
 */
export function routerApp(repo, config) {
  const base = path.join(repo, config.appDir ?? "")
  const files = [...new Set([...(config.sourceDirs ?? []).flatMap((d) => walk(path.join(base, d))), ...walk(path.join(base, "src"))])]
  // the file with the router; without one, the app's entry (index.html's module script, or main/index.tsx): the
  // app is then one screen, its entry copied the same way, so it shows on the canvas without AI
  const entryAbs =
    files.filter((f) => new RegExp(`\\b(${ROUTERS.join("|")})\\b`).test(read(f))).sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || a.localeCompare(b))[0] ??
    appEntry(base)
  if (!entryAbs) return null
  const entry = path.relative(repo, entryAbs).split(path.sep).join("/")
  const text = read(entryAbs)
  let body
  try {
    // .js and .jsx may hold JSX (Create React App writes it in .js)
    body = parseAst(text, { lang: /\.tsx$/.test(entry) ? "tsx" : /\.ts$/.test(entry) ? "ts" : "jsx" }).body
  } catch {
    return null
  }

  const toRepo = (spec) => {
    if (spec.startsWith("@/")) return `@repo/${config.id}/${path.posix.join(aliasDir(config), spec.slice(2))}`
    if (spec.startsWith(".")) return `@repo/${config.id}/${path.posix.join(path.posix.dirname(entry), spec)}`
    return spec
  }
  /** Where a local import lives in the repo (for a route's page file). */
  const fileOf = (spec) => {
    const rel = spec.startsWith("@/") ? path.posix.join(aliasDir(config), spec.slice(2)) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(entry), spec) : null
    if (!rel) return null
    return ["", ".tsx", ".jsx", ".ts", ".js", "/index.tsx", "/index.jsx"].map((x) => rel + x).find((f) => fs.existsSync(path.join(repo, f)) && fs.statSync(path.join(repo, f)).isFile()) ?? null
  }

  let routerModule = "react-router"
  const used = new Set()
  const fromFile = new Map() // a component's name → the repo file it comes from
  const imports = []
  for (const n of body.filter((x) => x.type === "ImportDeclaration")) {
    const spec = n.source.value
    if (/\.(css|scss|sass|less|styl)(\?.*)?$/.test(spec)) continue
    let code = text.slice(n.start, n.end)
    if (/^react-router(-dom)?$/.test(spec)) {
      routerModule = spec
      // `BrowserRouter`, or `BrowserRouter as Router`: the stand-in takes the name the file uses
      for (const sp of n.specifiers ?? []) {
        const imported = sp.imported?.name
        if (!ROUTERS.includes(imported)) continue
        used.add(`${imported}:${sp.local.name}`)
        code = code.replace(new RegExp(`\\b${imported}\\b(\\s+as\\s+${sp.local.name}\\b)?\\s*,?\\s*`), "")
      }
      if (/import\s*\{\s*\}\s*from/.test(code)) continue
    }
    const file = fileOf(spec)
    if (file) for (const s of n.specifiers ?? []) fromFile.set(s.local.name, file)
    // (by pattern, not by offset: a router import may just have lost a name)
    imports.push(code.replace(/((?:from|import)\s*)(["'])[^"']+\2\s*;?\s*$/, (_m, lead) => `${lead}${JSON.stringify(toRepo(spec))}`))
  }
  // const Page = lazy(() => import("./pages/x")…): the name comes from that file too
  for (const m of text.matchAll(/(?:const|let)\s+([A-Z]\w*)\s*=[^;]*?\bimport\(\s*["']([^"']+)["']\s*\)/g)) {
    const file = fileOf(m[2])
    if (file) fromFile.set(m[1], file)
  }

  // the line that mounts the app, and what it mounts
  let { rootDecl, mount, rendered } = mountOf(text, body)
  // the entry's own default export (App.tsx holding the router): kept as a plain declaration, since the module's
  // default is CanvasApp; `export default App` on its own line is dropped
  const ownDefault = mount ? null : body.find((n) => n.type === "ExportDefaultDeclaration")
  const rest = body
    .filter((n) => n.type !== "ImportDeclaration" && n !== mount && !(mount && n === rootDecl) && !(n === ownDefault && n.declaration?.type === "Identifier"))
    .map((n) => (n === ownDefault ? text.slice(n.start, n.end).replace(/^export\s+default\s+/, "") : text.slice(n.start, n.end)))
    .join("\n\n")
    // lazy pages: import("./pages/x") points at the repo too
    .replace(/\bimport\(\s*(["'])([^"']+)\1\s*\)/g, (_m, _q, spec) => `import(${JSON.stringify(toRepo(spec))})`)
  if (!rendered) {
    // no mount here (the entry only renders <App />, the router lives in App): what this file exports is the app
    const exported = /export\s+default\s+(?:function\s+)?([A-Z]\w*)/.exec(text)?.[1] ?? /export\s+(?:function|const)\s+([A-Z]\w*)/.exec(text)?.[1]
    if (!exported) return null
    rendered = `<${exported} />`
  }

  // The router lives in App.tsx and the entry wraps <App /> in providers of its own (main.tsx:
  // <ThemeProvider><App /></ThemeProvider>): those wrap the copied app and its providers too, or a component that asks
  // for the theme has none. The entry's imports come along, pointing at the repo.
  let wrap = null
  const entryImports = []
  const mountFile = mount ? null : appEntry(base)
  if (mountFile && mountFile !== entryAbs) {
    const mtext = read(mountFile)
    let mbody = null
    try {
      mbody = parseAst(mtext, { lang: langOf(mountFile) }).body
    } catch {
      /* not parsed: no wrappers */
    }
    const mrel = path.relative(repo, mountFile).split(path.sep).join("/")
    const fromMount = (spec) => (spec.startsWith(".") ? path.posix.join(path.posix.dirname(mrel), spec) : null)
    const isRouterFile = (spec) => {
      const rel = fromMount(spec)
      return !!rel && ["", ".tsx", ".jsx", ".ts", ".js"].some((x) => rel + x === entry)
    }
    const appImport = mbody?.find((n) => n.type === "ImportDeclaration" && isRouterFile(n.source.value))
    const appName = appImport?.specifiers?.[0]?.local?.name
    const args = mbody && mountOf(mtext, mbody).rendered
    const tag = appName && new RegExp(`<${appName}\\b[^>]*/>`)
    if (args && tag && tag.test(args) && args.replace(tag, "").replace(/<\/?(React\.)?StrictMode>/g, "").trim()) {
      wrap = args.replace(tag, "{children}")
      const have = new Set(imports.join("\n").match(/\b[A-Za-z_$][\w$]*\b/g) ?? [])
      for (const n of mbody.filter((x) => x.type === "ImportDeclaration" && x !== appImport)) {
        const spec = n.source.value
        if (/\.(css|scss|sass|less|styl)(\?.*)?$/.test(spec) || /^react-dom(\/client)?$/.test(spec) || !n.specifiers?.length) continue
        if (n.specifiers.some((sp) => have.has(sp.local.name))) continue
        const target = spec.startsWith(".") ? `@repo/${config.id}/${fromMount(spec)}` : spec
        entryImports.push(mtext.slice(n.start, n.end).replace(/((?:from|import)\s*)(["'])[^"']+\2\s*;?\s*$/, (_m, lead) => `${lead}${JSON.stringify(target)}`))
      }
    }
  }

  // the providers alone: the function that holds <Routes> (or <RouterProvider>), with the routes swapped for children
  const fns = body.filter((n) => /^(FunctionDeclaration|ExportDefaultDeclaration|ExportNamedDeclaration)$/.test(n.type))
  const nameOf = (n) => (n.type === "FunctionDeclaration" ? n.id?.name : n.declaration?.id?.name)
  let holder = fns.find((n) => /<Routes\b[\s\S]*<\/Routes>/.test(text.slice(n.start, n.end)))
  let inner = /<Routes\b[\s\S]*<\/Routes>/
  // The providers are around the router: a function that holds <Routes> without it (AppRoutes, using hooks the routes
  // need; a Shell with the site's header) is rendered inside one that has it
  // (<HashRouter><AppProvider><Shell /></AppProvider></HashRouter>): up to that one, the inner one swapped for children.
  const routerTags = [...used].filter((u) => !/^create/.test(u)).map((u) => u.split(":")[1])
  const hasRouter = (n) => routerTags.some((r) => new RegExp(`<${r}\\b`).test(text.slice(n.start, n.end)))
  for (let i = 0; holder && routerTags.length && !hasRouter(holder) && nameOf(holder) && i < 3; i++) {
    const tag = new RegExp(`<${nameOf(holder)}\\b[^>]*/>`)
    const outer = fns.find((n) => n !== holder && tag.test(text.slice(n.start, n.end)))
    if (!outer) break
    ;(holder = outer), (inner = tag)
  }
  // the router is in no function here (the mount wraps it): the memory router alone
  if (holder && routerTags.length && !hasRouter(holder)) holder = null
  let providers = "export function CanvasProviders({ children }) {\n  return <__MemoryRouter initialEntries={[__start()]}>{children}</__MemoryRouter>\n}"
  if (holder) {
    const code = text
      .slice(holder.start, holder.end)
      .replace(/^export\s+(default\s+)?/, "")
      .replace(inner, "<>{children}</>")
      // a layout (MobileLayout, AppLayout: the app's frame, its navigation) is not a provider: a component shown on its
      // own would sit inside the whole app's chrome
      .replace(/<\/?[A-Z]\w*Layout\b[^>]*>/g, "")
      .replace(/^function\s+\w+\s*\([^)]*\)(\s*:\s*[^{]+)?/, "function CanvasProviders({ children })")
    if (/^function CanvasProviders/.test(code)) providers = `export ${code}`
  }

  const helpers = [
    `import { MemoryRouter as __MemoryRouter, createMemoryRouter as __createMemoryRouter } from ${JSON.stringify(routerModule)}`,
    `/** The route this screen starts at (src/preview/router-screen.tsx sets it before this module loads). */`,
    `const __start = () => globalThis.__canvasStart ?? "/"`,
    ...[...used].map((u) => {
      const [kind, name] = u.split(":")
      return /^create/.test(kind)
        ? `const ${name} = (routes, opts) => __createMemoryRouter(routes, { ...opts, initialEntries: [__start()] })`
        : `function ${name}({ children }) {\n  return <__MemoryRouter initialEntries={[__start()]}>{children}</__MemoryRouter>\n}`
    }),
  ]
  const source = [
    `// @ts-nocheck`,
    `/**`,
    ` * ${config.name}'s own entry (${entry}), copied by onboarding (no AI) so the app runs in a preview frame: the browser`,
    ` * router is a memory router starting at the screen's route, the line that mounts the app is dropped, and imports`,
    ` * point at the repo. Generated: onboard again instead of editing it.`,
    ` */`,
    ...imports,
    ...entryImports,
    ...helpers,
    "",
    rest,
    "",
    ...(wrap ? [`/** What the entry (${path.relative(repo, mountFile).split(path.sep).join("/")}) wraps around the app. */`, `function __EntryWrap({ children }) {\n  return (\n    ${wrap}\n  )\n}`, ""] : []),
    `/** Everything the app wraps around its routes (router, store, Suspense), for a component shown on its own. */`,
    wrap ? `${providers.replace(/^export function CanvasProviders/, "function __RouterProviders")}\nexport function CanvasProviders({ children }) {\n  return <__EntryWrap><__RouterProviders>{children}</__RouterProviders></__EntryWrap>\n}` : providers,
    "",
    `/** The app, as its entry mounts it. */`,
    `export default function CanvasApp() {\n  return (\n    ${wrap ? `<__EntryWrap>${rendered}</__EntryWrap>` : rendered}\n  )\n}`,
    "",
  ].join("\n")

  /* ── routes ── */
  const routes = []
  const redirects = []
  const dynamic = []
  const add = (p, element) => {
    const full = p.startsWith("/") ? p : `/${p}`
    if (/[:*]/.test(full)) return void dynamic.push(full)
    if (/<Navigate\b/.test(element) || /\bredirect\(/.test(element)) return void redirects.push(full)
    // the component the route shows: the innermost one that comes from a file of the repo (wrappers are outside it)
    const names = [...element.matchAll(/<([A-Z]\w*)/g)].map((m) => m[1]).filter((n) => fromFile.has(n))
    const page = names.length ? fromFile.get(names[names.length - 1]) : entry
    // (the component's name too: a routed page is often a named export, several to a file)
    if (!routes.some((r) => r.path === full)) routes.push({ path: full, page, layouts: [], ...(names.length ? { component: names[names.length - 1] } : {}) })
  }
  for (const m of text.matchAll(/<Route\b([^>]*?)\bpath=["']([^"']+)["']/g)) {
    // the element may be before or after the path, and span several lines: read to this <Route>'s end
    const end = text.indexOf("<Route", m.index + 6)
    add(m[2], text.slice(m.index, end < 0 ? Math.min(text.length, m.index + 600) : end))
  }
  for (const m of text.matchAll(/\bpath:\s*["']([^"']+)["']/g)) {
    const end = text.indexOf("path:", m.index + 5)
    add(m[1], text.slice(m.index, end < 0 ? Math.min(text.length, m.index + 400) : end))
  }
  return { entry, source, routes: routes.sort((a, b) => a.path.localeCompare(b.path)), redirects, dynamic }
}
