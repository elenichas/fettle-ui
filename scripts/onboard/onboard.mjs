#!/usr/bin/env node
/**
 * Add a project to the canvas from a repo link:
 *
 *   node scripts/onboard/onboard.mjs <git url or path> [--id <id>] [--into <dir>] [--server http://localhost:5173] [--no-ai]
 *
 * 1. clone it (next to motioncn unless --into)        5. scan it
 * 2. detect its stack, styling, themes and checks     6. reload the canvas, then the AI step: sample content or
 * 3. install what it needs (node packages, Python)       components, and user flows, each self-checked and repaired once
 * 4. write the project folder (src/projects/<id>/)   7. summary: what it set up, what failed, what to decide
 *
 * Progress goes to <state>/onboard/<id>.json (the canvas shows it) and to stdout.
 */
import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { detect, detectApp, listApps } from "./detect.mjs"
import { pageComponentsFromCode } from "./page-components.mjs"
import { routerApp } from "./react-router-app.mjs"
import { tanstackApp } from "./tanstack-app.mjs"
import { emptySpecimens, exportsOf, findLibrary, install, previewCss, reactParts, reactPreviews, recordBackend, sh, stubFor, tailwindRoles } from "./setup.mjs"
import { findClaude, writeComponents, writeFlows, writeSpecimens } from "./ai.mjs"
import { codeSpecimens } from "./code-specimens.mjs"
import { flowsModule, linkFlows, nextRoutes, routesModule, screenIdOf } from "./next-routes.mjs"
import { selfCheck } from "./selfcheck.mjs"
import { pruneFlowsSource } from "./prune-flows.mjs"

const root = path.resolve(import.meta.dirname, "../..")
const stateDir = process.env.CANVAS_STATE ? path.resolve(process.env.CANVAS_STATE) : path.join(root, ".canvas")
const args = process.argv.slice(2)
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const source = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"))
if (!source) {
  console.error("usage: node scripts/onboard/onboard.mjs <git url or path> [--id <id>] [--into <dir>] [--server <canvas url>] [--no-ai]")
  process.exit(1)
}
const server = opt("--server") ?? "http://localhost:5173"
const useAi = !args.includes("--no-ai")
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")
const write = (f, s) => (fs.mkdirSync(path.dirname(f), { recursive: true }), fs.writeFileSync(f, s))
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

/* ── progress, for the canvas and the terminal ── */
const status = { source, id: opt("--id") ?? slug(path.basename(source).replace(/\.git$/, "")), state: "running", steps: [], notes: [], log: [], startedAt: new Date().toISOString() }
const statusFile = () => path.join(stateDir, "onboard", `${status.id}.json`)
const save = () => write(statusFile(), JSON.stringify(status, null, 2))
const log = (line) => {
  status.log = [...status.log, line].slice(-60)
  console.log(`  ${line}`)
  save()
}
async function step(name, fn) {
  const began = Date.now()
  const s = { name, state: "running", at: new Date(began).toISOString() }
  status.steps.push(s)
  console.log(`▸ ${name}`)
  save()
  try {
    const r = await fn()
    s.state = "done"
    if (typeof r === "string") s.detail = r
    return r
  } catch (e) {
    s.state = "failed"
    s.detail = String(e.message ?? e).slice(0, 800)
    throw e
  } finally {
    // timings: how long each step took, and for a check its slowest frames (where to look when onboarding is slow)
    s.ms = Date.now() - began
    if (/^(Check|Drive|Find)/.test(name) && status.lastCheck) s.slowest = Object.entries(status.lastCheck).filter(([, v]) => v.ms).sort((a, b) => b[1].ms - a[1].ms).slice(0, 5).map(([k, v]) => `${k} ${(v.ms / 1000).toFixed(1)}s`)
    console.log(`  (${(s.ms / 1000).toFixed(1)}s${s.slowest?.length ? `; slowest: ${s.slowest.join(", ")}` : ""})`)
    save()
  }
}
const canvas = (p, init) => fetch(`${server}/__canvas${p}`, init).then((r) => r.json())

try {
  /* 1 ── clone ── */
  const into = path.resolve(opt("--into") ?? path.dirname(root))
  const repo = await step("Get the code", async () => {
    if (fs.existsSync(source) && fs.statSync(source).isDirectory()) return (status.repo = path.resolve(source)), `Using ${source}`
    const dir = path.join(into, path.basename(source).replace(/\.git$/, ""))
    if (fs.existsSync(path.join(dir, ".git"))) return (status.repo = dir), `Already cloned at ${dir}`
    // the folder it goes in may not exist yet (git runs in it: a missing one reads as "git not found")
    fs.mkdirSync(into, { recursive: true })
    // blobless: the whole history (drafts read old commits, fixes are pushed from it), file contents fetched as needed
    await sh("git", ["clone", "--quiet", "--filter=blob:none", source, dir], into, log, 600_000).catch(async (e) => {
      // a server or a local path that cannot filter: an ordinary clone
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true })
      log(`a partial clone was refused (${String(e.message).split("\n")[0].slice(0, 120)}): cloning in full`)
      await sh("git", ["clone", "--quiet", source, dir], into, log, 600_000)
    })
    status.repo = dir
    return `Cloned into ${dir}`
  }).then(() => status.repo)

  /* 2 ── detect (in a monorepo: the app the person picks) ── */
  const apps = listApps(repo)
  let app = opt("--app")
  if (!app && apps.length === 1) app = apps[0].dir
  if (!app && apps.length > 1) {
    // several apps: ask which one, then run again with --app
    status.state = "choose"
    status.apps = apps
    status.steps.push({ name: "Choose an app", state: "running", detail: `This repo holds ${apps.length} apps. Which one should the canvas show?` })
    save()
    console.log(`\nA monorepo with ${apps.length} apps: ${apps.map((a) => `${a.dir} (${a.kind})`).join(", ")}. Run again with --app <dir>.`)
    process.exit(0)
  }
  if (app && !apps.some((a) => a.dir === app) && !fs.existsSync(path.join(repo, app, "package.json"))) throw new Error(`${app} is not an app in this repo.`)
  const info = await step("Work out the stack", async () => {
    const d = app ? detectApp(repo, app, { id: status.id, url: source }) : detect(repo, { id: status.id, url: source })
    status.notes.push(...d.notes)
    return d
  })
  const config = info.config
  status.id = config.id
  const dir = path.join(root, "src/projects", config.id)
  if (fs.existsSync(path.join(dir, "config.json")) && !args.includes("--force")) throw new Error(`src/projects/${config.id} exists already. Pass --id <another id>, or --force to set it up again.`)
  config.repo = path.relative(root, repo) || "."
  config.framework = info.framework

  /* 3 ── install ── */
  await step("Install what it needs", async () => {
    const done = await install(repo, info, log)
    return done.length ? `Installed ${done.join(" and ")}` : "Nothing to install"
  })
  info.twAnimate = fs.existsSync(path.join(repo, "node_modules/tw-animate-css"))
  info.root = root
  info.repo = repo

  /* 4 ── project folder ── */
  const setup = { entries: [], screens: [], notes: status.notes }
  await step("Write the canvas setup", async () => {
    write(path.join(dir, "preview.css"), previewCss(config, info))
    for (const [from, to] of Object.entries(config.stubs ?? {})) write(path.join(root, to), stubFor(read(path.join(repo, from)), from))
    if (info.react) {
      config.library = findLibrary(repo, config)
      status.notes.push(config.library.length ? `Library: ${config.library.length} files the app uses from several places (${config.library.slice(0, 4).join(", ")}${config.library.length > 4 ? ", …" : ""}).` : "No shared component files found: the canvas shows the app's screens.")
      write(path.join(dir, "config.json"), JSON.stringify(config, null, 2) + "\n")
      // a first scan for the tokens, so Autofix knows which are text, surface and border colours
      execFileSync(process.execPath, [path.join(root, "scripts/scan-project.mjs"), config.id], { cwd: root })
      const scan = JSON.parse(read(path.join(dir, "scan.json")))
      if (info.styling === "tailwind") config.autofix = { styling: "tailwind", ...tailwindRoles(repo, config, scan.tokens) }
      // entries: every exported component of the library files
      for (const f of config.library) {
        const section = path.basename(f).replace(/\.(t|j)sx$/, "").replace(/[-_]/g, " ").replace(/^\w/, (c) => c.toUpperCase())
        for (const name of exportsOf(read(path.join(repo, f)))) {
          const c = scan.components.find((x) => x.file === f && x.name === name)
          setup.entries.push({ id: slug(`${name}`) === "themes" ? "themes-component" : slug(name), title: name, file: f, line: c?.line ?? 1, section })
        }
      }
      // ids are unique; a name used twice gets its file's name
      for (const e of setup.entries) if (setup.entries.filter((x) => x.id === e.id).length > 1) e.id = slug(`${path.basename(e.file).replace(/\.(t|j)sx$/, "")}-${e.title}`)
      // a Next.js app's pages are its screens (read from app/, no AI); any other app has one screen, written by the AI
      // a React Router app's routes are its screens too, read from its entry file, which is copied with a memory router
      // so the app runs in a frame (react-router-app.mjs, no AI)
      const router = config.framework === "next" ? null : (tanstackApp(repo, config) ?? routerApp(repo, config))
      if (router) {
        write(path.join(dir, "router-app.tsx"), router.source)
        config.routerApp = router.entry
        write(path.join(dir, "config.json"), JSON.stringify(config, null, 2) + "\n")
        if (!router.routes.length && !router.dynamic.length) status.notes.push(`No router: the app is one screen, ${router.entry} as it mounts it.`)
        else status.notes.push(`Routes: ${router.routes.length} read from ${router.entry} (${/tanstack/.test(router.source.slice(0, 600)) ? "TanStack Router" : "React Router"})${router.dynamic.length ? `; ${router.dynamic.length} need a parameter and are not shown as screens (${router.dynamic.slice(0, 4).join(", ")}${router.dynamic.length > 4 ? "…" : ""})` : ""}.`)
      }
      const routes = config.framework === "next" ? nextRoutes(repo, config) : (router?.routes ?? [])
      write(path.join(dir, "routes.tsx"), routesModule(config, config.framework === "next" ? routes : []))
      const shown = routes.filter((r) => !r.server && !r.path.includes("["))
      setup.screens = shown.length ? shown.map((r) => ({ id: screenIdOf(r.path), title: r.path === "/" ? "Home" : r.path, route: r.path, files: [r.page, ...r.layouts], ...(r.component ? { component: r.component } : {}) })) : [{ id: "screen-app", title: "The app", ...(router ? { route: "/" } : {}) }]
      if (!shown.some((r) => r.path === "/") && shown.length) setup.screens.unshift({ id: "screen-app", title: "The app", route: "/" })
      // no entry that mounts the app (a build script makes it, a library of components) and no AI to write the first
      // screen: the canvas shows the components alone, and says so, instead of a screen that cannot render
      if (!router && !shown.length && !(useAi && findClaude())) {
        setup.screens = []
        status.notes.push("No file mounts the app (no createRoot in an entry the canvas can find): its components are shown on their own, without a screen of the whole app.")
      }
      if (routes.length && config.framework === "next") status.notes.push(`Pages: ${routes.length} in app/ (${shown.length} shown as screens${routes.length > shown.length ? `; ${routes.length - shown.length} need the server or a parameter: ${routes.filter((r) => !shown.includes(r)).map((r) => r.path).join(", ")}` : ""}).`)
      write(path.join(dir, "parts.tsx"), reactParts(config, config.library, repo))
      write(path.join(dir, "previews.tsx"), reactPreviews(config))
      // sample content from the code (no AI); the AI step, when it runs, rewrites the file. A file someone or the AI
      // wrote is kept.
      const specimensFile = path.join(dir, "specimens.tsx")
      if (!fs.existsSync(specimensFile) || /written by onboarding from the code/.test(read(specimensFile))) {
        const { source, covered } = codeSpecimens(config, setup.entries, repo)
        write(specimensFile, covered.length ? source : emptySpecimens(config))
        for (const e of setup.entries) if (covered.includes(e.id)) (e.specimen = true), (e.sample = "code")
        if (covered.length) status.notes.push(`Sample content from the code (no AI) for ${covered.length} of ${setup.entries.length} components.`)
      }
      write(path.join(dir, "manifest.ts"), `/** The ${config.name} canvas, built from config.json and setup.json (written by onboarding). */\nimport config from "./config.json"\nimport setup from "./setup.json"\nimport { reactManifest } from "@/project/model/react-manifest"\n\n// both are read as plain JSON (setup's "ai" reads as any string; themes whose appearances set different attributes\n// read as a union TypeScript will not match): they are the shapes onboarding wrote\nexport const manifest = reactManifest(config as Parameters<typeof reactManifest>[0], setup as Parameters<typeof reactManifest>[1])\n`)
    } else {
      const rec = await recordBackend(repo, config, root, log)
      status.notes.push(rec.note)
      config.components = []
      config.views = [{ id: "page", title: "First screen", drive: [] }]
      write(path.join(dir, "previews.tsx"), `/** Previews for the ${config.name} canvas: the app's own page in each frame (generated by onboarding). */\nimport * as React from "react"\nimport config from "./config.json"\nimport { pagePreviews } from "@/preview/repo-page"\n\nconst scan = Object.values(import.meta.glob<Parameters<typeof pagePreviews>[2]>("./scan.json", { eager: true, import: "default" }))[0] ?? {}\nexport const previews = pagePreviews(config.id, config, scan)\nexport const parts: Record<string, React.ComponentType> = {}\nexport const Parts = React.createContext(parts)\nexport const modules = {}\nexport function AutoFrame({ children }: { children: React.ReactNode }) {\n  return <div style={{ padding: 20 }}>{children}</div>\n}\n`)
      write(path.join(dir, "manifest.ts"), `/** The ${config.name} canvas, built from config.json and the scan (written by onboarding). */\nimport config from "./config.json"\nimport { pageManifest } from "@/project/model/page-manifest"\n\nconst scan = Object.values(import.meta.glob<Parameters<typeof pageManifest>[1]>("./scan.json", { eager: true, import: "default" }))[0] ?? { components: [], themes: [] }\nexport const manifest = pageManifest(config, scan, { summary: "Set up by onboarding." })\n`)
    }
    write(path.join(dir, "setup.json"), JSON.stringify(setup, null, 2) + "\n")
    if (!fs.existsSync(path.join(dir, "flows.ts"))) write(path.join(dir, "flows.ts"), `import type { Flow } from "@/project/canvases/flows/flows"\n\n/** The app's user flows (written by onboarding's AI step). */\nexport const flows: Flow[] = []\n`)
    write(path.join(dir, "config.json"), JSON.stringify(config, null, 2) + "\n")
    return `src/projects/${config.id}/`
  })

  /* 5 ── scan ── */
  const rescan = () => execFileSync(process.execPath, [path.join(root, "scripts/scan-project.mjs"), config.id], { cwd: root }).toString().trim()
  await step("Scan it", async () => rescan())

  /* 6 ── reload the canvas with the new project, then the AI step and the self-check ── */
  await step("Load it on the canvas", async () => {
    await canvas("/reload", { method: "POST" }).catch(() => null)
    // the dev server restarts to load the new project; one that no longer answers at all has stopped (often a package
    // of the repo it could not bundle): say so now, instead of after a minute of waiting
    let gone = 0
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 500))
      const s = await canvas("/status").catch((e) => (/ECONNREFUSED|fetch failed/i.test(String(e?.cause?.code ?? e?.message ?? e)) ? (gone++, null) : null))
      if (s) gone = 0
      if (gone >= 16) throw new Error(`The dev server at ${server} stopped while loading the project and did not come back: its terminal says why (often a package of the repo it could not bundle). Start it again; the project folder is written, so onboarding can be run again with --force.`)
      if (s && config.id in s) {
        // the frames' styles and previews must compile, or every frame fails for one reason: say which
        // (the status may have come from the server before it restarted: a connection dropped by the restart is not
        // an answer, so it waits for the restarted one)
        let restarting = false
        for (const f of ["preview.css", "previews.tsx"]) {
          const r = await fetch(`${server}/src/projects/${config.id}/${f}`).catch(() => null)
          if (!r) {
            restarting = true
            break
          }
          if (!r.ok) {
            const msg = (await r.text()).match(/"message":"((?:[^"\\]|\\.)*)"/)?.[1] ?? `HTTP ${r.status}`
            throw new Error(`${f} does not compile: ${msg}`)
          }
        }
        if (restarting) continue
        return "The dev server knows the project, and its preview styles compile"
      }
    }
    throw new Error(`The canvas at ${server} did not pick up the project. Is the dev server running?`)
  })
  const ai = useAi && findClaude()
  if (useAi && !ai) status.notes.push("The Claude Code CLI is not installed: no sample content or flows were written. Install it and run onboarding again.")
  /** Driven frames are checked at desktop and phone width: an app often hides its navigation behind a menu on a phone. */
  /**
   * Before frames load: ask the dev server for the project's modules once, so the repo's own packages are bundled
   * (server/repo-deps.ts) before any frame imports them. A bundle built while frames are loading reloads the modules
   * they have, and a frame can end up with two copies of a package (two routers: "useNavigate() may be used only in
   * the context of a <Router>").
   */
  const warm = async () => {
    for (const f of fs.readdirSync(dir).filter((x) => /^(router-app|specimens(-\d+)?|parts|previews)\.tsx$/.test(x)))
      await fetch(`${server}/src/projects/${config.id}/${f}`).catch(() => null)
  }
  const check = async (targets) => (await warm(), selfCheck(server, config.id, targets.flatMap((t) => (t.drive && !t.once ? [t, { ...t, key: `${t.key} (phone)`, width: 390 }] : [t])), { log }))
  const theme = JSON.parse(read(path.join(dir, "config.json"))).themes?.[0]?.appearances?.[0]?.id ?? "default"

  /* The flows (AI) need only the scan and the first screen's sample (screen-app, in the first specimens): they are
     traced while the components are checked and repaired, instead of after. */
  const scanNow = () => JSON.parse(read(path.join(dir, "scan.json")))
  const flowsInput = () => {
    const scan = scanNow()
    return { root, repo, config, screenFile: path.join(dir, fs.existsSync(path.join(dir, "specimens-1.tsx")) ? "specimens-1.tsx" : "specimens.tsx"), base: info.react ? "screen-app" : "page", components: info.react ? [...new Set(scan.components.map((c) => c.name))] : config.components.map((c) => c.name), navigation: scan.navigation ?? [] }
  }
  let earlyFlows
  /** What the check of the components and screens found: a flow screen with no presses is one of those screens. */
  let screenChecks = {}
  /**
   * Drive every screen of the flows. A screen reached with no presses is the screen itself, which the check before
   * opened at desktop width: that result stands, and only the phone width is driven (each was a whole copy of the app,
   * opened a second time).
   */
  const driveFlows = async (flows) => {
    const known = {}
    const targets = []
    for (const f of flows)
      for (const s of f.screens) {
        const t = { key: `${f.id}/${s.id}`, id: s.base, drive: s.drive, width: 1280, theme }
        if (!s.drive.length && screenChecks[s.base]?.ok) (known[t.key] = { ok: true }), targets.push({ ...t, key: `${t.key} (phone)`, width: 390, once: true })
        else targets.push(t)
      }
    return { ...known, ...(await check(targets)) }
  }
  const settle = (ms) => new Promise((r) => setTimeout(r, ms))
  const fails = (r) => Object.values(r ?? {}).filter((x) => !x.ok).length

  if (info.react) {
    const targets = () => [...setup.entries.map((e) => ({ key: e.id, id: e.id, width: 900, theme })), ...setup.screens.map((s) => ({ key: s.id, id: s.id, width: 1280, fixed: true, theme }))]
    const checkAll = () =>
      step("Check every component renders", async () => {
        const r = await check(targets())
        status.lastCheck = r
        const bad = Object.values(r).filter((x) => !x.ok).length
        return `${Object.keys(r).length - bad} of ${Object.keys(r).length} render${bad ? `; ${bad} do not` : ""}`
      }).then(() => status.lastCheck)
    const specimensFile = path.join(dir, "specimens.tsx")
    // Sample content is written in parts, by AI calls at once (one call for a big kit took minutes): whole library
    // files per part, balanced by count, the first screen (heavier) in the first. A small app keeps one file.
    const groups = specimenGroups(setup.entries)
    const parts = groups.length > 1 ? groups.map((_, i) => path.join(dir, `specimens-${i + 1}.tsx`)) : [specimensFile]
    const allText = () => parts.map(read).join("\n")
    const markSpecimens = (by) => {
      const text = allText()
      for (const e of setup.entries) {
        e.specimen = new RegExp(`["']?${e.id}["']?\\s*:`).test(text)
        e.sample = e.specimen ? by : undefined
      }
      write(path.join(dir, "setup.json"), JSON.stringify(setup, null, 2) + "\n")
    }
    /** The parts' AI calls at once; the flows start as soon as the part with the first screen is written. */
    const writeParts = async (failedByPart) => {
      const runs = groups.map((entries, i) => {
        if (failedByPart && !Object.keys(failedByPart[i]).length) return Promise.resolve("nothing to repair")
        return writeSpecimens({ root, repo, config, entries, failed: failedByPart?.[i], file: parts[i], screen: i === 0, ...(groups.length > 1 ? { part: { n: i + 1, of: groups.length } } : {}) }).then((r) => {
          // (settled into a value, so a failure waits to be reported by its own step instead of ending the process)
          if (i === 0 && !failedByPart) earlyFlows = writeFlows(flowsInput()).then((x) => ({ r: x }), (e) => ({ e }))
          return r
        })
      })
      const done = await Promise.allSettled(runs)
      if (groups.length > 1) {
        // the index: each part loads on its own, so one that does not compile leaves the others' samples
        write(specimensFile, specimensIndex(parts.length))
        for (const f of fs.readdirSync(dir).filter((f) => /^specimens-\d+\.tsx$/.test(f) && !parts.includes(path.join(dir, f)))) fs.rmSync(path.join(dir, f))
      }
      const bad = done.filter((d) => d.status === "rejected")
      if (bad.length === done.length) throw bad[0].reason
      if (bad.length) log(`${bad.length} of ${done.length} sample-content parts failed: ${String(bad[0].reason?.message ?? bad[0].reason).slice(0, 200)}`)
      const ran = groups.map((g, i) => (!failedByPart || Object.keys(failedByPart[i]).length ? g.length : 0)).filter(Boolean)
      return groups.length > 1 ? `${ran.length === 1 ? "1 part" : `${ran.length} parts at once`} (${ran.join(", ")} components)${bad.length ? `; ${bad.length} failed` : ""}` : done[0].value
    }
    // With the AI step, the samples written from the code are replaced before anyone sees them: checking them first
    // only cost time (its result was never used). Without it, they are what the canvas shows, and are checked.
    let result = ai ? undefined : await checkAll()
    if (ai) {
      for (let round = 1; round <= 2; round++) {
        const failed = round === 1 ? undefined : Object.fromEntries(Object.entries(result).filter(([, v]) => !v.ok).map(([k, v]) => [k, v.why]))
        if (round === 2 && !Object.keys(failed).length) break
        // each failure goes to the part that has its sample; a screen's, to the part with the first screen
        const home = (key) => Math.max(0, groups.findIndex((g) => g.some((e) => e.id === key)))
        const failedByPart = failed && groups.map((_, i) => Object.fromEntries(Object.entries(failed).filter(([k]) => home(k) === i)))
        const previous = parts.map(read)
        await step(round === 1 ? "Write sample content (AI)" : "Repair what did not render (AI)", () => writeParts(failedByPart))
        markSpecimens("ai")
        // the samples are the AI's now: say so instead of the code's
        status.notes = status.notes.filter((n) => !n.startsWith("Sample content from the code"))
        if (round === 1) status.notes.push(`Sample content written by AI for ${setup.entries.filter((e) => e.specimen).length} of ${setup.entries.length} components (it replaced the samples written from the code).`)
        await settle(1000)
        const next = await checkAll()
        // a repair is kept only if it helped: one that breaks more than it fixes goes back to the version before it
        if (round === 2 && fails(next) > fails(result)) {
          parts.forEach((f, i) => write(f, previous[i]))
          markSpecimens("ai")
          status.lastCheck = result
          log(`The repair left ${fails(next)} not rendering instead of ${fails(result)}: kept the version before it`)
        } else result = next
      }
    }
    screenChecks = result ?? {}
    setup.failed = Object.fromEntries(Object.entries(result ?? {}).filter(([, v]) => !v.ok).map(([k, v]) => [k, v.why]))
    write(path.join(dir, "setup.json"), JSON.stringify(setup, null, 2) + "\n")
  } else if (!ai) {
    // page apps without the AI step: at least the app's own page must start (its files load, its scripts run)
    await step("Check the app's page starts", async () => {
      const r = await check([{ key: "First screen", id: "screen-page", width: 1280, fixed: true, theme }])
      status.lastCheck = r
      if (!r["First screen"]?.ok) throw new Error(`The app's page does not start on the canvas: ${r["First screen"]?.why ?? "no result"}`)
      return "The page loads its files and starts"
    })
    // Its components and views, read from its own stylesheet and navigation (page-components.mjs): the parts its CSS
    // gives a box of their own, and the links its navigation offers. Each is then looked for on the running page, on
    // the first screen and after pressing through each view; what is not found is left out and listed.
    const pageFiles = (re) => config.page.files.filter((f) => re.test(f)).map((f) => read(path.join(repo, f))).join("\n")
    const guess = pageComponentsFromCode({ css: pageFiles(/\.css$/), markup: pageFiles(/\.(html|js)$/), html: read(path.join(repo, config.page.html)) })
    if (guess.components.length) {
      Object.assign(config, { components: guess.components, views: guess.views.length ? guess.views : config.views })
      write(path.join(dir, "config.json"), JSON.stringify(config, null, 2) + "\n")
      rescan()
      await new Promise((r) => setTimeout(r, 3000))
      await step("Find each component on the page", async () => {
        const viewTargets = config.views.map((v) => ({ key: `view: ${v.title}`, id: `screen-${v.id}`, width: 1280, fixed: true, theme }))
        // (each is looked for once, at desktop width: `once`. The canvas checks every width later, as for any component.)
        const first = await check([...config.components.map((c) => ({ key: c.name, id: "page", drive: [], focus: c.name, width: 1280, theme, once: true })), ...viewTargets])
        const found = new Set(config.components.filter((c) => first[c.name]?.ok).map((c) => c.name))
        const reached = config.views.filter((v) => first[`view: ${v.title}`]?.ok)
        // Not on the first screen: it may live on another view, shown after pressing that view's link. Only the parts
        // the page itself has in its markup are tried there; one that only a script writes appears after some action
        // the canvas cannot guess, and is left out.
        const pageHtml = read(path.join(repo, config.page.html))
        const inPage = (c) => new RegExp(`class="[^"]*\\b${c.selector.slice(1)}\\b`).test(pageHtml)
        for (const v of reached.filter((x) => x.drive.length)) {
          const left = config.components.filter((c) => !found.has(c.name) && inPage(c))
          if (!left.length) break
          const r = await check(left.map((c) => ({ key: c.name, id: "page", drive: v.drive, focus: c.name, width: 1280, theme, once: true })))
          for (const c of left) if (r[c.name]?.ok) (found.add(c.name), (c.show = v.drive))
        }
        const missing = config.components.filter((c) => !found.has(c.name)).map((c) => c.name)
        config.components = config.components.filter((c) => found.has(c.name))
        config.views = reached.length ? reached : [{ id: "page", title: "First screen", drive: [] }]
        write(path.join(dir, "config.json"), JSON.stringify(config, null, 2) + "\n")
        rescan()
        status.notes.push(`Components from the stylesheet (no AI): ${config.components.length} found on the page${missing.length ? `; ${missing.length} not found and left out (${missing.slice(0, 8).join(", ")}${missing.length > 8 ? "…" : ""}): they may only appear after an action` : ""}.`)
        return `${config.components.length} of ${config.components.length + missing.length} found; ${config.views.length} view${config.views.length === 1 ? "" : "s"}`
      })
      // one flow from the app's own navigation: each view, reached by pressing its link
      if (config.views.length > 1) {
        const flow = {
          id: "views",
          title: "Move around the app",
          goal: "Every view the navigation offers, each reached by pressing its link (read from the page, no AI).",
          screens: config.views.map((v) => ({ id: v.id, title: v.title, base: "page", drive: v.drive, ...(v.drive.length ? { action: `Press “${v.drive[v.drive.length - 1]}”` } : {}) })),
        }
        write(path.join(dir, "flows.ts"), `import type { Flow } from "@/project/canvases/flows/flows"\n\n/** The app's views, from the links in its navigation (written by onboarding, no AI). */\nexport const flows: Flow[] = ${JSON.stringify([flow], null, 2)}\n`)
        status.notes.push(`Flows from the navigation links (no AI): 1 flow, ${config.views.length} screens.`)
      }
    } else status.notes.push("No components could be read from the stylesheet (no class has a box of its own that the page uses). With the Claude Code CLI, onboarding can find them.")
  } else if (ai) {
    // page apps: which parts are components, verified by finding each one on the running page
    const css = config.page.files.filter((f) => f.endsWith(".css")).map((f) => read(path.join(repo, f))).join("\n")
    const candidates = [...new Set([...css.matchAll(/(?:^|[}\s,])\.([a-z][\w-]*)\s*{[^}]*(?:background|border|box-shadow|border-radius)\s*:/g)].map((m) => m[1]))].slice(0, 80)
    let failed
    for (let round = 1; round <= 2; round++) {
      await step(round === 1 ? "Find the components (AI)" : "Repair components not found (AI)", async () => writeComponents({ root, repo, config, candidates, failed }))
      const found = JSON.parse(read(path.join(dir, "components.json")) || "{}")
      Object.assign(config, { components: found.components ?? [], views: found.views?.length ? found.views : config.views })
      write(path.join(dir, "config.json"), JSON.stringify(config, null, 2) + "\n")
      rescan()
      await new Promise((r) => setTimeout(r, 3000))
      const r = await step("Find each component on the page", async () => {
        const targets = [
          ...config.components.map((c) => ({ key: c.name, id: "page", drive: c.show ?? [], focus: c.name, theme })),
          ...config.views.map((v) => ({ key: `view: ${v.title}`, id: `screen-${v.id}`, width: 1280, fixed: true, theme })),
        ]
        status.lastCheck = await check(targets)
        const bad = Object.values(status.lastCheck).filter((x) => !x.ok).length
        const n = Object.keys(status.lastCheck).length
        return `${n - bad} of ${n} found (desktop and phone)${bad ? `; ${bad} not` : ""}`
      }).then(() => status.lastCheck)
      failed = Object.fromEntries(Object.entries(r).filter(([, v]) => !v.ok).map(([k, v]) => [k, v.why]))
      if (!Object.keys(failed).length) break
    }
    // what is still not found leaves the config, and is listed
    const missing = [...new Set(Object.keys(failed ?? {}).map((k) => k.replace(/ \(phone\)$/, "")))]
    if (missing.length) {
      config.components = config.components.filter((c) => !missing.includes(c.name))
      config.views = config.views.filter((v) => !missing.includes(`view: ${v.title}`))
      write(path.join(dir, "config.json"), JSON.stringify(config, null, 2) + "\n")
      rescan()
      status.notes.push(`Left out because the canvas could not find them on the page: ${missing.join(", ")}.`)
    }
  }

  /* flows, for both kinds: written, then each screen driven; a flow stops before its first screen that fails */
  if (ai) {
    let failed
    let previousFlows = ""
    for (let round = 1; round <= 2; round++) {
      await step(round === 1 ? "Trace the user flows (AI)" : "Repair flow steps that failed (AI)", async () => {
        if (round === 1 && earlyFlows) {
          const { r, e } = await earlyFlows
          if (e) throw e
          return r
        }
        return writeFlows({ ...flowsInput(), failed })
      })
      if (info.react) (setup.flowsBy = "ai"), write(path.join(dir, "setup.json"), JSON.stringify(setup, null, 2) + "\n")
      await settle(1000)
      const flows = await loadFlows(dir)
      const r = await step("Drive every flow screen", async () => {
        status.lastCheck = await driveFlows(flows)
        const bad = Object.values(status.lastCheck).filter((x) => !x.ok).length
        const n = Object.keys(status.lastCheck).length
        return `${n - bad} of ${n} screens reached (desktop and phone)${bad ? `; ${bad} not` : ""}`
      }).then(() => status.lastCheck)
      const nowFailed = Object.fromEntries(Object.entries(r).filter(([, v]) => !v.ok).map(([k, v]) => [k, v.why]))
      // a repair is kept only if it helped: one that reaches fewer screens goes back to the flows before it
      if (round === 2 && Object.keys(nowFailed).length > Object.keys(failed).length) {
        write(path.join(dir, "flows.ts"), previousFlows)
        log(`The repair left ${Object.keys(nowFailed).length} screens unreached instead of ${Object.keys(failed).length}: kept the flows before it`)
        break
      }
      failed = nowFailed
      if (!Object.keys(failed).length) break
      previousFlows = read(path.join(dir, "flows.ts"))
    }
    if (failed && Object.keys(failed).length) {
      // keep each flow up to its first screen that cannot be reached; say so
      failed = Object.fromEntries(Object.entries(failed).map(([k, v]) => [k.replace(/ \(phone\)$/, ""), v]))
      const text = read(path.join(dir, "flows.ts"))
      write(path.join(dir, "flows.ts"), pruneFlowsSource(text, failed))
      status.notes.push(`Flow screens the canvas could not reach were left out: ${Object.entries(failed).map(([k, v]) => `${k} (${v})`).join("; ")}.`)
    }
  }

  /* flows without AI: a Next.js app's pages, linked as its code links them; driven, and links that cannot be pressed
     (shown only when signed in) routed around */
  if (!ai && info.react && (config.framework === "next" || config.routerApp)) {
    const routes = config.framework === "next" ? nextRoutes(repo, config) : (routerApp(repo, config)?.routes ?? [])
    if (routes.some((r) => !r.server)) {
      const blocked = new Set()
      let failed = {}
      let flows = []
      for (let round = 1; round <= 3; round++) {
        flows = linkFlows(repo, config, routes, blocked)
        write(path.join(dir, "flows.ts"), flowsModule(flows))
        await settle(1000)
        const r = await step(round === 1 ? "Drive the flows between pages (from the code)" : "Drive them again, around links that could not be pressed", async () => {
          status.lastCheck = await driveFlows(flows)
          const bad = Object.values(status.lastCheck).filter((x) => !x.ok).length
          const n = Object.keys(status.lastCheck).length
          return `${n - bad} of ${n} screens reached (desktop and phone)${bad ? `; ${bad} not` : ""}`
        }).then(() => status.lastCheck)
        failed = Object.fromEntries(Object.entries(r).filter(([, v]) => !v.ok).map(([k, v]) => [k, v.why]))
        // the link that could not be pressed on the desktop (the step the check names) is not a way between those
        // pages here: go around it
        const newly = flows
          .flatMap((f) => f.screens.map((x) => ({ x, why: failed[`${f.id}/${x.id}`] })))
          .map(({ x, why }) => x.edges?.[Number(why?.match(/\(step (\d+)\)/)?.[1] ?? 0) - 1])
          .filter((e) => e && !blocked.has(e))
        if (!Object.keys(failed).length || !newly.length) break
        newly.forEach((e) => blocked.add(e))
      }
      if (Object.keys(failed).length) {
        const short = Object.fromEntries(Object.entries(failed).map(([k, v]) => [k.replace(/ \(phone\)$/, ""), v]))
        write(path.join(dir, "flows.ts"), pruneFlowsSource(read(path.join(dir, "flows.ts")), short))
        status.notes.push(`Flow screens the canvas could not reach were left out: ${Object.entries(short).map(([k, v]) => `${k} (${v})`).join("; ")}.`)
      }
      setup.flowsBy = "code"
      write(path.join(dir, "setup.json"), JSON.stringify(setup, null, 2) + "\n")
      status.notes.push(`Flows between pages from the links in the code (no AI): ${flows.length} flow${flows.length === 1 ? "" : "s"}, ${flows.reduce((n, f) => n + f.screens.length, 0)} screens.`)
    }
  }

  /* 7 ── summary ── */
  rescan()
  // Live-check results saved while onboarding ran describe samples it has since rewritten (a sample that did not
  // render, a button with no name): the canvas checks everything afresh once it opens the finished project.
  fs.rmSync(path.join(stateDir, "results", `${config.id}.json`), { force: true })
  status.state = "done"
  status.ms = Date.now() - Date.parse(status.startedAt)
  status.summary = summarise(dir, config, info)
  status.summary.push(`Took ${Math.round(status.ms / 1000)}s: ${status.steps.map((s) => `${s.name} ${Math.round((s.ms ?? 0) / 1000)}s`).join(", ")}.`)
  save()
  console.log(`\n${status.summary.join("\n")}\n\nOpen ${server}/p/${config.id}`)
} catch (e) {
  status.state = "failed"
  status.error = String(e.message ?? e).slice(0, 1500)
  save()
  console.error(`\nOnboarding failed: ${status.error}`)
  process.exit(1)
}

/** flows.ts as data, without running TypeScript: the dev server compiles it for us. */
async function loadFlows(dir) {
  const r = await fetch(`${server}/src/projects/${path.basename(dir)}/flows.ts?t=${Date.now()}`).then((x) => x.text())
  const url = `data:text/javascript,${encodeURIComponent(r.replace(/^import .*$/gm, ""))}`
  return (await import(url)).flows ?? []
}

function summarise(dir, config, info) {
  const scan = JSON.parse(read(path.join(dir, "scan.json")) || "{}")
  const setup = JSON.parse(read(path.join(dir, "setup.json")) || "{}")
  const lines = [`${config.name} is on the canvas.`, ...status.notes.map((n) => `· ${n}`)]
  if (info.react) {
    const shown = setup.entries.filter((e) => e.specimen).length
    lines.push(`· ${setup.entries.length} library components (${shown} with sample content), ${scan.components?.length ?? 0} components in the scan.`)
    if (Object.keys(setup.failed ?? {}).length) {
      // one line per reason, not per component: a shared cause (a module that does not load) is said once
      const byWhy = new Map()
      for (const [k, v] of Object.entries(setup.failed)) byWhy.set(v, [...(byWhy.get(v) ?? []), k])
      lines.push(`· Not rendering yet: ${[...byWhy].map(([why, ids]) => `${ids.length > 4 ? `${ids.slice(0, 4).join(", ")} and ${ids.length - 4} more` : ids.join(", ")} (${why.slice(0, 180)})`).join("; ")}.`)
    }
  } else lines.push(`· ${config.components.length} components, ${config.views.length} views.`)
  lines.push("To decide: whether the library and components are the right ones, and the flows' names. Everything is in src/projects/" + config.id + "/ and can be edited.")
  return lines
}

/**
 * Library entries in parts for sample content written at once: about 16 components a part, at most 4, a file's
 * components together (they share imports and examples), balanced by count; the first part also has the first screen,
 * which counts as 8.
 */
function specimenGroups(entries) {
  const n = Math.min(4, Math.max(1, Math.ceil(entries.length / 16)))
  if (n === 1) return [entries]
  const files = new Map()
  for (const e of entries) files.set(e.file, [...(files.get(e.file) ?? []), e])
  const byFile = [...files.values()].sort((a, b) => b.length - a.length)
  const groups = Array.from({ length: n }, () => [])
  const weight = groups.map((_, i) => (i === 0 ? 8 : 0))
  for (const f of byFile) {
    const i = weight.indexOf(Math.min(...weight))
    groups[i].push(...f)
    weight[i] += f.length
  }
  return groups.filter((g, i) => i === 0 || g.length)
}

/** specimens.tsx when the samples are in parts: each part loads on its own, so a broken one costs only its samples. */
function specimensIndex(n) {
  const imports = Array.from({ length: n }, (_, i) => `import("./specimens-${i + 1}")`).join(", ")
  return `// @ts-nocheck: the parts are written by AI (see each)
/** Sample content, written by onboarding's AI step in ${n} parts at once (specimens-1.tsx … specimens-${n}.tsx). */
import type * as React from "react"

const loaded = await Promise.allSettled([${imports}])
for (const [i, r] of loaded.entries()) if (r.status === "rejected") console.error(\`[canvas] specimens-\${i + 1}.tsx could not be loaded; its components render with no props.\`, r.reason)
export const specimens: Record<string, () => React.ReactNode> = Object.assign({}, ...loaded.map((r) => (r.status === "fulfilled" ? r.value.specimens : {})))
`
}
