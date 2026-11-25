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
 * @returns {null | { entry: string, source: string, routes: Array<{ path: string, page: string, layouts: string[] }>, redirects: string[], dynamic: string[] }}
 */
export function routerApp(repo, config) {
  const base = path.join(repo, config.appDir ?? "")
  const files = [...new Set([...(config.sourceDirs ?? []).flatMap((d) => walk(path.join(base, d))), ...walk(path.join(base, "src"))])]
  const entryAbs = files
    .filter((f) => new RegExp(`\\b(${ROUTERS.join("|")})\\b`).test(read(f)))
    .sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || a.localeCompare(b))[0]
  if (!entryAbs) return null
  const entry = path.relative(repo, entryAbs).split(path.sep).join("/")
  const text = read(entryAbs)
  let body
  try {
    body = parseAst(text, { lang: entry.endsWith("x") ? "tsx" : "ts" }).body
  } catch {
    return null
  }

  const toRepo = (spec) => {
    if (spec.startsWith("@/")) return `@repo/${config.id}/${path.posix.join(config.appDir ?? "", config.aliasRoot ?? "", spec.slice(2))}`
    if (spec.startsWith(".")) return `@repo/${config.id}/${path.posix.join(path.posix.dirname(entry), spec)}`
    return spec
  }
  /** Where a local import lives in the repo (for a route's page file). */
  const fileOf = (spec) => {
    const rel = spec.startsWith("@/") ? path.posix.join(config.appDir ?? "", config.aliasRoot ?? "", spec.slice(2)) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(entry), spec) : null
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
      for (const r of ROUTERS) {
        const re = new RegExp(`\\b${r}\\b\\s*,?\\s*`)
        if (re.test(code)) (used.add(r), (code = code.replace(re, "")))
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
  const mount = body.find((n) => n.type === "ExpressionStatement" && /\b(createRoot|hydrateRoot)\s*\(|ReactDOM\.render\s*\(/.test(text.slice(n.start, n.end)))
  let rendered = null
  if (mount) {
    const m = text.slice(mount.start, mount.end)
    const at = m.search(/\.render\s*\(|hydrateRoot\s*\(/)
    const args = at >= 0 ? balanced(m, m.indexOf("(", at)) : null
    if (args) rendered = /hydrateRoot/.test(m.slice(at, at + 12)) ? args.split(",").slice(1).join(",").trim() : firstArg(args).trim().replace(/,\s*$/, "")
  }
  // the entry's own default export (App.tsx holding the router): kept as a plain declaration, since the module's
  // default is CanvasApp; `export default App` on its own line is dropped
  const ownDefault = mount ? null : body.find((n) => n.type === "ExportDefaultDeclaration")
  const rest = body
    .filter((n) => n.type !== "ImportDeclaration" && n !== mount && !(n === ownDefault && n.declaration?.type === "Identifier"))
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

  // the providers alone: the function that holds <Routes> (or <RouterProvider>), with the routes swapped for children
  const fns = body.filter((n) => /^(FunctionDeclaration|ExportDefaultDeclaration|ExportNamedDeclaration)$/.test(n.type))
  const nameOf = (n) => (n.type === "FunctionDeclaration" ? n.id?.name : n.declaration?.id?.name)
  let holder = fns.find((n) => /<Routes\b[\s\S]*<\/Routes>/.test(text.slice(n.start, n.end)))
  let inner = /<Routes\b[\s\S]*<\/Routes>/
  // a function that only returns its <Routes> (AppRoutes, using hooks the routes need) wraps nothing: the providers
  // are around where it is rendered (<BrowserRouter><AppProvider><AppRoutes /></AppProvider></BrowserRouter>)
  if (holder && /return\s*\(?\s*<Routes\b[\s\S]*<\/Routes>\s*\)?\s*;?\s*}\s*$/.test(text.slice(holder.start, holder.end)) && nameOf(holder)) {
    const tag = new RegExp(`<${nameOf(holder)}\\s*/>`)
    const outer = fns.find((n) => n !== holder && tag.test(text.slice(n.start, n.end)))
    if (outer) (holder = outer), (inner = tag)
  }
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
    ...(used.has("BrowserRouter") ? [`function BrowserRouter({ children }) {\n  return <__MemoryRouter initialEntries={[__start()]}>{children}</__MemoryRouter>\n}`] : []),
    ...(used.has("HashRouter") ? [`function HashRouter({ children }) {\n  return <__MemoryRouter initialEntries={[__start()]}>{children}</__MemoryRouter>\n}`] : []),
    ...(used.has("createBrowserRouter") ? [`const createBrowserRouter = (routes, opts) => __createMemoryRouter(routes, { ...opts, initialEntries: [__start()] })`] : []),
    ...(used.has("createHashRouter") ? [`const createHashRouter = (routes, opts) => __createMemoryRouter(routes, { ...opts, initialEntries: [__start()] })`] : []),
  ]
  const source = [
    `// @ts-nocheck`,
    `/**`,
    ` * ${config.name}'s own entry (${entry}), copied by onboarding (no AI) so the app runs in a preview frame: the browser`,
    ` * router is a memory router starting at the screen's route, the line that mounts the app is dropped, and imports`,
    ` * point at the repo. Generated: onboard again instead of editing it.`,
    ` */`,
    ...imports,
    ...helpers,
    "",
    rest,
    "",
    `/** Everything the app wraps around its routes (router, store, Suspense), for a component shown on its own. */`,
    providers,
    "",
    `/** The app, as its entry mounts it. */`,
    `export default function CanvasApp() {\n  return (\n    ${rendered}\n  )\n}`,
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
