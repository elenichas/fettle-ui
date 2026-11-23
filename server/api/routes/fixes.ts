/** Routes that fix a component: Autofix (rules), AI fix (Claude), and Claude's review of the flows. */
import fs from "node:fs"
import path from "node:path"
import { chosen } from "../../../src/project/fixes/policies.ts"
import { findClaude, loggedAi } from "../../ai.ts"
import { alignToFamilies, growTargets, lintSwaps, autofixCode, autofixCss, autofixCssInJs, autofixMarkup, cssRules, fixAxeAttrs, restoreButtonVariants, restyleByRole, type AutofixConfig } from "../../autofix/index.ts"
import { type ManualEdit, draftFromSource, draftPath, manualPath, pageParseError, parseError, screenWhere } from "../../drafts.ts"
import { afterFix, beforeFix, historyOf, moveHistory } from "../../history.ts"
import { createPageDraft, isPage, pageDraftHash } from "../../page-draft.ts"
import { root, run, stateDir } from "../../paths.ts"
import { alignButtonCorners } from "../../autofix/button-corners.ts"
import { onlyLinesWith, restoreLinesWith } from "../../autofix/only.ts"
import { nameControl } from "../../autofix/name-control.ts"
import { axeAttrsFor } from "../../axe-results.ts"
import { bakeEdits, bakeByLayers, type EditedElement } from "../../autofix/edit-classes.ts"
import { editTheme, freshLayers } from "./edit-ops.ts"
import { buttonCornersFor, deviationsToAlign, lintFor, pageComponent, readPolicies, readScan, smallTargets } from "../../project-files.ts"
import { autofixPrompt, flowReviewPrompt, pagePrompt } from "../../prompts.ts"
import type { ApiContext, Routes } from "../context.ts"
import { live, readBody } from "../http.ts"

export function fixesRoutes({ projects, jobs, saveJobs }: ApiContext): Routes {
  return {
    "/autofix": async ({ req, url, server, send }) => {
      if (req.method === "GET") {
        const job = jobs[`${url.searchParams.get("project")}/${url.searchParams.get("entry")}`]
        return send(200, { cli: !!findClaude(), job: job ?? null })
      }
      const body = (await readBody(req)) as unknown as { project: string; entry: string; title?: string; where?: string; findings?: string[]; instruction?: string; options?: boolean; attempt?: number; proposal?: string }
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
      const bin = findClaude()
      if (!bin) return send(501, { error: "claude-cli-missing" })
      const jobKey = `${p.id}/${body.entry}`
      if (jobs[jobKey]?.state === "running") return send(409, { error: "already running" })
      const draft = draftPath(p.id, body.entry)
      // the Edit tab's changes are visual: an AI fix neither takes them into the code nor removes them
      const manual: ManualEdit[] = []
      const o = { entry: body.entry, title: body.title ?? body.entry, where: body.where, findings: body.findings ?? [], draft, hasDraft: fs.existsSync(draft), instruction: body.instruction, options: !!body.options, manual, attempt: body.attempt ?? 1, proposal: body.proposal }
      const prompt = isPage(p) ? pagePrompt(p, o) : autofixPrompt(p, o)
      fs.mkdirSync(path.dirname(draft), { recursive: true })
      beforeFix(p.id, body.entry)
      const existed = fs.existsSync(draft)
      const before = existed ? fs.statSync(draft).mtimeMs : 0
      // a page project's draft is a folder of the app's files: Claude edits the copies
      const page = isPage(p)
      const hashBefore = page && existed ? await pageDraftHash(p, body.entry) : ""
      if (page && !existed) await createPageDraft(p, body.entry)
      jobs[jobKey] = { state: "running", startedAt: new Date().toISOString() }
      const notify = () => (saveJobs(), live(server).ws.send({ type: "custom", event: "canvas:autofix", data: { project: p.id, entry: body.entry, job: jobs[jobKey] } }))
      notify()
      // Headless Claude Code: may read anything, may only edit this project's drafts, never runs commands.
      loggedAi(p.id, "fix", `AI fix: ${body.title ?? body.entry}`, () => run(bin, ["-p", prompt, "--add-dir", p.abs, "--allowedTools", "Read", "Glob", "Grep", `Edit(src/projects/${p.id}/drafts/**)`, "--disallowedTools", "Bash"], { cwd: root, timeout: 600_000, maxBuffer: 10 * 1024 * 1024 }))
        .then(async ({ stdout }) => {
          let wrote = page ? (await pageDraftHash(p, body.entry)) !== hashBefore && (await pageDraftHash(p, body.entry)) !== "" : fs.existsSync(draft) && fs.statSync(draft).mtimeMs > before
          // a page draft that changes nothing is no draft (the copies were only made for Claude to edit)
          if (page && !existed && !wrote) fs.rmSync(draft, { recursive: true, force: true })
          const broken = wrote ? (page ? await pageParseError(p, body.entry) : await parseError(fs.readFileSync(draft, "utf8"), draft)) : null
          if (broken) {
            // never keep a draft that cannot run: back to the version before this fix
            const h = historyOf(p.id, body.entry)
            if (h) moveHistory(p.id, body.entry, h.index)
            else fs.rmSync(draft, { recursive: true, force: true })
            wrote = false
            jobs[jobKey] = { ...jobs[jobKey], state: "error", endedAt: new Date().toISOString(), error: `Claude's draft does not parse, so it was not kept:\n${broken}` }
            return
          }
          const reply = stdout.trim()
          const endedAt = new Date().toISOString()
          // Improving an existing draft can rightly end with "nothing to change"; only a missing draft is a failure.
          // Claude wrote the manual edits into the code, so the canvas overlay is no longer needed.
          if (wrote && manual.length) fs.rmSync(manualPath(p.id, body.entry), { force: true })
          if (wrote) {
            afterFix(p.id, body.entry, body.attempt && body.attempt > 1 ? `AI fix (attempt ${body.attempt})` : "AI fix")
            live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
          }
          const baked = manual.length ? ` (Your ${manual.length} manual edit${manual.length > 1 ? "s are" : " is"} now in the code.)` : ""
          jobs[jobKey] = wrote
            ? { ...jobs[jobKey], state: "done", endedAt, summary: reply + baked }
            : existed
              ? { ...jobs[jobKey], state: "done", endedAt, summary: `No changes made. ${reply}` }
              : { ...jobs[jobKey], state: "error", endedAt, error: reply.slice(0, 600) || "Claude finished without writing the draft." }
        })
        .catch((e) => (jobs[jobKey] = { ...jobs[jobKey], state: "error", endedAt: new Date().toISOString(), error: String(e.stderr || e.message).slice(-400) }))
        .finally(notify)
      return send(202, jobs[jobKey])
    },
    "/autofix-code": async ({ req, server, send }) => {
      if (req.method !== "POST") return
      // Rule-based fixes on the draft (made from the source first if there is none). No AI.
      const body = await readBody(req)
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
      const cfgFile = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { autofix?: AutofixConfig }
      if (!cfgFile.autofix) return send(400, { error: "This project has no autofix settings in its config.json." })
      const file = draftPath(p.id, body.entry)
      const created = !fs.existsSync(file)
      if (isPage(p)) {
        // plain CSS: the component's own rules, within its theme (server/autofix/css.ts)
        const c = pageComponent(p.id, body.where, body.title)
        if (!c) return send(400, { error: "Autofix needs the component's selector (it is not in the scan)." })
        const scanned = readScan(p.id)
        const theme = scanned.themes?.find((t) => t.id === c.theme) ?? scanned.themes?.[0]
        const policies = readPolicies(p.id, theme?.id)
        const read = (f: string) => (fs.existsSync(path.join(file, f)) ? fs.readFileSync(path.join(file, f), "utf8") : fs.readFileSync(path.join(p.abs, f), "utf8"))
        const files = [...new Set((c.rules ?? []).map((r) => r.file))]
        const results = files.map((f) => ({ f, before: read(f), ...autofixCss(read(f), { selector: c.selector, rules: (c.rules ?? []).filter((r) => r.file === f).map((r) => r.selector), theme, themes: scanned.themes ?? [], policies }) }))
        // and the markup (the page, the scripts' templates): what the component's own rules make scroll
        const own = new Set((c.rules ?? []).map((r) => `${r.file}\0${r.selector}`))
        const ruleBodies = files.flatMap((f) => cssRules(read(f)).filter((r) => own.has(`${f}\0${r.selector.replace(/\s+/g, " ").trim()}`)).map((r) => ({ selector: r.selector, body: r.body })))
        for (const f of (p.page?.files ?? []).filter((x) => /\.(html|js)$/.test(x))) {
          const m = autofixMarkup(read(f), { rules: ruleBodies, policies })
          if (m.changes.length) results.push({ f, before: read(f), code: m.code, changes: m.changes, notes: [] })
        }
        const changes = results.flatMap((r) => r.changes)
        if (body.dry) return send(200, { created: false, dry: true, changes })
        if (!results.some((r) => r.code !== r.before)) return send(200, { created: false, changes })
        beforeFix(p.id, body.entry)
        if (created) await createPageDraft(p, body.entry)
        for (const r of results) if (r.code !== r.before) fs.writeFileSync(path.join(file, r.f), r.code)
        afterFix(p.id, body.entry, "Autofix")
        live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
        return send(200, { created, changes })
      }
      // copy the source first: if it cannot be read, fail before recording anything in the history
      // a screen that is one of the app's own pages: its page component, found from setup.json
      let where: string | undefined
      try {
        where = body.where && /:\d+$/.test(body.where) ? body.where : (screenWhere(p, body.entry) ?? undefined)
      } catch (e) {
        return send(body.dry ? 200 : 400, body.dry ? { created: false, dry: true, changes: [], blocked: String((e as Error).message) } : { error: String((e as Error).message) })
      }
      const copied = created ? (where ? draftFromSource(p, where, body.title ?? body.entry) : null) : null
      if (created && !copied) return send(400, { error: "The rules cannot reach this one: it is not a component or a page with its own file (a server-rendered page, or the whole app)." })
      // Dry run: what the rules would change on the version shown (the draft, or the source), writing nothing.
      if (body.dry) {
        const code = created ? copied! : fs.readFileSync(file, "utf8")
        const tokens = (JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "scan.json"), "utf8")) as { tokens: Array<{ name: string; value: string }> }).tokens
        const policies = readPolicies(p.id)
        if (cfgFile.autofix.styling === "css-in-js") return send(200, { created: false, dry: true, changes: autofixCssInJs(code, tokens, p.id).changes })
        const one = autofixCode(code, tokens, cfgFile.autofix, policies)
        const two = cfgFile.autofix.recipes && chosen(policies, "theme-alignment") === "inline-only" ? restyleByRole(one.code, cfgFile.autofix.recipes, p.id) : { code: one.code, changes: [] }
        const three = alignToFamilies(two.code, deviationsToAlign(p.id, policies))
        const four = lintSwaps(three.code, lintFor(p.id, where), policies, tokens.map((t) => t.name), Object.fromEntries(tokens.map((t) => [t.name, t.value])))
        const five = growTargets(four.code, smallTargets(p.id, [body.entry, body.id], four.code), policies)
        const six = alignButtonCorners(five.code, buttonCornersFor(p.id, where), policies)
        const libraryButtons = (JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "scan.json"), "utf8")) as { libraryButtons?: Array<{ name: string }> }).libraryButtons ?? []
        const seven = restoreButtonVariants(six.code, libraryButtons.map((b) => b.name))
        const eight = fixAxeAttrs(seven.code, axeAttrsFor(p.id, [body.entry, body.id]))
        return send(200, { created: false, dry: true, changes: [...one.changes, ...two.changes, ...three.changes, ...four.changes, ...five.changes, ...six.changes, ...seven.changes, ...eight.changes], left: four.left })
      }
      beforeFix(p.id, body.entry)
      if (created && copied) {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, copied)
      }
      const scanJson = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "scan.json"), "utf8")) as { tokens: Array<{ name: string; value: string }>; libraryButtons?: Array<{ name: string }> }
      const before = fs.readFileSync(file, "utf8")
      const policies = readPolicies(p.id)
      const cssInJs = cfgFile.autofix.styling === "css-in-js"
      // A name for a control that has none: the one thing asked for, and nothing else. No rule runs with it.
      const name = (body as unknown as { name?: unknown }).name
      if (typeof name === "string") {
        const named = nameControl(before, name)
        if (!named.changes.length) {
          if (created) fs.rmSync(file)
          return send(422, { error: named.why ?? "Nothing to name here." })
        }
        fs.writeFileSync(file, named.code)
        afterFix(p.id, body.entry, "Named a control")
        live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
        return send(200, { created, changes: named.changes })
      }
      // one finding: only the rules of its policies run (the rest of what Autofix could do waits for "Autofix all")
      const askedPolicies = (body as unknown as { policies?: unknown }).policies
      const allow = Array.isArray(askedPolicies) ? new Set(askedPolicies.filter((x): x is string => typeof x === "string")) : undefined
      // a step whose changes are all under other policies is not taken
      const only1 = <T extends { code: string; changes: Array<{ policy?: string }> }>(from: string, r: T): T => (!allow || r.changes.some((c) => c.policy && allow.has(c.policy)) ? r : { ...r, code: from, changes: [] })
      const first = cssInJs ? only1(before, autofixCssInJs(before, scanJson.tokens, p.id)) : autofixCode(before, scanJson.tokens, cfgFile.autofix, policies, allow)
      // then, if the theme-alignment policy says so, give inline-styled elements the app's styling for their role
      const second = only1(first.code, !cssInJs && cfgFile.autofix.recipes && chosen(policies, "theme-alignment") === "inline-only" ? restyleByRole(first.code, cfgFile.autofix.recipes, p.id) : { code: first.code, changes: [] })
      // then the consistency policy: class lists that differ from their family, aligned with the majority
      const third = only1(second.code, !cssInJs ? alignToFamilies(second.code, deviationsToAlign(p.id, policies)) : { code: second.code, changes: [] })
      // then the design-system linter's own replacements (same value always; nearest step under a "snap" policy)
      const fourth = only1(third.code, !cssInJs ? lintSwaps(third.code, lintFor(p.id, where), policies, scanJson.tokens.map((t) => t.name), Object.fromEntries(scanJson.tokens.map((t) => [t.name, t.value]))) : { code: third.code, changes: [], left: [] as string[] })
      // then the controls the live check measured as too small to tap
      const fifth = only1(fourth.code, !cssInJs ? growTargets(fourth.code, smallTargets(p.id, [body.entry, body.id], fourth.code), policies) : { code: fourth.code, changes: [] })
      // then the hand-written buttons the Theme counts as off its button shape: the library button's corners
      const sixth = only1(fifth.code, !cssInJs ? alignButtonCorners(fifth.code, buttonCornersFor(p.id, where), policies) : { code: fifth.code, changes: [] })
      // then library buttons a caller restyled bare get their variant's fill back (the theme's button styles)
      const seventh = only1(sixth.code, !cssInJs ? restoreButtonVariants(sixth.code, (scanJson.libraryButtons ?? []).map((b) => b.name)) : { code: sixth.code, changes: [] })
      // then what axe-core found that one attribute fixes (a positive tabindex, a duplicate id, a bad ARIA attribute)
      const eighth = only1(seventh.code, !cssInJs ? fixAxeAttrs(seventh.code, axeAttrsFor(p.id, [body.entry, body.id])) : { code: seventh.code, changes: [] })
      let result = { code: eighth.code, changes: [...first.changes, ...second.changes, ...third.changes, ...fourth.changes, ...fifth.changes, ...sixth.changes, ...seventh.changes, ...eighth.changes] }
      // some findings only: of everything the rules would change, only the lines that carry one finding's classes
      const asked = (body as unknown as { only?: unknown }).only
      const only = (Array.isArray(asked) ? (asked as unknown[]) : []).map((x) => (Array.isArray(x) ? x.filter((c): c is string => typeof c === "string" && !!c) : [])).filter((x) => x.length)
      if (only.length) {
        const kept = onlyLinesWith(before, result.code, only)
        if (!kept) {
          if (created) fs.rmSync(file)
          return send(422, { error: "The rules cannot change this on its own: the fix moves other lines too. Use Autofix all, at the top of Checks: it fixes everything the rules can on this component." })
        }
        result = { code: kept, changes: result.changes.filter((c) => only.some((classes) => classes.every((t) => c.detail.includes(t)))) }
      }
      const broken = result.code !== before ? await parseError(result.code, file) : null
      if (broken) {
        if (created) fs.rmSync(file)
        return send(422, { error: `Autofix stopped: its rules produced code that does not parse, so nothing was changed. Use AI fix for this one.\n${broken}` })
      }
      if (result.code !== before) fs.writeFileSync(file, result.code)
      // nothing to fix by rule: do not leave a copy behind that would mark the component as fixed
      else if (created) fs.rmSync(file)
      afterFix(p.id, body.entry, "Autofix")
      live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
      return send(200, { created: created && result.code !== before, changes: result.changes, left: fourth.left })
    },
    "/bake-edits": async ({ req, server, send }) => {
      if (req.method !== "POST") return
      // The Edit tab's changes, written into the component's code by rule (server/autofix/edit-classes.ts): a fix to
      // the component like any other, so every screen that shows it gets it. No AI. What has no class stays an edit.
      const body = (await readBody(req)) as unknown as { project?: string; entry?: string; where?: string; title?: string; edits?: ManualEdit[]; elements?: Record<string, EditedElement> }
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(body.entry ?? "") || !Array.isArray(body.edits) || !body.elements) return send(400, { error: "unknown project or entry" })
      const cfg = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { autofix?: AutofixConfig }
      const nothing = { baked: 0, edits: body.edits, foreign: [] }
      // Tailwind classes are what the rules write; any other styling is left to the send
      if (isPage(p) || !cfg.autofix || cfg.autofix.styling === "css-in-js") return send(200, nothing)
      const file = draftPath(p.id, body.entry!)
      const created = !fs.existsSync(file)
      let before: string
      try {
        const where = body.where && /:\d+$/.test(body.where) ? body.where : screenWhere(p, body.entry!)
        if (created && !where) return send(200, nothing)
        before = created ? draftFromSource(p, where!, body.title ?? body.entry!) : fs.readFileSync(file, "utf8")
      } catch {
        return send(200, nothing)
      }
      // the component this code is: what its draft replaces on the canvas
      const component = /export const parts = \{\s*([A-Z]\w*)/.exec(before)?.[1] ?? ""
      const theme = editTheme(p)
      // first where the layers say which JSX drew it (an instance used here included: its classes are set there);
      // then by its classes, as before
      const layered = bakeByLayers(before, component, body.edits, (await freshLayers(p.id, body.entry!, 0))?.layers ?? null, theme)
      const r = bakeEdits(layered.code, component, layered.edits, body.elements, theme)
      r.baked += layered.baked
      if (!r.baked || r.code === before) return send(200, { baked: 0, edits: body.edits, foreign: r.foreign })
      if (await parseError(r.code, file)) return send(200, { baked: 0, edits: body.edits, foreign: r.foreign })
      beforeFix(p.id, body.entry!)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, r.code)
      afterFix(p.id, body.entry!, "Edit")
      live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
      return send(200, { baked: r.baked, edits: r.remaining, foreign: r.foreign })
    },
    "/revert-fix": async ({ req, server, send }) => {
      if (req.method !== "POST") return
      // Takes back what a fix did for some findings only: their lines go back to the source's. The rest of the fix stays.
      const body = await readBody(req)
      const p = projects.find((x) => x.id === body.project)
      if (!p || !/^[\w-]+$/.test(body.entry ?? "")) return send(400, { error: "unknown project or entry" })
      const asked = (body as unknown as { only?: unknown }).only
      const only = (Array.isArray(asked) ? (asked as unknown[]) : []).map((x) => (Array.isArray(x) ? x.filter((c): c is string => typeof c === "string" && !!c) : [])).filter((x) => x.length)
      const file = draftPath(p.id, body.entry)
      if (isPage(p) || !only.length || !fs.existsSync(file)) return send(400, { error: "There is no fix here to take back." })
      let original: string
      try {
        const where = body.where && /:\d+$/.test(body.where) ? body.where : screenWhere(p, body.entry)
        if (!where) return send(400, { error: "The source of this fix cannot be found." })
        original = draftFromSource(p, where, body.title ?? body.entry)
      } catch (e) {
        return send(400, { error: String((e as Error).message) })
      }
      const fixed = fs.readFileSync(file, "utf8")
      const next = restoreLinesWith(original, fixed, only)
      if (next === null) return send(422, { error: "This one cannot be taken back on its own: the fix added or removed lines. Go back to an earlier version in Actions (History), or discard the fix." })
      if (next === fixed) return send(200, { reverted: false, left: true })
      beforeFix(p.id, body.entry)
      // nothing of the fix is left: there is no fix
      if (next === original) fs.rmSync(file)
      else fs.writeFileSync(file, next)
      afterFix(p.id, body.entry, "Reverted one fix")
      live(server).ws.send({ type: "custom", event: "canvas:history", data: { project: p.id, entry: body.entry } })
      return send(200, { reverted: true, left: next !== original })
    },
    "/flow-review": async ({ req, url, send }) => {
      // AI review of the flows' logic (Map and User flows): suggestions only, labelled as AI, saved per project
      const id = url.searchParams.get("project") ?? ""
      const file = (pid: string) => path.join(stateDir, "flow-review", `${pid}.json`)
      if (req.method === "GET") {
        if (!/^[\w-]+$/.test(id)) return send(400, { error: "unknown project" })
        return send(200, { available: !!findClaude(), review: fs.existsSync(file(id)) ? JSON.parse(fs.readFileSync(file(id), "utf8")) : null })
      }
      const body = (await readBody(req)) as unknown as { project: string; context: string }
      const p = projects.find((x) => x.id === body.project)
      if (!p || typeof body.context !== "string") return send(400, { error: "unknown project" })
      const bin = findClaude()
      if (!bin) return send(501, { error: "claude-cli-missing" })
      const prompt = flowReviewPrompt(body.context.slice(0, 60_000))
      try {
        // reads the repo to check its guesses, never edits or runs anything
        const { stdout } = await loggedAi(p.id, "review", "AI review of the flows' logic", () => run(bin, ["-p", prompt, "--add-dir", p.abs, "--allowedTools", "Read", "Glob", "Grep", "--disallowedTools", "Bash", "Edit", "Write"], { cwd: p.abs, timeout: 300_000, maxBuffer: 10 * 1024 * 1024 }))
        const json = stdout.slice(stdout.indexOf("["), stdout.lastIndexOf("]") + 1)
        const raw = JSON.parse(json || "[]") as Array<Record<string, unknown>>
        const findings = raw
          .filter((f) => typeof f.title === "string")
          .slice(0, 20)
          .map((f) => ({ screen: String(f.screen ?? ""), level: f.level === "warn" ? "warn" : "info", title: String(f.title).slice(0, 160), detail: String(f.detail ?? "").slice(0, 800) }))
        const review = { at: new Date().toISOString(), findings }
        fs.mkdirSync(path.dirname(file(p.id)), { recursive: true })
        fs.writeFileSync(file(p.id), JSON.stringify(review, null, 2))
        return send(200, { review })
      } catch (e) {
        return send(500, { error: String((e as { stderr?: string }).stderr || (e as Error).message).slice(-400) })
      }
    },
  }
}
