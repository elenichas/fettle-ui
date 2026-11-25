#!/usr/bin/env node
/**
 * After main moves: a React Router app's screens, read again from its entry file (no AI).
 *
 *   node scripts/onboard/refresh-routes.mjs <project id> [--flows]
 *
 * Onboarding copies the app's entry with a memory router (router-app.tsx) and lists its routes as screens
 * (setup.json). Both are a picture of main as it was that day: a route added since is a screen the canvas does not
 * show, and pressing the button that leads to it goes nowhere. This writes both again from the entry as it is now.
 * Screens that are still there keep their place and their names; a new route becomes a screen; a route that is gone
 * leaves. Everything else in setup.json (the library's components, the review, the notes) is left as it is.
 * Prints what changed as one line of JSON: { added: [route], removed: [route] }.
 */
import fs from "node:fs"
import path from "node:path"
import { routerApp } from "./react-router-app.mjs"
import { tanstackApp } from "./tanstack-app.mjs"
import { flowsModule, linkFlows, screenIdOf } from "./next-routes.mjs"

const root = path.resolve(import.meta.dirname, "../..")
const id = process.argv[2]
const dir = path.join(root, "src/projects", id ?? "")
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"))
const none = () => (console.log(JSON.stringify({ added: [], removed: [] })), process.exit(0))
if (!id || !fs.existsSync(path.join(dir, "config.json")) || !fs.existsSync(path.join(dir, "setup.json"))) none()
const config = read(path.join(dir, "config.json"))
// only an app onboarding set up this way: its screens are its routes
if (!config.routerApp) none()
const repo = path.resolve(dir, "../../..", config.repo)
const router = fs.existsSync(repo) ? (tanstackApp(repo, config) ?? routerApp(repo, config)) : null
if (!router) none()

const setup = read(path.join(dir, "setup.json"))
const before = (setup.screens ?? []).filter((s) => s.route)
const shown = router.routes.filter((r) => !r.server && !r.path.includes("["))
const screens = shown.map((r) => {
  const was = before.find((s) => s.route === r.path)
  return { ...(was ?? { id: screenIdOf(r.path), title: r.path === "/" ? "Home" : r.path, route: r.path }), files: [r.page, ...r.layouts], ...(r.component ? { component: r.component } : {}) }
})
if (!screens.some((s) => s.route === "/")) screens.unshift(before.find((s) => s.id === "screen-app") ?? { id: "screen-app", title: "The app", ...(screens.length ? { route: "/" } : {}) })
const added = screens.filter((s) => s.route && !before.some((b) => b.route === s.route)).map((s) => s.route)
const removed = before.filter((b) => !screens.some((s) => s.route === b.route)).map((b) => b.route)

const write = (f, text) => fs.readFileSync(f, "utf8") !== text && fs.writeFileSync(f, text)
write(path.join(dir, "router-app.tsx"), router.source)
if (added.length || removed.length || JSON.stringify(setup.screens) !== JSON.stringify(screens)) fs.writeFileSync(path.join(dir, "setup.json"), JSON.stringify({ ...setup, screens }, null, 2) + "\n")
// The flows, traced again from the code (the links, and the buttons and forms that go to a page), whenever they were
// traced that way, or the app's routes changed: a flow traced before the change does not know the new screen, and may
// press its way to a page that is gone. No AI: flows a person or the AI wrote are kept until the routes change.
const flowsFile = path.join(dir, "flows.ts")
let flows = "kept"
// (--flows traces them again whatever they were: for a project whose flows were traced before this could read forms)
if (process.argv.includes("--flows") || setup.flowsBy !== "ai" || added.length || removed.length || !fs.existsSync(flowsFile)) {
  const traced = linkFlows(repo, config, router.routes)
  if (traced.length) {
    const text = flowsModule(traced)
    if (!fs.existsSync(flowsFile) || fs.readFileSync(flowsFile, "utf8") !== text) {
      fs.writeFileSync(flowsFile, text)
      fs.writeFileSync(path.join(dir, "setup.json"), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(dir, "setup.json"), "utf8")), flowsBy: "code" }, null, 2) + "\n")
      flows = "traced"
    }
  }
}
console.log(JSON.stringify({ added, removed, flows }))
