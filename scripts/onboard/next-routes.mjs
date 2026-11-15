/**
 * A Next.js app's pages, read from its app/ folder (no AI): each page.tsx is a route, with the section layouts around
 * it (the root layout is the document, left out). A page that is an async server component loads its data on the
 * server: listed, with why it is not shown in a preview. Parallel (@slot) and intercepting ((.)) routes are skipped.
 */
import fs from "node:fs"
import path from "node:path"

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")
const PAGE = /^page\.(tsx|jsx|ts|js)$/
const LAYOUT = /^layout\.(tsx|jsx|ts|js)$/
const asyncDefault = (text) => /export\s+default\s+async\s+function|export\s+default\s+async\s*\(/.test(text)
const nameOf = (text) => text.match(/export\s+default\s+(?:async\s+)?function\s+(\w+)/)?.[1] ?? "This page"

/** [{ path, page, layouts, server? }] with files relative to the repo; the app folder is app/ or src/app/ (in appDir). */
export function nextRoutes(repo, config) {
  const base = path.join(repo, config.appDir ?? "")
  const appRoot = ["app", "src/app"].map((d) => path.join(base, d)).find((d) => fs.existsSync(d) && fs.statSync(d).isDirectory())
  if (!appRoot) return []
  const routes = []
  const walk = (dir, segs, layouts) => {
    const names = fs.readdirSync(dir)
    const layout = names.find((n) => LAYOUT.test(n))
    const here = layout && dir !== appRoot ? [...layouts, path.relative(repo, path.join(dir, layout))] : layouts
    const page = names.find((n) => PAGE.test(n))
    if (page) {
      const file = path.join(dir, page)
      const text = read(file)
      const route = { path: `/${segs.join("/")}`, page: path.relative(repo, file), layouts: here }
      if (asyncDefault(text)) route.server = `${nameOf(text)} loads its data on the server (an async server component), so it is shown only in the running app.`
      // a section layout that is itself async cannot render here either
      else if (here.some((l) => asyncDefault(read(path.join(repo, l))))) route.server = "Its layout loads data on the server, so it is shown only in the running app."
      routes.push(route)
    }
    for (const n of names) {
      const sub = path.join(dir, n)
      if (!fs.statSync(sub).isDirectory() || n === "api" || n.startsWith("_") || n.startsWith("@") || n.startsWith("(.") || n === "node_modules") continue
      walk(sub, /^\(.*\)$/.test(n) ? segs : [...segs, n], here)
    }
  }
  walk(appRoot, [], [])
  return routes.sort((a, b) => a.path.localeCompare(b.path))
}

/** routes.tsx for the project: imports the canvas can load lazily, one per page and layout. */
export function routesModule(config, routes) {
  const imp = (f) => `() => import(${JSON.stringify(`@repo/${config.id}/${f.replace(/\.(t|j)sx?$/, "")}`)})`
  const rows = routes.map((r) => `  { path: ${JSON.stringify(r.path)}, ${r.server ? `server: ${JSON.stringify(r.server)}` : `page: ${imp(r.page)}, layouts: [${r.layouts.map(imp).join(", ")}]`} },`)
  return `/** The app's pages, read from its app/ folder by onboarding (no AI): each is a screen on the canvas. */
import type { Route } from "@/preview/next/app"

export const routes: Route[] = [
${rows.join("\n")}
]
`
}

/** A screen id for a route: "/" is the app's first screen (screen-app). */
export const screenIdOf = (p) => (p === "/" ? "screen-app" : `screen-${p.replace(/[[\]]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}`)

/* ── flows from links (no AI) ── */

const plain = (jsx) => jsx.replace(/\{[^{}]*\}/g, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
/** The app's own links in one file: [{ to, label }], from <Link href="/x">Label</Link> and { href: "/x", label: "Y" }. */
export function linksIn(text) {
  const out = []
  // (React Router's <Link to="/x"> and <NavLink to="/x"> are links too)
  for (const m of text.matchAll(/<(Link|NavLink|a)\b([^>]*?)(?:href|to)=["'](\/[^"'#?]*)[^"']*["']([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const aria = (m[2] + m[4]).match(/aria-label=["']([^"']+)["']/)?.[1]
    const label = aria ?? plain(m[5])
    if (label) out.push({ to: m[3] || "/", label })
  }
  for (const m of text.matchAll(/{[^{}]*?\b(?:href|to):\s*["'](\/[^"'#?]*)["'][^{}]*?}/g)) {
    const label = m[0].match(/\b(?:label|name|title):\s*["']([^"']+)["']/)?.[1]
    if (label) out.push({ to: m[1] || "/", label })
  }
  return out
}

/** The repo's own files a file imports ("@/x", "./x"), one level: links often live in a component the page renders. */
function localImports(repo, config, file) {
  const text = read(path.join(repo, file))
  const alias = path.join(repo, config.appDir ?? "", config.aliasRoot ?? "")
  const out = []
  for (const m of text.matchAll(/from\s+["']((?:@\/|\.{1,2}\/)[^"']+)["']/g)) {
    const base = m[1].startsWith("@/") ? path.join(alias, m[1].slice(2)) : path.resolve(path.dirname(path.join(repo, file)), m[1])
    const f = ["", ".tsx", ".jsx", ".ts", "/index.tsx"].map((x) => base + x).find((x) => fs.existsSync(x) && fs.statSync(x).isFile())
    if (f) out.push(path.relative(repo, f))
  }
  return out
}

/**
 * Flows from the links between pages: from "/" (then from each page no link reaches), every page reachable by
 * pressing links, by the shortest way. Each screen starts from its flow's first page and presses the links' labels.
 * The self-check then drives them, and drops any step that does not work (a link shown only when signed in, say).
 */
export function linkFlows(repo, config, routes, blocked = new Set()) {
  const shown = routes.filter((r) => !r.server && !r.path.includes("["))
  const edges = new Map()
  for (const r of shown) {
    const files = [r.page, ...r.layouts]
    const all = [...new Set([...files, ...files.flatMap((f) => localImports(repo, config, f))])]
    const links = all.flatMap((f) => linksIn(read(path.join(repo, f))))
    // a link the drive could not press (shown only when signed in, say) is not a way to its page: it usually sits in a
    // shared layout, so it is set aside wherever it appears
    edges.set(r.path, links.filter((l, i) => l.to !== r.path && links.findIndex((x) => x.to === l.to) === i && !blocked.has(`${l.label}>${l.to}`)))
  }
  const byPath = new Map(shown.map((r) => [r.path, r]))
  const seen = new Set()
  const flows = []
  /** Pages reachable from a page by links (itself included). */
  const reach = (from) => {
    const got = new Set([from])
    const queue = [from]
    while (queue.length) for (const l of edges.get(queue.shift()) ?? []) if (byPath.has(l.to) && !got.has(l.to)) (got.add(l.to), queue.push(l.to))
    return got
  }
  // "/" first; then, of the pages not reached yet, the one that reaches the most of them (a section's main page)
  const nextRoot = () => {
    if (byPath.has("/") && !seen.has("/") && !flows.length) return "/"
    const left = [...byPath.keys()].filter((p) => !seen.has(p))
    return left.map((p) => ({ p, n: [...reach(p)].filter((x) => !seen.has(x)).length })).sort((a, b) => b.n - a.n || a.p.length - b.p.length)[0]?.p
  }
  for (let root = nextRoot(); root; root = nextRoot()) {
    if (seen.has(root)) break
    const parent = new Map([[root, null]])
    const queue = [root]
    while (queue.length) {
      const at = queue.shift()
      for (const l of edges.get(at) ?? []) if (byPath.has(l.to) && !parent.has(l.to)) (parent.set(l.to, { from: at, label: l.label }), queue.push(l.to))
    }
    const reached = [...parent.keys()].filter((p) => !seen.has(p))
    if (reached.length < 2 && root !== "/") break
    reached.forEach((p) => seen.add(p))
    const drive = (p) => {
      const steps = []
      for (let x = p; parent.get(x); x = parent.get(x).from) steps.unshift(parent.get(x).label)
      return steps
    }
    /** The links pressed on the way, in order ("Label>/page"): a failure at step n is the n-th of them. */
    const path = (p) => {
      const out = []
      for (let x = p; parent.get(x); x = parent.get(x).from) out.unshift(`${parent.get(x).label}>${x}`)
      return out
    }
    const title = (p) => (p === "/" ? "Home" : p)
    flows.push({
      id: `pages-${root === "/" ? "home" : root.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}`,
      title: `From ${title(root)}`,
      goal: `The pages reachable from ${title(root)} by pressing links (read from the code, no AI).`,
      screens: reached.slice(0, 10).map((p) => ({ id: screenIdOf(p).replace(/^screen-/, "") || "home", title: title(p), base: screenIdOf(root), drive: drive(p), ...(parent.get(p) ? { action: `Press “${parent.get(p).label}”`, edges: path(p) } : {}) })),
      exits: [...new Set(reached.flatMap((p) => (edges.get(p) ?? []).filter((l) => !byPath.has(l.to)).map((l) => JSON.stringify({ from: screenIdOf(p).replace(/^screen-/, "") || "home", label: l.label, to: `${l.to} · not shown: ${routes.find((r) => r.path === l.to)?.server ? "loads its data on the server" : "not a page of this app"}` }))))].map((x) => JSON.parse(x)),
    })
  }
  // pages no link leads to (a link built in code, a redirect after signing in): each shown on its own
  const alone = [...byPath.keys()].filter((p) => !seen.has(p))
  if (alone.length)
    flows.push({ id: "pages-other", title: "Other pages", goal: "Pages no link in the code leads to (they are reached by a redirect, or a link built at runtime).", screens: alone.map((p) => ({ id: screenIdOf(p).replace(/^screen-/, ""), title: p, base: screenIdOf(p), drive: [] })) })
  return flows
}

/** flows.ts from link flows (the links each screen came by are kept out of the file). */
export function flowsModule(flows) {
  const clean = flows.map((f) => ({ ...f, screens: f.screens.map(({ edges: _e, ...s }) => s) }))
  return `import type { Flow } from "@/project/flows"

/** The app's flows between pages, from the links in its code (written by onboarding, no AI). */
export const flows: Flow[] = ${JSON.stringify(clean, null, 2)}
`
}
