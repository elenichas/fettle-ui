/**
 * The design agent's tools: what each is called and takes (MCP), and what it does. Every change goes through the same
 * routes the panel uses (Autofix, edit actions) or the same draft and history files, so a change by the agent is a
 * version like any other: on the canvas at once, in the history, undoable.
 *
 * None of them sends to the repo, runs a command, or touches anything but this component's fix.
 */
import fs from "node:fs"
import path from "node:path"
import { AGENT_TOOLS, type AgentItem, type AgentToolName } from "../../src/project/model/agent.ts"
import type { EditOp, EditOpsResult } from "../../src/project/model/edit-ops.ts"
import { POLICIES, policyBrief } from "../../src/project/fixes/policies.ts"
import { draftFromSource, draftPath, manualPath, parseError, readDraft, readManual, screenWhere, writeDraft } from "../drafts.ts"
import { afterFix, beforeFix, historyOf, moveHistory } from "../history.ts"
import { isPage, pageDraftDiff } from "../page-draft.ts"
import { root } from "../paths.ts"
import { readPolicies } from "../project-files.ts"
import type { LoadedProject } from "../projects.ts"
import { type Conversation, keptCode, shotFile } from "./store.ts"
import { lookAt } from "./look.ts"
import { versionsNow } from "./versions.ts"
import { editCheckLines, openKeys } from "./prompt.ts"
import { newOffTheme, offThemeStyle } from "./theme-guard.ts"
import { freshLayers } from "../api/routes/edit-ops.ts"
import { allLayers, findLayer, resolveSelector, type EditLayers, type LayerNode } from "../../src/project/model/edit-ops.ts"

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string }
export type ToolResult = { content: Content[]; isError?: boolean }

export type ToolCtx = {
  project: LoadedProject
  /** the draft key */
  entry: string
  conv: Conversation
  /** this dev server, for the routes a person's actions go through */
  base: string
  /** add to the conversation (saved and shown at once) */
  push: (item: AgentItem) => void
  /** the canvas re-reads the component's versions */
  changed: () => void
}

const text = (t: string, isError = false): ToolResult => ({ content: [{ type: "text", text: t }], ...(isError ? { isError } : {}) })
const now = () => new Date().toISOString()
const obj = (props: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties: props, required, additionalProperties: false })

const STYLE_HINT = "CSS property names (camelCase or kebab-case) and values; prefer the theme's tokens, e.g. var(--sea)."
const editOpSchema = {
  type: "object",
  description: "One edit action, as the Editor makes it. op is one of: style {selector, styles}, text {selector, text}, insert {parent, index?, kind, variant?, text?, component?, props?, styles?}, move {selector, parent, index}, remove {selector}, duplicate {selector}, props {selector, props}: an existing library component's props (a Button's variant or size), keeping its others; its selector is the component's layer (read_layers shows <Button variant=…>). Selectors come from read_layers.",
  properties: {
    op: { type: "string", enum: ["style", "text", "insert", "move", "remove", "duplicate", "props"] },
    selector: { type: "string" },
    styles: { type: "object", additionalProperties: { type: "string" }, description: STYLE_HINT },
    text: { type: "string" },
    parent: { type: "string" },
    index: { type: "integer", minimum: 0 },
    kind: { type: "string", enum: ["button", "card", "text", "heading", "rectangle", "image", "icon", "stack", "component"] },
    variant: { type: "string" },
    component: { type: "string" },
    props: { type: "object" },
  },
  required: ["op"],
}

/** Each tool's input, as Claude Code is told it. Descriptions start with the words the panel shows. */
export function toolSchemas() {
  const what = (n: AgentToolName) => AGENT_TOOLS.find((t) => t.name === n)!.what
  return [
    { name: "read_spec", description: `${what("read_spec")} Give issueType for one kind (its id), or nothing for the overview.`, inputSchema: obj({ issueType: { type: "string" } }) },
    {
      name: "read_state",
      description: `${what("read_state")} Call it before you say what is on the canvas or what a change did (the person changes things between messages), and after every change you make. changes: true adds what the version shown changes from the repo's code, line by line.`,
      inputSchema: obj({ changes: { type: "boolean" } }),
    },
    { name: "read_code", description: what("read_code"), inputSchema: obj({}) },
    { name: "read_layers", description: `${what("read_layers")} Call it before edit actions and use its selectors (the Editor also takes CSS and words, e.g. button:has-text("Book now"), but its own are certain).`, inputSchema: obj({}) },
    { name: "read_library", description: `${what("read_library")} Nothing: the list of components and tokens. component: one component's code by name. component "theme": the theme's CSS.`, inputSchema: obj({ component: { type: "string" } }) },
    {
      name: "look",
      description: `${what("look")} Returns a picture. After a change, the canvas takes a moment to redraw: look again if the picture is not of the new version.`,
      inputSchema: obj({ version: { type: "string", enum: ["fix", "original"], description: "fix: the version on the canvas, its code changes and visual edits included (the default when it has any); original: the repo's version, with neither" }, width: { type: "integer", minimum: 280, maximum: 1600, description: "the window width in pixels (default: the frame's)" } }),
    },
    {
      name: "autofix",
      description: `${what("autofix")} issueType: run only the rules for that kind of problem (an issue type id from read_spec or read_state). all: true runs every rule, like "Autofix all". Each change the rules make names the policy it follows.`,
      inputSchema: obj({ issueType: { type: "string" }, all: { type: "boolean" } }),
    },
    { name: "edit", description: `${what("edit")} Give a short summary of the change, for the history.`, inputSchema: obj({ summary: { type: "string" }, ops: { type: "array", items: editOpSchema, minItems: 1, maxItems: 30 } }, ["summary", "ops"]) },
    {
      name: "write_code",
      description: `${what("write_code")} Either replace (each find must occur exactly once in the current code from read_code) for a small change, or code (the whole file) for a larger one or a regeneration. Keep the file's shape: the component exported under its own name with the same props, and "export const parts = { Name }". summary: what changed and why, in one line, for the history.`,
      inputSchema: obj(
        {
          summary: { type: "string" },
          replace: { type: "array", items: obj({ find: { type: "string" }, replace: { type: "string" } }, ["find", "replace"]), minItems: 1, maxItems: 40 },
          code: { type: "string" },
        },
        ["summary"],
      ),
    },
    { name: "undo", description: what("undo"), inputSchema: obj({}) },
    {
      name: "propose",
      description: `${what("propose")} Each option: a short title and what it would change (which tool, which elements, what it looks like). After proposing, end your turn: the person chooses.`,
      inputSchema: obj({ intro: { type: "string" }, options: { type: "array", minItems: 1, maxItems: 4, items: obj({ title: { type: "string" }, what: { type: "string" } }, ["title", "what"]) } }, ["options"]),
    },
    {
      name: "cannot",
      description: `${what("cannot")} asked: what the person asked for; why: the reason (from the spec or your tools); instead: what they can do (a tab, a button, a person's decision).`,
      inputSchema: obj({ asked: { type: "string" }, why: { type: "string" }, instead: { type: "string" } }, ["asked", "why"]),
    },
  ]
}

/* ───────────────────────── reading ───────────────────────── */

type Spec = { version?: number; actions?: Array<Record<string, unknown>>; issueTypes?: Array<Record<string, unknown> & { id: string }>; policies?: unknown[] }

/** The fix spec: served by the spec branch at /__canvas/specs, or its file, or (until it lands) the app's own list. */
export async function readSpec(ctx: Pick<ToolCtx, "base" | "conv">): Promise<{ spec: Spec; from: "served" | "file" | "built-in" }> {
  try {
    const r = await fetch(`${ctx.base}/__canvas/specs`)
    if (r.ok) return { spec: (await r.json()) as Spec, from: "served" }
  } catch {
    /* not served */
  }
  const file = path.join(root, "specs/fixes.json")
  if (fs.existsSync(file)) {
    try {
      return { spec: JSON.parse(fs.readFileSync(file, "utf8")) as Spec, from: "file" }
    } catch {
      /* unreadable: the built-in list */
    }
  }
  return {
    from: "built-in",
    spec: {
      actions: [
        { id: "autofix", label: "Autofix", by: "rules", ai: false },
        { id: "ai", label: "The agent", by: "agent", ai: true },
        { id: "edit", label: "Edit", by: "person", ai: false },
        { id: "name", label: "Name it", by: "person", ai: false },
        { id: "consolidate", label: "Consolidate", by: "person", ai: false },
        { id: "eye", label: "Check by eye", by: "person", ai: false },
      ],
      issueTypes: (ctx.conv.context?.issueTypes ?? []).map((t) => ({ ...t, actions: [{ action: t.route, policies: t.policies }, ...(t.byHand ? [{ action: "edit", when: "when the rules have nothing to change" }] : [])] })),
      policies: POLICIES.map((p) => ({ id: p.id, title: p.title, problem: p.problem, autofix: p.autofix, options: p.options.map((o) => o.id), default: p.default })),
    },
  }
}

/** The policies an issue type's Autofix runs under, whatever shape the spec gives them. */
function policiesOf(spec: Spec, id: string): string[] | null {
  const t = spec.issueTypes?.find((x) => x.id === id)
  if (!t) return null
  const out = new Set<string>()
  for (const p of (t.policies as string[] | undefined) ?? []) out.add(p)
  for (const a of (t.actions as Array<Record<string, unknown>> | undefined) ?? []) {
    if (typeof a.policy === "string") out.add(a.policy)
    for (const p of (a.policies as string[] | undefined) ?? []) out.add(p)
  }
  return [...out]
}

async function readSpecTool(ctx: ToolCtx, a: { issueType?: string }): Promise<ToolResult> {
  const { spec, from } = await readSpec(ctx)
  const note = from === "built-in" ? "The fix spec (specs/fixes.json) is not in this build yet: this is the app's built-in list of issue types, their route (what fixes them) and policies.\n" : ""
  if (a.issueType) {
    const t = spec.issueTypes?.find((x) => x.id === a.issueType)
    if (!t) return text(`${note}There is no issue type "${a.issueType}". Known: ${(spec.issueTypes ?? []).map((x) => x.id).join(", ")}.`, true)
    const names = policiesOf(spec, t.id) ?? []
    const pol = POLICIES.filter((p) => names.includes(p.id)).map((p) => ({ id: p.id, title: p.title, options: p.options.map((o) => `${o.id}: ${o.rule}`), autofix: p.autofix }))
    ctx.push({ kind: "tool", tool: "read_spec", summary: `Read the spec for “${String(t.title ?? t.id)}”`, ok: true, at: now() })
    return text(`${note}${JSON.stringify({ issueType: t, policies: pol }, null, 1).slice(0, 30_000)}`)
  }
  ctx.push({ kind: "tool", tool: "read_spec", summary: from === "built-in" ? "Read the issue types (the spec is not in this build yet)" : "Read the fix spec", ok: true, at: now() })
  const overview = { version: spec.version, actions: spec.actions, issueTypes: (spec.issueTypes ?? []).map((t) => ({ id: t.id, group: t.group, title: t.title, actions: t.actions })), policies: from === "built-in" ? spec.policies : undefined }
  return text(`${note}${JSON.stringify(overview, null, 1).slice(0, 40_000)}\n\nFor one kind in full (why, its policies and their options), call read_spec with its issueType.`)
}

/** What Autofix's rules would change on the version shown, writing nothing. */
async function dryRun(ctx: ToolCtx): Promise<Array<{ rule: string; detail: string; policy?: string }> | string> {
  const c = ctx.conv.context
  try {
    const r = await fetch(`${ctx.base}/__canvas/autofix-code`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: ctx.project.id, entry: ctx.entry, id: c?.id, where: c?.where, title: c?.title, dry: true }) })
    const d = (await r.json()) as { changes?: Array<{ rule: string; detail: string; policy?: string }>; blocked?: string; error?: string }
    return d.blocked ?? d.error ?? d.changes ?? []
  } catch (e) {
    return String((e as Error).message)
  }
}

/** Until the canvas has re-checked the version shown after the newest change (the panel sends it), up to a limit. */
async function recheckAfter(ctx: ToolCtx, waitMs = 20_000): Promise<boolean> {
  const changedAt = () => Math.max(ctx.conv.lastChangeAt ?? 0, mtimeOf(draftPath(ctx.project.id, ctx.entry)), mtimeOf(manualPath(ctx.project.id, ctx.entry)))
  for (const until = Date.now() + waitMs; ; ) {
    const at = ctx.conv.context?.checkedAt ?? 0
    // (the frame redraws, then checks: a result a second or more after the change is of the new version)
    if (at > changedAt() + 500) return true
    if (Date.now() > until) return false
    await new Promise((r) => setTimeout(r, 500))
  }
}
const mtimeOf = (f: string) => {
  try {
    return fs.statSync(f).mtimeMs
  } catch {
    return 0
  }
}

/** What the panel shows now: the version, whether it differs from the repo, open and fixed findings, what is new. */
async function readState(ctx: ToolCtx, a: { changes?: boolean }): Promise<ToolResult> {
  const fresh = await recheckAfter(ctx)
  const c = ctx.conv.context
  if (!c) return text("The canvas has not sent what it shows yet.", true)
  const v = versionsNow(ctx.project.id, ctx.entry)
  const shown = v.versions[v.index]
  const byKind = (list: NonNullable<typeof c.fixedFindings>) => {
    const groups = new Map<string, string[]>()
    for (const f of list) {
      const k = f.issueType ? `${f.issueTitle ?? f.issueType} [issue type ${f.issueType}; ${f.route === "autofix" ? "Autofix's rules fix it" : `fixed by: ${f.route}`}]` : "Not covered by an issue type"
      groups.set(k, [...(groups.get(k) ?? []), `  - [${f.level}] ${f.text}`])
    }
    return [...groups].flatMap(([k, l]) => [`- ${k}`, ...l])
  }
  const open = new Set(openKeys(c))
  const before = ctx.conv.beforeChange
  const added = before ? [...open].filter((t) => !before.includes(t)).map((text) => ({ text })) : []
  const gone = before ? before.filter((t) => !open.has(t)) : []
  const dry = await dryRun(ctx)
  let diff: string[] = []
  if (a.changes && !isPage(ctx.project)) {
    const now = readDraft(ctx.project.id, ctx.entry)
    const repo = await currentCode(ctx.project, ctx.entry, { ...c, where: c.where }, true)
    diff = now !== null && repo.code ? lineDiff(repo.code, now) : []
  }
  const lines = [
    fresh ? `The canvas checked the version shown${c.checkedAt ? ` at ${new Date(c.checkedAt).toLocaleTimeString("en-GB")}` : ""}, after the latest change.` : "The canvas has not re-checked the latest change yet (its frame may still be drawing): these findings may be from before it. Read again in a moment before you rely on them.",
    `Shown: ${c.fixed ? `a fix, version ${v.index + 1} of ${v.versions.length} in its history (“${shown?.label ?? "?"}”)` : "the repo's code, no fix"}${v.index < v.versions.length - 1 ? `; ${v.versions.length - 1 - v.index} later version${v.versions.length - 1 - v.index === 1 ? " was" : "s were"} undone (Redo in the panel's header)` : ""}.`,
    `Changed from the repo: ${readDraft(ctx.project.id, ctx.entry) !== null ? "yes, its code" : "not its code"}${v.visual.length ? `; ${v.visual.length} visual edit${v.visual.length === 1 ? "" : "s"} from the Edit tab (${v.visual.join("; ")}), written in at Send to repo` : ""}.`,
    `It is a ${c.scope?.kind ?? "component"}: ${c.scope?.text ?? "a change to it reaches every screen that shows it."}`,
    "",
    `Open findings (${c.findings.length}):`,
    ...(c.findings.length ? byKind(c.findings) : ["- none"]),
    ...(c.fixedFindings?.length ? ["", `Fixed (${c.fixedFindings.length}): open on the repo's version, gone on this one:`, ...byKind(c.fixedFindings)] : []),
    ...(c.editCheck || c.newDesign?.length ? ["", ...editCheckLines(c)] : []),
    ...(before
      ? ["", added.length ? `NEW since your last change (${added.length}), so your change or an edit since made them: tell the person, then fix them or undo:\n${added.map((f) => `- ${f.text}`).join("\n")}` : "Nothing new since your last change.", ...(gone.length ? [`Gone since your last change: ${gone.join("; ")}.`] : [])]
      : []),
    "",
    typeof dry === "string" ? `Autofix's rules cannot run here: ${dry}` : dry.length ? `Autofix's rules would change now (${dry.length}):\n${dry.map((x) => `- ${x.detail}${x.policy ? ` (policy ${x.policy})` : ""}`).join("\n")}` : "Autofix's rules have nothing left to change on the version shown.",
    ...(a.changes ? ["", diff.length ? `What the version shown changes from the repo's code:\n${diff.slice(0, 80).join("\n")}` : "Its code is the repo's (no changes in the code)."] : []),
  ]
  ctx.push({ kind: "tool", tool: "read_state", summary: `Read what the canvas shows: ${c.findings.length} open${c.fixedFindings?.length ? `, ${c.fixedFindings.length} fixed` : ""}${added.length ? `, ${added.length} new since its change` : ""}${fresh ? "" : " (not re-checked yet)"}`, ok: fresh, at: now() })
  return text(lines.join("\n"))
}

/** The code the canvas shows: the fix, or a copy of the repo's that a fix would start from. */
export async function currentCode(p: LoadedProject, entry: string, c: Conversation["context"], repoOnly = false): Promise<{ code: string | null; fixed: boolean; why?: string }> {
  if (isPage(p)) {
    const diff = fs.existsSync(path.join(root, "src/projects", p.id, "drafts", entry)) ? await pageDraftDiff(p, entry) : null
    return { code: diff, fixed: !!diff, why: diff ? undefined : "This is a plain HTML/CSS app: its fix is copies of the app's files, and there is none yet." }
  }
  const draft = repoOnly ? null : readDraft(p.id, entry)
  if (draft !== null) return { code: draft, fixed: true }
  try {
    const where = c?.where && /:\d+$/.test(c.where) ? c.where : screenWhere(p, entry)
    if (!where) return { code: null, fixed: false, why: "It has no single component file to copy (a server-rendered page, or the whole app)." }
    return { code: draftFromSource(p, where, c?.title ?? entry), fixed: false }
  } catch (e) {
    return { code: null, fixed: false, why: String((e as Error).message) }
  }
}

async function readCode(ctx: ToolCtx): Promise<ToolResult> {
  const r = await currentCode(ctx.project, ctx.entry, ctx.conv.context)
  ctx.push({ kind: "tool", tool: "read_code", summary: r.code ? `Read the code (${r.fixed ? "the fix" : "the repo's"}, ${r.code.split("\n").length} lines)` : "Could not read the code", ok: !!r.code, at: now() })
  if (!r.code) return text(r.why ?? "There is no code to read.", true)
  return text(`${r.fixed ? "The fix (draft) the canvas shows now:" : "A copy of the repo's code (no fix yet; a change starts from this):"}\n\n${r.code}`)
}

type ScanComponent = { name: string; file: string; line: number; library?: boolean; props?: string }
function readScanJson(id: string): { components?: ScanComponent[]; tokens?: Array<{ name: string; value: string }>; libraryButtons?: Array<{ name: string; props?: Record<string, Record<string, { cls: string }>> }> } {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "scan.json"), "utf8"))
  } catch {
    return {}
  }
}
const projectConfig = (id: string) => JSON.parse(fs.readFileSync(path.join(root, "src/projects", id, "config.json"), "utf8")) as { css?: string; library?: string[]; rules?: string; tokensFrom?: string; autofix?: { styling?: string } }

async function readLibrary(ctx: ToolCtx, a: { component?: string }): Promise<ToolResult> {
  const p = ctx.project
  const cfg = projectConfig(p.id)
  const scan = readScanJson(p.id)
  const lib = new Set(cfg.library ?? [])
  const comps = (scan.components ?? []).filter((c) => c.library || lib.has(c.file))
  if (a.component === "theme") {
    const f = cfg.css ?? cfg.tokensFrom
    if (!f || !fs.existsSync(path.join(p.abs, f))) return text("This app has no theme file Fettle knows.", true)
    ctx.push({ kind: "tool", tool: "read_library", summary: `Read the theme (${f})`, ok: true, at: now() })
    return text(`${f}:\n\n${fs.readFileSync(path.join(p.abs, f), "utf8").slice(0, 30_000)}`)
  }
  if (a.component) {
    const c = comps.find((x) => x.name === a.component)
    if (!c) return text(`${a.component} is not one of the library's components. They are: ${comps.map((x) => x.name).join(", ")}.`, true)
    const lines = fs.readFileSync(path.join(p.abs, c.file), "utf8").split("\n")
    const next = comps.concat(scan.components ?? []).filter((x) => x.file === c.file && x.line > c.line).map((x) => x.line).sort((m, n) => m - n)[0] ?? lines.length + 1
    ctx.push({ kind: "tool", tool: "read_library", summary: `Read ${c.name} from the library`, ok: true, at: now() })
    return text(`${c.name}, ${c.file}:${c.line} (import it as "@repo/${p.id}/${c.file.replace(/\.(t|j)sx?$/, "")}"):\n\n${lines.slice(c.line - 1, Math.min(next - 1, c.line + 300)).join("\n")}`)
  }
  ctx.push({ kind: "tool", tool: "read_library", summary: `Read the library (${comps.length} components) and the theme's tokens`, ok: true, at: now() })
  const buttons = (scan.libraryButtons ?? []).map((b) => `${b.name}: ${Object.entries(b.props ?? {}).map(([k, v]) => `${k} ${Object.keys(v).join("|")}`).join("; ")}`)
  return text(
    [
      `The library (${[...lib].join(", ") || "none named"}): import from "@repo/${p.id}/<file without extension>".`,
      ...comps.map((c) => `- ${c.name} (${c.file}:${c.line})${c.props ? `: ${c.props.slice(0, 200)}` : ""}`),
      ...(buttons.length ? ["", "Buttons and their variants:", ...buttons.map((b) => `- ${b}`)] : []),
      "",
      `The theme's tokens${cfg.css ? ` (${cfg.css}; as classes: bg-<name>, text-<name>, border-<name>)` : ""}:`,
      (scan.tokens ?? []).map((t) => `${t.name} ${t.value}`).join(", "),
      ...(cfg.rules ? ["", `The product's own design rules are in ${cfg.rules}.`] : []),
    ].join("\n"),
  )
}

/**
 * The preview of the repo's version, from any frame of it: without the draft (the code changes and, with them, the
 * visual edits) and without what the canvas layers on from elsewhere (other components' fixes, merges).
 */
export function repoPreview(url: string): string {
  const u = new URL(url, "http://canvas")
  for (const k of ["draft", "key", "fixes", "merges", "mergeview"]) u.searchParams.delete(k)
  return `${u.pathname}?${u.searchParams}`
}

const SHOWN = { fix: "the version on the canvas (its code changes and its visual edits)", original: "the repo's version (no code changes, no visual edits)" }

async function look(ctx: ToolCtx, a: { version?: "fix" | "original"; width?: number }): Promise<ToolResult> {
  const f = ctx.conv.context?.frames
  const fixed = !!ctx.conv.context?.fixed || readDraft(ctx.project.id, ctx.entry) !== null || readManual(ctx.project.id, ctx.entry).length > 0
  const version = a.version ?? (fixed ? "fix" : "original")
  const any = f?.fix ?? f?.original
  if (!any) return text("The canvas did not say where this component is drawn, so there is nothing to look at. Ask the person to reselect it.", true)
  if (version === "fix" && !fixed) return text("There is no fix and no visual edit: the canvas shows the repo's version. Look at the original.", true)
  // the fix: the frame the canvas draws (the draft's code with its visual edits, and what else the canvas shows);
  // the original: the repo's version, whatever frames the canvas has open
  const url = version === "fix" ? (f?.fix ?? `${repoPreview(any)}&draft=1&key=${encodeURIComponent(ctx.entry)}`) : repoPreview(any)
  const width = a.width ?? f?.width ?? 390
  try {
    const buf = await lookAt(`${ctx.base}${url}`, width)
    const name = `${Date.now()}.jpg`
    fs.mkdirSync(path.dirname(shotFile(ctx.project.id, ctx.entry, name)), { recursive: true })
    fs.writeFileSync(shotFile(ctx.project.id, ctx.entry, name), buf)
    ctx.push({ kind: "tool", tool: "look", summary: `Looked at ${version === "fix" ? "the version on the canvas" : "the repo's version"} at ${width}px`, ok: true, at: now(), shot: name })
    return { content: [{ type: "image", data: buf.toString("base64"), mimeType: "image/jpeg" }, { type: "text", text: `This is ${SHOWN[version]}, ${width}px wide.` }] }
  } catch (e) {
    ctx.push({ kind: "tool", tool: "look", summary: "Could not look at the frame", ok: false, at: now() })
    return text(`Could not take a picture: ${String((e as Error).message).slice(0, 300)}`, true)
  }
}

/** Lines removed (-) and added (+), in order: the common start and end are left out, and lines both sides share. */
export function lineDiff(a: string, b: string): string[] {
  const x = a.split("\n")
  const y = b.split("\n")
  let s0 = 0
  while (s0 < x.length && s0 < y.length && x[s0] === y[s0]) s0++
  let e0 = 0
  while (e0 < x.length - s0 && e0 < y.length - s0 && x[x.length - 1 - e0] === y[y.length - 1 - e0]) e0++
  const gone = x.slice(s0, x.length - e0)
  const came = y.slice(s0, y.length - e0)
  const both = new Set(gone.filter((l) => came.includes(l)))
  return [...gone.filter((l) => !both.has(l)).map((l) => `- ${l.trim()}`), ...came.filter((l) => !both.has(l)).map((l) => `+ ${l.trim()}`)]
}

/* ───────────────────────── changing ───────────────────────── */

/** After a change: it is one version in the history, its code kept, and on the canvas at once. */
/** Where the history is now: taken before a change, to tell whether the change made a version. */
const mark = (ctx: ToolCtx) => {
  const h = historyOf(ctx.project.id, ctx.entry)
  return { index: h?.index ?? 0, at: h?.versions[h.index]?.at ?? "", n: h?.versions.length ?? 0 }
}
function recordChange(ctx: ToolCtx, tool: AgentToolName, label: string, detail: string[], before: ReturnType<typeof mark>) {
  // what was open before it: read_state says what the change made new, once the canvas has re-checked
  ctx.conv.beforeChange = ctx.conv.context ? openKeys(ctx.conv.context) : []
  ctx.conv.lastChangeAt = Date.now()
  const h = historyOf(ctx.project.id, ctx.entry)
  const now_ = h?.versions[h.index]
  // no new version: what changed is only visual edits (kept outside the code, undone in the Edit tab)
  const made = !!h && (h.index !== before.index || now_?.at !== before.at || h.versions.length !== before.n)
  const id = `c${Date.now().toString(36)}`
  const code = readDraft(ctx.project.id, ctx.entry)
  let kept = false
  if (made && code !== null && !isPage(ctx.project)) {
    fs.mkdirSync(path.dirname(keptCode(ctx.project.id, ctx.entry, id)), { recursive: true })
    fs.writeFileSync(keptCode(ctx.project.id, ctx.entry, id), code)
    kept = true
  }
  ctx.push({ kind: "change", id, tool, label, detail, version: made ? h!.index : -1, versionAt: made ? now_?.at : undefined, at: now(), kept })
  ctx.changed()
}

async function autofix(ctx: ToolCtx, a: { issueType?: string; all?: boolean }): Promise<ToolResult> {
  const c = ctx.conv.context
  let policies: string[] | undefined
  let what = "everything the rules can fix"
  if (!a.all) {
    if (!a.issueType) return text("Say which kind (issueType), or all: true.", true)
    const { spec } = await readSpec(ctx)
    const names = policiesOf(spec, a.issueType)
    if (!names) return text(`There is no issue type "${a.issueType}".`, true)
    if (!names.length) return text(`No Autofix rule covers "${a.issueType}": its fix is not the rules' to make.`, true)
    policies = names
    what = String(spec.issueTypes?.find((x) => x.id === a.issueType)?.title ?? a.issueType)
  }
  const before = mark(ctx)
  const r = await fetch(`${ctx.base}/__canvas/autofix-code`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: ctx.project.id, entry: ctx.entry, id: c?.id, where: c?.where, title: c?.title, ...(policies ? { policies } : {}) }) })
  const d = (await r.json().catch(() => ({}))) as { changes?: Array<{ detail: string; policy?: string }>; error?: string }
  if (!r.ok) {
    ctx.push({ kind: "tool", tool: "autofix", summary: `Autofix could not run for ${what}`, ok: false, at: now() })
    return text(`Autofix did not run: ${d.error ?? r.status}`, true)
  }
  const changes = d.changes ?? []
  if (!changes.length) {
    ctx.push({ kind: "tool", tool: "autofix", summary: `Autofix had nothing to change for ${what}`, ok: true, at: now() })
    return text(`Autofix's rules had nothing to change for ${what}.`)
  }
  recordChange(ctx, "autofix", `Autofix: ${what}`, changes.map((x) => x.detail), before)
  return text(`Autofix changed ${changes.length}:\n${changes.map((x) => `- ${x.detail}${x.policy ? ` (policy ${x.policy})` : ""}`).join("\n")}\nIt is a new version on the canvas.`)
}

/** The selectors an edit action names. */
const selectorsIn = (op: EditOp): string[] => ["selector" in op ? op.selector : undefined, "parent" in op ? op.parent : undefined].filter((x): x is string => typeof x === "string")

/** One layer as a line: what it is, and the selector to use. */
const layerLine = (n: LayerNode, depth: number) =>
  `${"  ".repeat(depth)}- ${n.instance ? `<${n.instance.name}${n.instance.variant ? ` variant="${n.instance.variant}"` : ""}${n.instance.size ? ` size="${n.instance.size}"` : ""}>` : `<${n.tag}>`}${n.name ? ` ${n.name}` : ""}${n.text && n.text !== n.name ? ` “${n.text.slice(0, 50)}”` : ""}${n.added ? " (added in the edit layer, not in the code yet)" : ""}${n.author ? ` (drawn by ${n.author})` : ""}${n.hidden ? " (hidden)" : ""}  selector: ${n.selector}`

async function readLayers(ctx: ToolCtx): Promise<ToolResult> {
  const s = await freshLayers(ctx.project.id, ctx.entry)
  if (!s) {
    ctx.push({ kind: "tool", tool: "read_layers", summary: "The canvas has not reported the layers yet", ok: false, at: now() })
    return text("The canvas has not reported this component's elements for the version shown (its frame reports them once it has drawn, while its panel is open). Edit actions need them: wait a moment and read again, or use write_code.", true)
  }
  const lines: string[] = []
  const walk = (n: LayerNode, d: number) => {
    if (lines.length < 250) lines.push(layerLine(n, d))
    n.children.forEach((c) => walk(c, d + 1))
  }
  s.layers.roots.forEach((r) => walk(r, 0))
  const n = allLayers(s.layers).length
  ctx.push({ kind: "tool", tool: "read_layers", summary: `Read the layers (${n} element${n === 1 ? "" : "s"})`, ok: true, at: now() })
  return text(`The elements the frame draws now, outermost first (${n}${n > 250 ? ", the first 250 shown" : ""}). Use these selectors exactly in edit actions; they change when elements are added, moved or removed, so read again after a change.
${lines.join("\n")}`)
}

async function edit(ctx: ToolCtx, a: { summary: string; ops: EditOp[] }): Promise<ToolResult> {
  if (!Array.isArray(a.ops) || !a.ops.length) return text("Give at least one edit action.", true)
  // the elements must be ones the frame draws now (as the Editor resolves a selector: its own, CSS, or by words):
  // checked here, so a stale or guessed one is said in words before anything is tried. Without the layers, the
  // Editor's route asks the canvas for them and refuses what it cannot place.
  const s = await freshLayers(ctx.project.id, ctx.entry)
  const layers: EditLayers | null = s?.layers ?? null
  const unknown = !layers ? [] : a.ops.flatMap((op, i) => selectorsIn(op).filter((sel) => !resolveSelector(layers, sel)).map((sel) => `action ${i + 1} (${op.op}): no element at ${sel}`))
  if (unknown.length) {
    ctx.push({ kind: "tool", tool: "edit", summary: "Edit actions named elements the frame does not draw", ok: false, at: now() })
    return text(`Nothing was changed: ${unknown.join("; ")}. Call read_layers and use its selectors exactly.`, true)
  }
  // colours from the theme only (its token, var(--token), or a token's own value)
  const tokens = readScanJson(ctx.project.id).tokens ?? []
  const invented = a.ops.flatMap((op) => ("styles" in op && op.styles ? Object.entries(op.styles).map(([k, v]) => offThemeStyle(k, String(v), tokens)).filter((x): x is string => !!x) : []))
  if (invented.length) ctx.push({ kind: "tool", tool: "edit", summary: `Not done: ${invented[0]}`, ok: false, at: now() })
  if (invented.length) return text(`Nothing was changed: ${invented.join("; ")}. Use a theme token as var(--<token>) (read_library lists them). If none fits, say so with cannot.`, true)
  const before = mark(ctx)
  let r: Response
  try {
    r = await fetch(`${ctx.base}/__canvas/edit-ops`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: ctx.project.id, entry: ctx.entry, ops: a.ops, by: "agent" }) })
  } catch (e) {
    return text(`Edit actions could not be reached: ${String((e as Error).message)}`, true)
  }
  if (r.status === 404) {
    ctx.push({ kind: "tool", tool: "edit", summary: "Edit actions are not available in this build", ok: false, at: now() })
    return text("Edit actions are not available in this build. Use write_code for this change instead, or tell the person to use the Edit tab.", true)
  }
  const d = (await r.json().catch(() => ({}))) as Partial<EditOpsResult> & { error?: string }
  if (!r.ok) {
    ctx.push({ kind: "tool", tool: "edit", summary: "The Editor could not apply these actions", ok: false, at: now() })
    return text(`Nothing was changed: the Editor could not apply these actions (it failed with: ${d.error ?? `status ${r.status}`}). This is a fault in the Editor, not in what you asked. Tell the person plainly, and offer write_code for the same change.`, true)
  }
  const said = (op: EditOp) => {
    const sel = selectorsIn(op)[0]
    const at = sel ? resolveSelector(layers, sel) : null
    const node = at ? findLayer(layers, at)?.node : undefined
    return `${op.op}${node ? ` on ${node.instance?.name ?? `<${node.tag}>`}${node.name ? ` “${node.name}”` : ""}` : sel ? ` ${sel}` : ""}`
  }
  const refused = (d.refused ?? []).map((x) => `- ${said(x.op)}: ${x.why}`)
  if (d.applied) recordChange(ctx, "edit", `Edit: ${a.summary}`, [`${d.applied} applied (${d.inCode ?? 0} in the code, ${d.visual ?? 0} as visual edits)`, ...refused.map((x) => `Not done: ${x.slice(2)}`)], before)
  else ctx.push({ kind: "tool", tool: "edit", summary: `Edit actions changed nothing (${a.summary})`, ok: false, at: now() })
  return text(
    [
      `Applied ${d.applied ?? 0} of ${a.ops.length}: ${d.inCode ?? 0} written into the code, ${d.visual ?? 0} kept as visual edits (shown on the canvas, written in at Send to repo).`,
      ...(refused.length ? ["Not done, and why (tell the person in plain words):", ...refused] : []),
    ].join("\n"),
    !d.applied,
  )
}

async function writeCode(ctx: ToolCtx, a: { summary?: string; replace?: Array<{ find: string; replace: string }>; code?: string }): Promise<ToolResult> {
  const p = ctx.project
  if (isPage(p)) return text("Writing code is not available for a plain HTML/CSS app yet: its fix is copies of the app's files. Use autofix or edit, or say you cannot.", true)
  if (!a.summary?.trim()) return text("Give a summary: what changed and why, in one line.", true)
  if (!!a.replace === !!a.code) return text("Give either replace (a small change) or code (the whole file), not both.", true)
  const cur = await currentCode(p, ctx.entry, ctx.conv.context)
  let next: string
  if (a.replace) {
    if (cur.code === null) return text(`There is no code to change: ${cur.why ?? ""} Give the whole file as code.`, true)
    next = cur.code
    for (const [i, r] of a.replace.entries()) {
      const n = next.split(r.find).length - 1
      if (n !== 1) return text(`Replacement ${i + 1} ${n ? `matches ${n} places` : "matches nothing"} in the current code: nothing was changed. Read the code again and make each find unique.`, true)
      next = next.replace(r.find, () => r.replace)
    }
  } else next = a.code!
  if (next === cur.code) return text("That is the code as it is now: nothing changed.", true)
  const file = path.join(root, "src/projects", p.id, "drafts", `${ctx.entry}.tsx`)
  const broken = await parseError(next, file)
  if (broken) return text(`That code does not parse, so it was not kept:\n${broken}`, true)
  // the theme's tokens and scales only: nothing invented (a colour or size the code did not have and the theme does not name)
  const tokens = readScanJson(p.id).tokens ?? []
  const invented = newOffTheme(cur.code ?? "", next, tokens.map((t) => t.name))
  if (invented.length) {
    ctx.push({ kind: "tool", tool: "write_code", summary: `Not kept: values off the theme (${invented.slice(0, 3).join(", ")})`, ok: false, at: now() })
    return text(`Not kept: it adds values that are not the theme's: ${invented.slice(0, 8).join(", ")}. Use the theme's tokens (read_library lists them: bg-<token>, text-<token>, border-<token>) and its type, spacing and radius scales. If the theme has nothing that fits, say so with cannot rather than inventing a value.`, true)
  }
  if (cur.code && /export const parts\s*=/.test(cur.code) && !/export const parts\s*=/.test(next)) return text('Keep "export const parts = { Name }": the canvas uses it to put this version in place of the original. Nothing was changed.', true)
  const before = mark(ctx)
  beforeFix(p.id, ctx.entry)
  writeDraft(p.id, ctx.entry, next)
  afterFix(p.id, ctx.entry, `Agent: ${short(a.summary)}`)
  const changed = a.code ? `${next.split("\n").length} lines written` : `${a.replace!.length} change${a.replace!.length === 1 ? "" : "s"} to the code`
  recordChange(ctx, "write_code", a.summary.trim(), [changed], before)
  return text(`Kept: a new version on the canvas (${changed}). The canvas re-checks it in a few seconds; look at it, or read the findings again.`)
}

async function undo(ctx: ToolCtx): Promise<ToolResult> {
  const last = [...ctx.conv.items].reverse().find((i): i is Extract<AgentItem, { kind: "change" }> => i.kind === "change" && !i.undone)
  if (!last) return text("You have made no change to undo.", true)
  const r = undoChange(ctx, last.id)
  ctx.push({ kind: "tool", tool: "undo", summary: r.ok ? `Undid its change: ${last.label}` : `Could not undo: ${r.why}`, ok: r.ok, at: now() })
  return text(r.ok ? `Undone: back to the version before “${last.label}”.` : r.why, !r.ok)
}

/** Undo one of the agent's changes: only while it is the version on the canvas (otherwise the history in the panel). */
export function undoChange(ctx: Pick<ToolCtx, "project" | "entry" | "conv" | "changed">, id: string): { ok: true } | { ok: false; why: string } {
  const item = ctx.conv.items.find((i): i is Extract<AgentItem, { kind: "change" }> => i.kind === "change" && i.id === id)
  if (!item || item.undone) return { ok: false, why: "That change is already undone." }
  if (item.version < 0) return { ok: false, why: "That change was visual edits only (not in the code): take them back in the Edit tab." }
  const h = historyOf(ctx.project.id, ctx.entry)
  if (!h || h.index !== item.version || (item.versionAt && h.versions[h.index]?.at !== item.versionAt)) return { ok: false, why: "The component has changed since (another change, or another version chosen in its history): use the history in the panel's header to go back." }
  moveHistory(ctx.project.id, ctx.entry, h.index - 1)
  item.undone = true
  ctx.changed()
  return { ok: true }
}

/** Use a version the agent made again (after it was undone, or after other changes): a new version with its code. */
export function restoreChange(ctx: Pick<ToolCtx, "project" | "entry" | "conv" | "changed">, id: string): { ok: true } | { ok: false; why: string } {
  const item = ctx.conv.items.find((i): i is Extract<AgentItem, { kind: "change" }> => i.kind === "change" && i.id === id)
  const f = keptCode(ctx.project.id, ctx.entry, id)
  if (!item || !fs.existsSync(f)) return { ok: false, why: "That version's code was not kept." }
  beforeFix(ctx.project.id, ctx.entry)
  writeDraft(ctx.project.id, ctx.entry, fs.readFileSync(f, "utf8"))
  afterFix(ctx.project.id, ctx.entry, `Agent: ${short(item.label)} (again)`)
  const h = historyOf(ctx.project.id, ctx.entry)
  item.undone = false
  item.version = h?.index ?? item.version
  item.versionAt = h?.versions[h.index]?.at
  ctx.changed()
  return { ok: true }
}

/** A version's label in the history: short, so the panel's header keeps its Undo and Redo in reach. */
const short = (t: string) => {
  const one = t.trim().split("\n")[0]
  return one.length > 40 ? `${one.slice(0, 39).trimEnd()}…` : one
}

/* ───────────────────────── talking ───────────────────────── */

function propose(ctx: ToolCtx, a: { intro?: string; options: Array<{ title: string; what: string }> }): ToolResult {
  if (!Array.isArray(a.options) || !a.options.length) return text("Give at least one option.", true)
  // (lettered here: a title that letters itself, "A. Solid fill", loses its own)
  const options = a.options.slice(0, 4).map((o, i) => ({ id: String.fromCharCode(65 + i), title: String(o.title).replace(/^(option\s+)?[A-D][.:)]\s+/i, "").slice(0, 120), what: String(o.what).slice(0, 600) }))
  ctx.push({ kind: "options", id: `o${Date.now().toString(36)}`, intro: String(a.intro ?? "").slice(0, 400), options, at: now() })
  return text(`Shown to the person as options ${options.map((o) => o.id).join(", ")}. End your turn now: they choose, or say what they want instead.`)
}

function cannot(ctx: ToolCtx, a: { asked: string; why: string; instead?: string }): ToolResult {
  ctx.push({ kind: "cannot", asked: String(a.asked).slice(0, 300), why: String(a.why).slice(0, 600), instead: a.instead ? String(a.instead).slice(0, 400) : undefined, at: now() })
  return text("Said. Do not try it another way; continue with anything else they asked, or end your turn.")
}

/* ───────────────────────── dispatch ───────────────────────── */

export async function callTool(ctx: ToolCtx, name: string, args: unknown): Promise<ToolResult> {
  const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>
  switch (name as AgentToolName) {
    case "read_spec":
      return readSpecTool(ctx, a as { issueType?: string })
    case "read_state":
      return readState(ctx, a as { changes?: boolean })
    case "read_code":
      return readCode(ctx)
    case "read_layers":
      return readLayers(ctx)
    case "read_library":
      return readLibrary(ctx, a as { component?: string })
    case "look":
      return look(ctx, a as { version?: "fix" | "original"; width?: number })
    case "autofix":
      return autofix(ctx, a as { issueType?: string; all?: boolean })
    case "edit":
      return edit(ctx, a as { summary: string; ops: EditOp[] })
    case "write_code":
      return writeCode(ctx, a as { summary?: string; replace?: Array<{ find: string; replace: string }>; code?: string })
    case "undo":
      return undo(ctx)
    case "propose":
      return propose(ctx, a as { intro?: string; options: Array<{ title: string; what: string }> })
    case "cannot":
      return cannot(ctx, a as { asked: string; why: string; instead?: string })
    default:
      return text(`There is no tool called ${name}.`, true)
  }
}

/** The policies chosen for this project, as the agent's brief has them. */
export const policyLines = (p: LoadedProject) => policyBrief(readPolicies(p.id), isPage(p) ? "css" : "tailwind")
