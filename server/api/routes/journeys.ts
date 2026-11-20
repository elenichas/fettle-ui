/**
 * Routes for the Journeys canvas:
 * - /journey-fix: a journey finding fixed by rule, no AI (server/autofix/journeys.ts). The change goes into the canvas
 *   workspace, with the ghost the canvas draws for it, so the screens show it at once and Send to repo sends it with
 *   everything else. A fix the rule cannot make safely answers why, for the AI fix.
 * - /record-flow: a flow recorded by clicking through a screen, written into src/projects/<id>/flows.ts.
 */
import fs from "node:fs"
import path from "node:path"
import { addWayBack, addConfirm, majorityLabel, renameLabel, textEdit, type LibraryPart } from "../../autofix/journeys.ts"
import { addChange, currentText, onUndo, type JourneyMark } from "../../workspace.ts"
import { root } from "../../paths.ts"
import type { Op } from "../../ops.ts"
import type { ApiContext, Routes } from "../context.ts"
import { readBody } from "../http.ts"
import type { LoadedProject } from "../../projects.ts"
import { stateSignals } from "../../../src/project/canvases/flows/state-signals.ts"

type Scan = { components: Array<{ name: string; file: string; library?: boolean }> }
const scanOf = (id: string): Scan => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "scan.json"), "utf8")) as Scan
  } catch {
    return { components: [] }
  }
}
const libraryPart = (scan: Scan, name: string): LibraryPart | undefined => {
  const c = scan.components.find((x) => x.library && x.name === name) ?? scan.components.find((x) => x.name === name && /components\/ui\//.test(x.file))
  return c ? { name: c.name, from: c.file } : undefined
}
const insideRepo = (p: LoadedProject, rel: string) => typeof rel === "string" && !path.isAbsolute(rel) && !path.relative(p.abs, path.join(p.abs, rel)).startsWith("..") && fs.existsSync(path.join(p.abs, rel))

/** The router package the app depends on, if it is React Router's. */
function routerOf(p: LoadedProject): "react-router" | "react-router-dom" | undefined {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(p.abs, p.appDir ?? "", "package.json"), "utf8")) as { dependencies?: Record<string, string> }
    const deps = pkg.dependencies ?? {}
    return deps["react-router-dom"] ? "react-router-dom" : deps["react-router"] ? "react-router" : undefined
  } catch {
    return undefined
  }
}
const flowsFile = (id: string) => path.join(root, "src/projects", id, "flows.ts")
const q = (s: string) => JSON.stringify(s)

/** A label's renames, in the flows' presses ("Go back", "tab:Go back"), so the flows still press what the app says. */
export function renameInFlows(text: string, renames: Array<{ from: string; to: string }>): string {
  let out = text
  for (const r of renames) out = out.replace(new RegExp(`"((?:tab|maybe|see):)?${r.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "g"), (_s, pre: string | undefined) => q(`${pre ?? ""}${r.to}`))
  return out
}

/** A recorded flow, appended to flows.ts: the file's own flows stay exactly as written. */
export function appendFlow(text: string, flow: unknown): string {
  const marker = "// Flows recorded on the canvas (Journeys › Record): no AI."
  const block = `${text.includes(marker) ? "" : `\n${marker}\n`}flows.push(${JSON.stringify(flow, null, 2)})\n`
  return `${text.replace(/\s*$/, "\n")}${block}`
}

export function journeysRoutes({ projects }: ApiContext): Routes {
  // a label fix undone: the flows press the old label again
  onUndo((p, gone) => {
    const back = gone.flatMap((c) => c.journey?.renames ?? []).map((r) => ({ from: r.to, to: r.from }))
    if (!back.length || !fs.existsSync(flowsFile(p.id))) return
    fs.writeFileSync(flowsFile(p.id), renameInFlows(fs.readFileSync(flowsFile(p.id), "utf8"), back))
  })
  return {
    "/journey-fix": async ({ req, send }) => {
      if (req.method !== "POST") return
      const body = (await readBody(req)) as unknown as {
        project: string
        title: string
        journey: JourneyMark
        wayBack?: { file: string; component: string; overlay: boolean }
        confirm?: { files: string[]; label: string; question: string }
        labels?: { files: string[]; from: string[]; to?: string }
      }
      const p = projects.find((x) => x.id === body.project)
      if (!p) return send(400, { error: "unknown project" })
      const scan = scanOf(p.id)
      const button = libraryPart(scan, "Button")
      const ops: Op[] = []
      let detail = ""
      let journey = body.journey
      const change = (file: string, next: string) => {
        const op = textEdit(file, currentText(p, file), next)
        if (op) ops.push(op)
      }
      if (body.wayBack) {
        const { file, component, overlay } = body.wayBack
        if (!insideRepo(p, file)) return send(400, { error: `${file} is not in the repo.` })
        const r = addWayBack(currentText(p, file), file, { component, overlay, button, aliasRoot: p.aliasRoot, router: routerOf(p) })
        if ("ai" in r) return send(200, { ai: r.ai })
        change(file, r.text)
        detail = r.detail
      } else if (body.confirm) {
        const { files, label, question } = body.confirm
        const alert = libraryPart(scan, "AlertDialog")
        const reasons: string[] = []
        for (const file of files.filter((f) => insideRepo(p, f))) {
          const r = addConfirm(currentText(p, file), file, { label, question, alertDialog: alert ? { from: alert.from } : undefined, button, aliasRoot: p.aliasRoot })
          if ("ai" in r) {
            reasons.push(r.ai)
            continue
          }
          change(file, r.text)
          detail = r.detail
          break
        }
        if (!ops.length) return send(200, { ai: reasons[0] ?? `“${label}” was not found in the screen's files.` })
      } else if (body.labels) {
        const to = body.labels.to ?? majorityLabel(body.labels.from)
        let count = 0
        for (const file of [...new Set(body.labels.files)].filter((f) => insideRepo(p, f))) {
          let text = currentText(p, file)
          for (const from of new Set(body.labels.from)) {
            if (from === to) continue
            const r = renameLabel(text, from, to)
            text = r.text
            count += r.count
          }
          change(file, text)
        }
        if (!count) return send(200, { ai: `The labels are not written as text in the screens' files (they may come from props or data): an AI fix.` })
        const renames = [...new Set(body.labels.from)].filter((f) => f !== to).map((from) => ({ from, to }))
        journey = { ...journey, renames, ghost: journey.ghost.kind === "label" ? { ...journey.ghost, to } : journey.ghost }
        detail = `${count} label${count === 1 ? "" : "s"} now say “${to}”`
        // the flows press what the app says now
        if (fs.existsSync(flowsFile(p.id))) fs.writeFileSync(flowsFile(p.id), renameInFlows(fs.readFileSync(flowsFile(p.id), "utf8"), renames))
      } else return send(400, { error: "Say which fix: wayBack, confirm or labels." })
      if (!ops.length) return send(200, { ai: "The rule found nothing to change." })
      const ws = addChange(p, { title: `${body.title}: ${detail}`, check: `journey:${journey.finding}`, ops, journey })
      return send(200, { ok: true, detail, workspace: ws })
    },
    "/journey-code": async ({ url, send }) => {
      // what the screens' code says about waiting and failing (Missing states), as the canvas renders it now
      const p = projects.find((x) => x.id === url.searchParams.get("project"))
      if (!p) return send(400, { error: "unknown project" })
      const files = (url.searchParams.get("files") ?? "").split(",").filter((f) => insideRepo(p, f)).slice(0, 200)
      return send(200, Object.fromEntries(files.map((f) => [f, stateSignals(currentText(p, f))])))
    },
    "/record-flow": async ({ req, send }) => {
      if (req.method !== "POST") return
      const body = (await readBody(req)) as unknown as { project: string; flow: { id: string; title: string; goal: string; screens: Array<{ id: string; title: string; base: string; drive: string[] }> } }
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(p.id)) return send(400, { error: "unknown project" })
      const f = body.flow
      if (!f || !/^[\w-]+$/.test(f.id ?? "") || !Array.isArray(f.screens) || f.screens.length < 2 || f.screens.some((s) => !Array.isArray(s.drive) || s.drive.some((d) => typeof d !== "string"))) return send(400, { error: "A flow needs an id and at least two screens, each with its presses." })
      const file = flowsFile(p.id)
      const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : `import type { Flow } from "@/project/canvases/flows/flows"\n\nexport const flows: Flow[] = []\n`
      if (new RegExp(`"id":\\s*${q(f.id)}|\\bid:\\s*${q(f.id)}`).test(text)) return send(409, { error: `There is already a flow called ${f.id}.` })
      fs.writeFileSync(file, appendFlow(text, f))
      return send(200, { ok: true })
    },
  }
}
