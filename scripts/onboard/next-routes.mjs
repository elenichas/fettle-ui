/**
 * A Next.js app's pages, read from its app/ folder (no AI): each page.tsx is a route, with the section layouts around
 * it, and the root layout as the document around them (its <html> and <head> are the frame's, see
 * src/preview/next/app.tsx; its providers matter: without them most pages of a dashboard did not render). An async server component (page or layout) is shown too: the preview
 * awaits it (src/preview/next/app.tsx), and one that really needs the server says so when it fails. Before, any async
 * one was left out, which in a dashboard whose section layout reads a cookie was every page. Parallel (@slot) and
 * intercepting ((.)) routes are skipped.
 */
import fs from "node:fs"
import path from "node:path"

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")
const PAGE = /^page\.(tsx|jsx|ts|js)$/
const LAYOUT = /^layout\.(tsx|jsx|ts|js)$/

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
      const root = fs.readdirSync(appRoot).find((n) => LAYOUT.test(n))
      const route = { path: `/${segs.join("/")}`, page: path.relative(repo, file), layouts: here, ...(root ? { document: path.relative(repo, path.join(appRoot, root)) } : {}) }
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
  const rows = routes.map((r) => `  { path: ${JSON.stringify(r.path)}, ${r.server ? `server: ${JSON.stringify(r.server)}` : `page: ${imp(r.page)}, layouts: [${r.layouts.map(imp).join(", ")}]${r.document ? `, document: ${imp(r.document)}` : ""}`} },`)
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
  // a button, or a form's submit button, whose handler goes to a page: navigate("/x"), router.push("/x")
  for (const m of text.matchAll(/\b(navigate|router\.push|router\.replace)\(\s*["'](\/[^"'#?]*)["']/g)) {
    const label = pressedFor(text, m.index)
    // (the call is kept as the scan writes it, so the Map can say the step is still in the code)
    if (label) out.push({ to: m[2] || "/", label, call: `${m[1]}("${m[2]}")` })
  }
  return out
}

/** Where an opening tag ends: its ">" outside any {…} and string (an arrow in a handler, () => x, is not the end). */
function tagEnds(text, from) {
  let depth = 0
  let quote = ""
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === quote) quote = ""
    } else if (c === '"' || c === "'" || c === "`") quote = c
    else if (c === "{") depth++
    else if (c === "}") depth--
    else if (c === ">" && depth === 0) return i
  }
  return -1
}
/** Every <button> and <Button> in a file: where it starts, its attributes, and the words on it. */
function buttonsIn(text) {
  const out = []
  for (const m of text.matchAll(/<(button|Button)(?=[\s>])/g)) {
    const end = tagEnds(text, m.index)
    if (end < 0 || text[end - 1] === "/") continue
    const close = text.indexOf(`</${m[1]}>`, end)
    if (close < 0) continue
    const attrs = text.slice(m.index + m[0].length, end)
    out.push({ from: m.index, attrs, label: attrs.match(/aria-label=["']([^"']+)["']/)?.[1] ?? plain(text.slice(end + 1, close)) })
  }
  return out
}
/**
 * The words on the control that runs the code at `at`: the button whose onClick holds it, or, when it is in a
 * function, the button that calls that function, or the submit button of the form that does.
 */
function pressedFor(text, at) {
  const buttons = buttonsIn(text)
  // written in the button itself: onClick={() => navigate("/x")}
  const inTag = buttons.find((b) => at > b.from && at < b.from + b.attrs.length + 8)
  if (inTag?.label) return inTag.label
  // in a function: who calls it
  const before = text.slice(0, at)
  const fn = [...before.matchAll(/(?:function\s+(\w+)\s*\(|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)/g)].pop()
  const name = fn?.[1] ?? fn?.[2]
  if (!name) return null
  const by = buttons.find((b) => new RegExp(`onClick=\\{\\s*(?:\\(\\)\\s*=>\\s*)?${name}\\b`).test(b.attrs))
  if (by?.label) return by.label
  const form = new RegExp(`<form\\b[^>]*onSubmit=\\{\\s*(?:\\(?\\w*\\)?\\s*=>\\s*)?${name}\\b`).exec(text)
  if (!form) return null
  const end = text.indexOf("</form>", form.index)
  const inside = buttons.filter((b) => b.from > form.index && (end < 0 || b.from < end))
  // the form's submit button: the one that says so, else its last button that is not type="button"
  const submit = inside.find((b) => /type=["']submit["']/.test(b.attrs)) ?? inside.filter((b) => !/type=["']button["']/.test(b.attrs)).pop()
  return submit?.label || null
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
    const links = all.flatMap((f) => linksIn(read(path.join(repo, f))).map((l) => ({ ...l, file: f })))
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
      for (const l of edges.get(at) ?? []) if (byPath.has(l.to) && !parent.has(l.to)) (parent.set(l.to, { from: at, label: l.label, ...(l.call ? { via: { file: l.file, call: l.call } } : {}) }), queue.push(l.to))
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
      screens: reached.slice(0, 10).map((p) => ({ id: screenIdOf(p).replace(/^screen-/, "") || "home", title: title(p), base: screenIdOf(root), drive: drive(p), ...(byPath.get(p).component ? { component: byPath.get(p).component } : {}), ...(parent.get(p)?.via ? { via: parent.get(p).via } : {}), ...(parent.get(p) ? { action: `Press “${parent.get(p).label}”`, edges: path(p) } : {}) })),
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
  return `import type { Flow } from "@/project/canvases/flows/flows"

/** The app's flows between pages, from the links in its code (written by onboarding, no AI). */
export const flows: Flow[] = ${JSON.stringify(clean, null, 2)}
`
}
