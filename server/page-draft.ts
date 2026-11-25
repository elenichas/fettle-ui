/**
 * Page projects: apps that are not built from React components (plain HTML, CSS and scripts, or server-rendered
 * pages). The canvas runs the app's own page in its frames, and a component is a part of that page found by a CSS
 * selector. A fix is a draft of the app's own files, not a component copy:
 *
 *   src/projects/<id>/drafts/<entry>/draft.json      { "base": "<commit the copies were made from>" }
 *   src/projects/<id>/drafts/<entry>/<repo path>     the files, edited (web/styles.css, web/app.js, …)
 *
 * Frames get the repo's files with the drafts they show merged in (a three-way merge against the draft's base, so a
 * draft made before main moved still applies on top of it). Apply in repo merges the same way, so the branch gets
 * exactly what was approved: no model ports the fix.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createHash } from "node:crypto"
import { root, run } from "./paths.ts"


export type PageConfig = {
  /** The app's HTML page, repo-relative ("web/index.html"). */
  html: string
  /** URL prefixes the page uses for its files → repo folders ({ "/static/": "web/" }). */
  mount: Record<string, string>
  /** The files a fix may change (styles, scripts, the page). */
  files: string[]
  /** Answers for the app's API calls: recorded responses in the project folder, "<METHOD>_<path with _>.json|.txt". */
  fixtures?: string
  /** A running backend to ask for calls with no recorded answer (optional). */
  proxy?: string
}
type P = { id: string; abs: string; kind?: string; page?: PageConfig }

export const isPage = (p: { kind?: string } | undefined) => p?.kind === "page"
const pageDraftDir = (id: string, entry: string) => path.join(root, "src/projects", id, "drafts", entry)
const metaOf = (dir: string): { base: string } | null => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "draft.json"), "utf8"))
  } catch {
    return null
  }
}
export const isPageDraft = (dir: string) => fs.existsSync(path.join(dir, "draft.json"))

const gitShow = async (repo: string, sha: string, file: string) => (await run("git", ["show", `${sha}:${file}`], { cwd: repo, maxBuffer: 20 * 1024 * 1024 }).catch(() => ({ stdout: null as string | null }))).stdout
const head = async (repo: string) => (await run("git", ["rev-parse", "HEAD"], { cwd: repo })).stdout.trim()

/** Cache of base versions: "<sha>:<file>" → content. Bases are commits, so they never change. */
const baseCache = new Map<string, string | null>()
async function baseOf(p: P, sha: string, file: string) {
  const k = `${p.id}:${sha}:${file}`
  if (!baseCache.has(k)) baseCache.set(k, await gitShow(p.abs, sha, file))
  return baseCache.get(k) ?? null
}

/** A new draft: copies of the page's files as the checkout has them now. */
export async function createPageDraft(p: P, entry: string) {
  const dir = pageDraftDir(p.id, entry)
  const base = await head(p.abs)
  for (const f of p.page!.files) {
    const from = path.join(p.abs, f)
    if (!fs.existsSync(from)) continue
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
    fs.copyFileSync(from, path.join(dir, f))
  }
  fs.writeFileSync(path.join(dir, "draft.json"), JSON.stringify({ base }, null, 2) + "\n")
}

/** The files a draft changed, with their base and draft contents. */
export async function pageDraftChanges(p: P, entry: string): Promise<Array<{ file: string; base: string | null; draft: string }>> {
  const dir = pageDraftDir(p.id, entry)
  const meta = metaOf(dir)
  if (!meta) return []
  const out = []
  for (const f of p.page!.files) {
    const file = path.join(dir, f)
    if (!fs.existsSync(file)) continue
    const draft = fs.readFileSync(file, "utf8")
    const base = await baseOf(p, meta.base, f)
    if (draft !== base) out.push({ file: f, base, draft })
  }
  return out
}

/** A draft as one text (for the fix history and for hashing): its base and every file in it. */
export function readPageDraft(dir: string): string | null {
  const meta = metaOf(dir)
  if (!meta) return null
  const files: Record<string, string> = {}
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name)
      if (e.isDirectory()) walk(f)
      else if (f !== path.join(dir, "draft.json")) files[path.relative(dir, f)] = fs.readFileSync(f, "utf8")
    }
  }
  walk(dir)
  return JSON.stringify({ base: meta.base, files })
}
export function writePageDraft(dir: string, text: string | null) {
  fs.rmSync(dir, { recursive: true, force: true })
  if (text === null) return
  const { base, files } = JSON.parse(text) as { base: string; files: Record<string, string> }
  for (const [f, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
    fs.writeFileSync(path.join(dir, f), content)
  }
  fs.writeFileSync(path.join(dir, "draft.json"), JSON.stringify({ base }, null, 2) + "\n")
}

/** A short hash of what a draft changes (an approval is for one version of it). Empty when it changes nothing. */
export async function pageDraftHash(p: P, entry: string) {
  const changes = await pageDraftChanges(p, entry)
  if (!changes.length) return ""
  const h = createHash("sha1")
  for (const c of changes) h.update(c.file + "\0" + c.draft + "\0")
  return h.digest("hex").slice(0, 10)
}

/** The draft as a unified diff against its base, for reading. */
export async function pageDraftDiff(p: P, entry: string) {
  const out: string[] = []
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-diff-"))
  try {
    for (const c of await pageDraftChanges(p, entry)) {
      const a = path.join(tmp, "a")
      const b = path.join(tmp, "b")
      fs.writeFileSync(a, c.base ?? "")
      fs.writeFileSync(b, c.draft)
      const { stdout } = await run("git", ["diff", "--no-index", "--no-color", "-U2", "--", a, b], { maxBuffer: 20 * 1024 * 1024 }).catch((e: { stdout?: string }) => ({ stdout: e.stdout ?? "" }))
      out.push(stdout.replace(/^diff --git .*\n(index .*\n)?/m, "").replace(/^--- .*$/m, `--- ${c.file}`).replace(/^\+\+\+ .*$/m, `+++ ${c.file} (fix)`))
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  return out.join("\n")
}

/** Three-way merge: `current` with the change from `base` to `draft`. null when they conflict. */
async function merge3(current: string, base: string | null, draft: string): Promise<string | null> {
  if (base === null || current === base) return draft
  if (draft === base) return current
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-merge-"))
  try {
    const [c, b, d] = ["current", "base", "draft"].map((n) => path.join(tmp, n))
    fs.writeFileSync(c, current)
    fs.writeFileSync(b, base)
    fs.writeFileSync(d, draft)
    const r = await run("git", ["merge-file", "-p", c, b, d], { maxBuffer: 20 * 1024 * 1024 }).then(
      (x) => ({ ok: true, out: x.stdout }),
      (e: { code?: number; stdout?: string }) => ({ ok: false, out: e.stdout ?? "" }),
    )
    return r.ok ? r.out : null
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

/** A repo file with the named drafts merged in, in order. Drafts that conflict with what is there are listed. */
async function pageFile(p: P, file: string, keys: string[], repoDir = p.abs): Promise<{ content: string; conflicts: string[] } | null> {
  const abs = path.join(repoDir, file)
  if (!abs.startsWith(repoDir + path.sep) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null
  let content = fs.readFileSync(abs, "utf8")
  const conflicts: string[] = []
  for (const key of keys) {
    const dir = pageDraftDir(p.id, key)
    const meta = metaOf(dir)
    if (!meta || !fs.existsSync(path.join(dir, file))) continue
    const draft = fs.readFileSync(path.join(dir, file), "utf8")
    const merged = await merge3(content, await baseOf(p, meta.base, file), draft)
    if (merged === null) conflicts.push(key)
    else content = merged
  }
  return { content, conflicts }
}

/** Apply a page draft to a checkout (a canvas worktree): its changes merged into the files there. */
export async function applyPageDraft(p: P, entry: string, worktree: string): Promise<{ files: string[]; conflicts: string[] }> {
  const files: string[] = []
  const conflicts: string[] = []
  const meta = metaOf(pageDraftDir(p.id, entry))
  for (const c of await pageDraftChanges(p, entry)) {
    const target = path.join(worktree, c.file)
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : ""
    const merged = await merge3(current, meta ? await baseOf(p, meta.base, c.file) : null, c.draft)
    if (merged === null) conflicts.push(c.file)
    else if (merged !== current) {
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, merged)
      files.push(c.file)
    }
  }
  return { files, conflicts }
}

/** Did the branch get the approved change? Every line the draft adds must be in the branch's version of its file. */
export async function pageMatchesDraft(p: P, entry: string, worktree: string): Promise<{ ok: boolean; output?: string }> {
  const missing: string[] = []
  for (const c of await pageDraftChanges(p, entry)) {
    const have = new Set((fs.existsSync(path.join(worktree, c.file)) ? fs.readFileSync(path.join(worktree, c.file), "utf8") : "").split("\n").map((l) => l.trim()))
    const before = new Set((c.base ?? "").split("\n").map((l) => l.trim()))
    for (const l of c.draft.split("\n").map((x) => x.trim())) if (l && !before.has(l) && !have.has(l)) missing.push(`${c.file}: ${l.slice(0, 100)}`)
  }
  return missing.length ? { ok: false, output: `Matches the approved fix: failed. These lines of the approved fix are not in the branch:\n${missing.slice(0, 20).join("\n")}` } : { ok: true }
}

/** Query parameters that only defeat caches; they do not change the answer. */
const CACHE_BUSTERS = new Set(["_", "t", "ts", "v", "cache", "nocache", "cb"])
/**
 * The recording a request reads: method and path, and the query when there is one (sorted, cache-busters left out), so
 * ?status=active and ?status=archived each get their own recorded answer. Shared with the recorder (onboarding).
 */
export function recordingName(method: string, rest: string, search?: URLSearchParams) {
  const base = `${method.toUpperCase()}_${rest.replace(/^\//, "").replace(/[^\w]+/g, "_").replace(/_+$/, "")}`
  const q = [...(search ?? new URLSearchParams())].filter(([k]) => !CACHE_BUSTERS.has(k)).sort(([a], [b]) => a.localeCompare(b))
  return q.length ? `${base}__${q.map(([k, v]) => `${k}-${v}`.replace(/[^\w-]+/g, "_")).join("__")}` : base
}

/** A short, stable hash (FNV-1a, 8 hex digits). The recorder uses the same one. */
function shortHash(text: string) {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h.toString(16).padStart(8, "0")
}
/** A JSON body with its keys in order, so the same data sent in another key order is the same request. */
const canonical = (body: string) => {
  try {
    const sort = (v: unknown): unknown => (Array.isArray(v) ? v.map(sort) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sort(x)])) : v)
    return JSON.stringify(sort(JSON.parse(body)))
  } catch {
    return body
  }
}
/**
 * The recordings that may answer a request, most specific first:
 * - with a body (a POST), "<name>__body-<hash>": the answer to that body, so two searches get their own answers;
 * - "<name>~<hash>": the answer for this exact path and query, for two URLs whose names would be the same ("/a/b" and
 *   "/a_b" both make "GET_a_b"; the recorder writes these when that happens);
 * - "<name>": the plain one.
 */
export function recordingCandidates(method: string, rest: string, search?: URLSearchParams, body?: string) {
  const name = recordingName(method, rest, search)
  const q = [...(search ?? new URLSearchParams())].filter(([k]) => !CACHE_BUSTERS.has(k)).sort(([a], [b]) => a.localeCompare(b))
  const exact = `${method.toUpperCase()} /${rest.replace(/^\//, "")}${q.length ? `?${new URLSearchParams(q)}` : ""}`
  return [...(body ? [`${name}__body-${shortHash(canonical(body))}`] : []), `${name}~${shortHash(exact)}`, name]
}

const MIME: Record<string, string> = { ".css": "text/css", ".js": "text/javascript", ".html": "text/html", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" }

/**
 * A page's import map (<script type="importmap">: "three" → "./js/three.module.js") applied to its modules here, as
 * they are served: in a frame the map would come too late (the canvas's own modules have loaded, and a browser takes
 * no map after that), and its relative paths would be read against the frame's address instead of the page's.
 */
const readHtml = (p: P) => (fs.existsSync(path.join(p.abs, p.page!.html)) ? fs.readFileSync(path.join(p.abs, p.page!.html), "utf8") : "")

function withImportMap(p: P, code: string): string {
  const html = readHtml(p)
  const raw = html.match(/<script[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/i)?.[1]
  if (!raw) return code
  let imports: Record<string, string> = {}
  try {
    imports = JSON.parse(raw).imports ?? {}
  } catch {
    return code
  }
  const base = `/__canvas/page/${p.id}/`
  const target = (to: string) => (/^(https?:)?\/\//.test(to) ? to : base + path.posix.normalize(path.posix.join(path.posix.dirname(p.page!.html), to)).replace(/^\/+/, ""))
  const keys = Object.keys(imports).sort((a, b) => b.length - a.length)
  return code.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"'./][^"']*)\2/g, (whole, lead: string, q: string, spec: string) => {
    const key = keys.find((k) => k === spec || (k.endsWith("/") && spec.startsWith(k)))
    return key ? `${lead}${q}${target(imports[key]) + spec.slice(key.length)}${q}` : whole
  })
}

/**
 * /__canvas/page/<id>/<url>: the app's files for frames, at the URLs the app uses, with drafts merged in
 * (?fixes=a,b). /__canvas/page-api/<id>/<url>: its API calls, answered from recorded responses (or a backend).
 */
export async function servePage(p: P, kind: "file" | "api", rest: string, search: URLSearchParams, req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) {
  const cfg = p.page!
  if (kind === "file") {
    const url = "/" + rest
    const mount = Object.entries(cfg.mount).find(([prefix]) => url.startsWith(prefix))
    // a URL the page names relative to itself ("styles.css") is next to the page in the repo, as a browser would read it
    const beside = path.posix.join(path.posix.dirname(cfg.html), url.slice(1))
    const file = url === "/" || url === "/index.html" ? cfg.html : mount ? mount[1] + url.slice(mount[0].length) : fs.existsSync(path.join(p.abs, beside)) ? beside : null
    const keys = (search.get("fixes") ?? "").split(",").filter((k) => /^[\w-]+$/.test(k))
    const ext = path.extname(file ?? "").toLowerCase()
    // A module that needs compiling (TypeScript, JSX, Vue) or that imports packages by name (`import * as THREE from
    // "three"`, a Vite app's entry): Vite serves it, compiled, its imports resolved from the repo's own packages.
    // The browser follows the redirect, so the module's own relative imports go to Vite too.
    const abs0 = file ? path.join(p.abs, file) : ""
    if (file && abs0.startsWith(p.abs + path.sep) && fs.existsSync(abs0)) {
      const compiled = /\.(m?tsx?|jsx|vue|svelte)$/.test(file)
      const bare = ext === ".js" && !/<script[^>]*type=["']importmap/i.test(readHtml(p)) && /(?:^|[\n;])\s*(?:import|export)\s[^"'`]*?from\s*["'][^"'./][^"']*["']|(?:^|[\n;])\s*import\s*["'][^"'./][^"']*["']/.test(fs.readFileSync(abs0, "utf8"))
      if (compiled || bare) {
        res.statusCode = 302
        res.setHeader("Location", `/@fs${abs0}`)
        return res.end()
      }
    }
    if (file && /\.(css|js|html|json|svg)$/.test(file)) {
      const r = await pageFile(p, file, keys)
      if (!r) return (res.statusCode = 404), res.end("not found")
      res.setHeader("Content-Type", (MIME[ext] ?? "text/plain") + "; charset=utf-8")
      res.setHeader("Cache-Control", "no-store")
      if (r.conflicts.length) res.setHeader("X-Canvas-Conflicts", r.conflicts.join(","))
      // the app's own URLs for its files carry the frame's fixes, so a stylesheet's url() and imports get them too
      return res.end(ext === ".js" ? withImportMap(p, r.content) : r.content)
    }
    const abs = file ? path.join(p.abs, file) : ""
    if (!file || !abs.startsWith(p.abs + path.sep) || !fs.existsSync(abs)) return (res.statusCode = 404), res.end("not found")
    res.setHeader("Content-Type", MIME[ext] ?? "application/octet-stream")
    return fs.createReadStream(abs).pipe(res)
  }
  // API: a recorded answer first (the canvas stays the same every time), then the backend if one is configured
  const method = (req.method ?? "GET").toUpperCase()
  // the body is part of what was asked (two searches POST different bodies to one URL)
  const chunks: Buffer[] = []
  if (method !== "GET" && method !== "HEAD") for await (const c of req) chunks.push(c as Buffer)
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  const names = recordingCandidates(method, rest, search, body?.toString("utf8"))
  const name = names[names.length - 1]
  const dir = cfg.fixtures ? path.join(root, cfg.fixtures) : ""
  const found = dir && names.flatMap((n) => ["json", "txt"].map((x) => path.join(dir, `${n}.${x}`))).find((f) => fs.existsSync(f))
  if (found) {
    res.setHeader("X-Canvas-Recording", path.basename(found))
    res.setHeader("Content-Type", found.endsWith(".json") ? "application/json" : "text/event-stream")
    return res.end(fs.readFileSync(found))
  }
  if (cfg.proxy) {
    try {
      const r = await fetch(new URL("/" + rest + (search.size ? `?${search}` : ""), cfg.proxy), { method, headers: { "Content-Type": String(req.headers["content-type"] ?? "application/json") }, body })
      res.statusCode = r.status
      res.setHeader("Content-Type", r.headers.get("content-type") ?? "application/octet-stream")
      return res.end(Buffer.from(await r.arrayBuffer()))
    } catch {
      /* backend not running: fall through */
    }
  }
  res.statusCode = 503
  res.setHeader("Content-Type", "application/json")
  res.setHeader("X-Canvas-Recording", "none")
  res.end(JSON.stringify({ detail: `No recorded answer for ${method} /${rest}${search.size ? `?${search}` : ""} (add ${name}.json to ${cfg.fixtures ?? "the project's fixtures"}${body ? `, or ${names[0]}.json for this body only` : ""}).` }))
}
