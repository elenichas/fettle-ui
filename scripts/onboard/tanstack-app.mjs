/**
 * A TanStack Router app on the canvas, without AI (Lovable's TanStack Start apps, and plain TanStack Router ones).
 *
 * The app's routes are files (src/routes/*.tsx, each `createFileRoute("/path")`), gathered by the router plugin into
 * routeTree.gen.ts, and the router is made by a file that calls `createRouter({ routeTree, … })` (src/router.tsx). In a
 * preview frame this writes `router-app.tsx`, the same module react-router-app.mjs writes for a React Router app:
 *
 * - the app's router file, copied, with a memory history that starts at the screen's route;
 * - the root route's shell (TanStack Start renders the whole <html> document: head, scripts) is left out, since the
 *   canvas's frame is the document; the root's component, its providers and <Outlet />, still render;
 * - `CanvasProviders`: a router of its own around a component shown alone, so its <Link>s have a router to talk to.
 *
 * Each `createFileRoute("/path")` without a parameter is a screen.
 */
import fs from "node:fs"
import path from "node:path"

/** Where "@/" points, from the repo root: a monorepo app's alias root already starts with its folder (detectApp). */
const aliasDir = (config) => {
  const a = config.aliasRoot ?? "src"
  return config.appDir && !(a + "/").startsWith(config.appDir + "/") ? path.posix.join(config.appDir, a) : a
}
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name === "node_modules" || d.name.startsWith(".")) continue
    const f = path.join(dir, d.name)
    if (d.isDirectory()) walk(f, out)
    else if (/\.(tsx|jsx|ts|js)$/.test(d.name)) out.push(f)
  }
  return out
}

/** @returns {null | { entry: string, source: string, routes: Array<{ path: string, page: string, layouts: string[], component?: string }>, redirects: string[], dynamic: string[] }} */
export function tanstackApp(repo, config) {
  const base = path.join(repo, config.appDir ?? "")
  const files = walk(path.join(base, "src")).concat(walk(path.join(base, "app")))
  // the file that makes the router from the generated route tree
  const routerFile = files.find((f) => /from\s+["']@tanstack\/react-router["']/.test(read(f)) && /\bcreateRouter\s*\(/.test(read(f)) && /\brouteTree\b/.test(read(f)))
  if (!routerFile) return null
  const entry = path.relative(repo, routerFile).split(path.sep).join("/")
  const text = read(routerFile)

  const toRepo = (spec) => {
    if (spec.startsWith("@/")) return `@repo/${config.id}/${path.posix.join(aliasDir(config), spec.slice(2))}`
    if (spec.startsWith(".")) return `@repo/${config.id}/${path.posix.join(path.posix.dirname(entry), spec).replace(/\.(t|j)sx?$/, "")}`
    return spec
  }
  // its imports, pointing at the repo; the route tree's name
  const body = text.replace(/import\s+(type\s+)?([\s\S]*?)\s+from\s+(["'])([^"']+)\3;?/g, (_m, type, what, _q, spec) => `import ${type ?? ""}${what} from ${JSON.stringify(toRepo(spec))}`)
  const treeName = text.match(/import\s*\{[^}]*\brouteTree(?:\s+as\s+(\w+))?[^}]*\}\s*from/)?.[1] ?? "routeTree"
  // how the file hands out its router: a function (getRouter, createAppRouter) or a const
  const fnName = text.match(/export\s+(?:const|function)\s+(\w+)\s*(?:=\s*(?:async\s*)?\([^)]*\)\s*=>|\()/)?.[1]
  const constName = text.match(/export\s+const\s+(\w+)\s*=\s*createRouter\s*\(/)?.[1]
  const make = constName ? null : fnName
  if (!make && !constName) return null
  // every createRouter call gets a memory history that starts at the screen's route
  const withHistory = body.replace(/\bcreateRouter\s*\(\s*\{/g, "createRouter({\n    history: __createMemoryHistory({ initialEntries: [__start()] }),")

  const source = [
    `// @ts-nocheck`,
    `/**`,
    ` * ${config.name}'s router (${entry}), copied by onboarding (no AI) so the app runs in a preview frame: a memory history`,
    ` * starting at the screen's route, the root's document shell left out (the frame is the document), and imports that`,
    ` * point at the repo. Generated: onboard again instead of editing it.`,
    ` */`,
    `import * as __React from "react"`,
    `import { RouterProvider as __RouterProvider, createRouter as __createRouter, createRootRoute as __createRootRoute, createMemoryHistory as __createMemoryHistory } from "@tanstack/react-router"`,
    `/** The route this screen starts at (src/preview/router-screen.tsx sets it before this module loads). */`,
    `const __start = () => globalThis.__canvasStart ?? "/"`,
    withHistory,
    "",
    `// the root's shell renders <html>, <head> and <body>: in a frame that is the canvas's document already`,
    `if (${treeName}?.options) ${treeName}.options.shellComponent = undefined`,
    "",
    `/** A router of its own around a component shown alone: its links need one. */`,
    `export function CanvasProviders({ children }) {`,
    `  const router = __React.useMemo(() => __createRouter({ routeTree: __createRootRoute({ component: () => children }), history: __createMemoryHistory({ initialEntries: ["/"] }) }), [])`,
    `  return <__RouterProvider router={router} />`,
    `}`,
    "",
    `/** The app, at the screen's route. */`,
    `export default function CanvasApp() {`,
    `  const [router, setRouter] = __React.useState(${make ? "null" : constName})`,
    make ? `  __React.useEffect(() => void Promise.resolve(${make}()).then(setRouter), [])` : "",
    `  return router ? <__RouterProvider router={router} /> : null`,
    `}`,
    "",
  ]
    .filter((l) => l !== "")
    .join("\n")

  /* ── routes: each file route without a parameter is a screen ── */
  const routes = []
  const dynamic = []
  for (const f of files) {
    const t = read(f)
    const m = t.match(/createFileRoute\(\s*["']([^"']+)["']\s*\)/)
    if (!m) continue
    const p = m[1].replace(/\/$/, "") || "/"
    // pathless layouts (_layout) and groups ((group)) are not part of the address
    const full = p.split("/").filter((s) => !/^_|^\(.*\)$/.test(s)).join("/") || "/"
    if (/[$*]/.test(full)) {
      dynamic.push(full)
      continue
    }
    const component = t.match(/component\s*:\s*([A-Z]\w*)/)?.[1]
    routes.push({ path: full.startsWith("/") ? full : `/${full}`, page: path.relative(repo, f).split(path.sep).join("/"), layouts: [], ...(component ? { component } : {}) })
  }
  routes.sort((a, b) => a.path.localeCompare(b.path))
  return { entry, source, routes, redirects: [], dynamic }
}
