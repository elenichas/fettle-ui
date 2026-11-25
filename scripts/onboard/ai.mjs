/**
 * Onboarding's AI step: the three things a scan cannot know, each written by Claude Code (headless) into one file of
 * the project folder, and each checked afterwards by rendering or driving it (scripts/onboard/selfcheck.mjs):
 * - React: sample content for each library component and the app's first screen (specimens.tsx)
 * - page apps: which parts of the page are components, and the app's views (components.json)
 * - every project: the user flows (flows.ts)
 * Claude may read the repo and motioncn, and write only the file it is asked for.
 */
import fs from "node:fs"
import path from "node:path"
import { execFile } from "node:child_process"

export function findClaude() {
  const home = process.env.HOME ?? ""
  const app = path.join(home, "Library/Application Support/Claude/claude-code")
  let desktop = []
  try {
    desktop = fs.readdirSync(app).flatMap((v) => fs.readdirSync(path.join(app, v)).map((h) => path.join(app, v, h, "claude.app/Contents/MacOS/claude")))
  } catch {
    /* no desktop app */
  }
  const candidates = [process.env.CANVAS_CLAUDE_BIN, ...(process.env.PATH ?? "").split(path.delimiter).map((d) => path.join(d, "claude")), path.join(home, ".claude/local/claude"), path.join(home, ".local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude", ...desktop]
  return candidates.find((c) => {
    try {
      return c && (fs.accessSync(c, fs.constants.X_OK), true)
    } catch {
      return false
    }
  }) ?? null
}

/** One line in the project's AI log (<state>/ai-log/<id>.jsonl), the same file the canvas writes and shows. */
function logAi(root, id, call) {
  const state = process.env.CANVAS_STATE ? path.resolve(process.env.CANVAS_STATE) : path.join(root, ".canvas")
  fs.mkdirSync(path.join(state, "ai-log"), { recursive: true })
  fs.appendFileSync(path.join(state, "ai-log", `${id}.jsonl`), JSON.stringify(call) + "\n")
}

function claude(root, prompt, file, repo) {
  const bin = findClaude()
  if (!bin) return Promise.reject(new Error("The Claude Code CLI is not installed: the AI step is skipped."))
  const rel = path.relative(root, file)
  const id = rel.split(path.sep)[2]
  const what = { "specimens.tsx": "Write sample content", "flows.ts": "Trace the user flows", "components.json": "Name the page's components" }[path.basename(file)] ?? `Write ${path.basename(file)}`
  const started = Date.now()
  return new Promise((resolve, reject) =>
    execFile(bin, ["-p", prompt, "--add-dir", repo, "--allowedTools", "Read", "Glob", "Grep", `Write(${rel})`, `Edit(${rel})`, "--disallowedTools", "Bash"], { cwd: root, timeout: 900_000, maxBuffer: 20 * 1024 * 1024 }, (e, stdout, stderr) => {
      logAi(root, id, { at: new Date(started).toISOString(), kind: "onboarding", what, ok: !e, ms: Date.now() - started, ...(e ? { error: String(stderr || e.message).slice(-300) } : {}) })
      return e ? reject(new Error(String(stderr || e.message).slice(-800))) : resolve(stdout.trim())
    }),
  )
}

const failures = (f) =>
  f && Object.keys(f).length
    ? [
        "",
        "The canvas tried your previous version, and these failed. Fix them without breaking the rest:",
        ...Object.entries(f).map(([k, v]) => `- ${k}: ${v}`),
        ...(Object.keys(f).some((k) => k.endsWith("(phone)")) ? ["(“(phone)” means at a 390px-wide screen: controls may be behind a menu there. Add a \"maybe:<menu button name>\" step before them; it is skipped where the menu does not exist.)"] : []),
      ]
    : []

/** React: specimens.tsx, sample content for each library component (by entry id) and "screen-app". */
/** The first line of an AI-written specimens.tsx: it imports the repo's types, which this app does not type-check. */
const NO_CHECK = "// @ts-nocheck: written by AI from the repo's code, whose types are not visible here (src/projects/repos.d.ts); the canvas checks it by rendering it\n"
const markNoCheck = (file) => {
  if (!fs.existsSync(file)) return
  const code = fs.readFileSync(file, "utf8")
  if (!code.startsWith("// @ts-nocheck")) fs.writeFileSync(file, NO_CHECK + code)
}

export function writeSpecimens({ root, repo, config, entries, failed, file = path.join(root, "src/projects", config.id, "specimens.tsx"), screen = true, part }) {
  // a React Router app's screens are its own entry with a memory router (router-app.tsx, no AI): not asked for again
  if (config.routerApp) screen = false
  const prompt = [
    `You are setting up a design canvas for the React app at ${config.appDir ? path.join(repo, config.appDir) : repo}${config.appDir ? ` (one app of the monorepo at ${repo}; paths below are from the repo root)` : ""}. Read its code as much as you need.`,
    `Write ${file}: sample content so each of its library components can be shown on the canvas, the way the app really uses it.`,
    "",
    "Components (entry id → component, file):",
    ...entries.map((e) => `- "${e.id}" → ${e.title} (${e.file}:${e.line})`),
    ...(part ? [`(Part ${part.n} of ${part.of}: other parts are written at the same time by others; write only these.)`] : []),
    `- "screen-app" → the app's first screen, rendered whole (find its root: ${config.framework === "next" ? "the component app/page.tsx renders, client side" : "the App component main.tsx renders"})`,
    "",
    "The file must:",
    `- export const specimens: Record<string, () => React.ReactNode> = { "<entry id>": function Name() { … }, … }`,
    `- get every library component through the canvas's parts, so a fix can be swapped in: import { useParts } from "./parts", then const P = useParts() and render <P.Button …/> (P has every component listed above by its name)`,
    `- import anything else from the repo as "@repo/${config.id}/<path from the repo root, without extension>"${config.aliasRoot ? `; the repo's "@/x" is "@repo/${config.id}/${config.aliasRoot}/x"` : `; the repo's "@/x" is "@repo/${config.id}/x"`}${Object.entries(config.aliases ?? {}).map(([k, v]) => `; its "${k}x" is "@repo/${config.id}/${v}/x"`).join("")}, and npm packages (and the repo's own workspace packages) normally`,
    "- show each component's main states side by side with realistic sample content taken from the app (labels, data shapes from its types and its callers), on a padded container (padding 20)",
    "- draw nothing that looks like part of the app around the components: no cards, rounded panels or shadows. A dark backdrop for an \"On dark\" state is a plain square block of colour (no border radius); the canvas draws its own frame",
    "- put data-canvas-label on every caption you add that is not part of the component (a state's title like \"On dark\", a section heading): the canvas's accessibility checks leave those out, so they never count against the component",
    "- provide whatever the component needs to render outside the app: React context providers the app wraps it in, required props, a box with a height for components that fill their parent; callbacks do nothing",
    "- for screen-app: render the app's root with the providers its layout uses, filling the frame (height 100%). Keep every route the app has, so its links and buttons lead where they do in the app (the user flows start here and press through it): reuse its route table as it is; if it uses a browser router (BrowserRouter, createBrowserRouter), render the same routes in a memory router (MemoryRouter, createMemoryRouter) starting at its first screen",
    "- never fetch from the network or read browser storage at module level; if a component needs data, pass sample data",
    ...(config.jsxImportSource ? [`- the repo compiles JSX with ${config.jsxImportSource}: keep its css prop working (it is set up for this file)`] : []),
    ...(config.stubs ? [`- these modules are replaced by placeholders on the canvas, so do not rely on them: ${Object.keys(config.stubs).join(", ")}`] : []),
    "- leave out a component only if it cannot render at all without the running app; say why in a comment",
    ...failures(failed),
    "",
    "Write only that file. Reply with one sentence.",
  ]
    // a part without the first screen: none of the lines about it
    .filter((l) => screen || !l.includes("screen-app"))
    .join("\n")
  return claude(root, prompt, file, repo).then((r) => (markNoCheck(file), r))
}

/** Page apps: components.json, which parts of the page are components and which views the app has. */
export function writeComponents({ root, repo, config, candidates, failed }) {
  const file = path.join(root, "src/projects", config.id, "components.json")
  const prompt = [
    `You are setting up a design canvas for the web app at ${repo}: plain HTML, CSS and scripts (no framework). The page is ${config.page.html}; its files are ${config.page.files.join(", ")}.`,
    `The canvas runs the real page and shows each component outlined where it is. Write ${file} as JSON:`,
    `{ "components": [{ "name": "Stat cards", "selector": ".stats-grid", "classes": ["stats-grid", "stat-*"], "theme": "<theme id, if not the app's>", "show": ["<control to press>", …], "note": "<optional>" }],`,
    `  "views": [{ "id": "overview", "title": "Overview", "drive": [] }, { "id": "sales", "title": "Sales & profit", "drive": ["Sales & profit"] }] }`,
    "",
    "- components: the parts of the page a designer would name (cards, navigation, panels, notices, tables, forms, dialogs, and floating controls like a fixed launcher button), 8 to 20 of them. Not tiny elements on their own, not the whole page. Go through every candidate below that is styled as a box and visible on some screen before leaving it out.",
    "- selector: the element the component is (what to outline); it must exist on the page in the state its show steps reach. classes: the classes its CSS rules use (\"prefix-*\" for a family).",
    "- show: the controls to press, by their visible name or aria-label, from the first screen to where the component is visible (empty if it is there at once). Use \"maybe:<name>\" for a control that exists only at some widths (a phone's menu button), before the control behind it.",
    "- views: the app's main views and how to reach each (same step names).",
    ...(config.themes?.length > 1 ? [`- themes: ${config.themes.map((t) => `"${t.id}" (${t.name}, variables on ${t.scope})`).join(", ")}. Give a component the theme whose variables it is styled with.`] : []),
    `- markup the scripts write counts too (template strings). Candidates found in the CSS: ${candidates.join(", ")}.`,
    ...failures(failed),
    "",
    "Write only that file. Reply with one sentence.",
  ].join("\n")
  return claude(root, prompt, file, repo)
}

/** Every project: flows.ts, the user's main journeys, reached by pressing controls from the first screen. */
export function writeFlows({ root, repo, config, base, components, navigation, failed, screenFile = path.join(root, "src/projects", config.id, "specimens.tsx") }) {
  const file = path.join(root, "src/projects", config.id, "flows.ts")
  const prompt = [
    `You are setting up a design canvas for the app at ${repo}. Write ${file}: the app's main user flows (2 to 5), each a list of screens reached by pressing controls, starting from its first screen.`,
    "",
    "Format (TypeScript):",
    'import type { Flow } from "@/project/canvases/flows/flows"',
    "export const flows: Flow[] = [{ id, title, goal, screens: [{ id, title, base, drive, component?, action?, via?, note? }], exits?: [{ from, label, to }] }]",
    `- base: always "${base}" (the first screen). drive: every control pressed from the first screen to this one, in order (the full list for each screen, not only the new step).`,
    ...(base === "screen-app"
      ? [
          config.routerApp
            ? `- the first screen is the app itself, as ${config.routerApp} runs it, started at the route "/" (read that file: where "/" leads, a splash or a redirect, and what it shows). Every drive starts there, with nothing pressed: if that is a landing page or a splash, the flows begin by pressing through it, or waiting ("see:") for the first control after it.`
            : `- the first screen is what "screen-app" in ${screenFile} renders: read it first (its router's starting route, and what that route shows). Every drive starts there, with nothing pressed: if that is a landing page, the flows begin by pressing through it into the product.`,
        ]
      : []),
    '- a step is a control\'s visible name or aria-label ("Plan a stay"); "tab:Name" for navigation tabs; "see:Name" to wait for a control without pressing it; "maybe:Name" for a control that only exists at some widths (a phone\'s menu); "drag:<css selector>:x1,y1>x2,y2" (percent of the element) to drag.',
    `- component: the component that is this screen, from: ${components.slice(0, 60).join(", ")}.`,
    "- action: what the user does to get here, in a few words. via: { file, call } citing the code that changes the screen, copied exactly from these places the scan found (file is the path alone, without a line number):",
    ...navigation.slice(0, 40).map((n) => `  ${n.file}:${n.line} ${n.call}`),
    "- only screens the app can reach without a network service or a login it does not have; list the rest as exits ({ from, label, to: \"… · not driven: why\" }).",
    ...failures(failed),
    "",
    "Write only that file. Reply with one sentence.",
  ].join("\n")
  return claude(root, prompt, file, repo)
}
