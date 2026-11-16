/**
 * The Actions tab: two ways to fix (Autofix, AI fix), the versions you can step between
 * (undo / redo), and applying an approved fix to the repo. Decisions themselves are made on the canvas.
 */
import { useEffect, useState } from "react"
import { BookOpenCheck, Check, ChevronDown, ClipboardCopy, ExternalLink, GitBranch, LibraryBig, LoaderCircle, PenTool, Redo2, Sparkles, Trash2, Undo2, Wand2 } from "lucide-react"
import { draftKey } from "@/projects"
import { cn } from "@/lib/utils"
import { DECISIONS } from "./types"
import type { AutofixPreview } from "./panel-checks"
import { POLICIES } from "./policies"
import { openFixGuide } from "./policies-panel"
import { PublishButton } from "./publish-button"
import { repoApi } from "./draft-api"
import { autofixBlocked, recommendedFix, type Applied, type FixType } from "./review-model"
import { AiTab, Btn, openNow, type AiFixer, type AutofixReport, type FixProps } from "./fix-step"

type Props = FixProps & {
  /** A draft file with code exists (hasDraft also covers manual edits and picking). */
  hasCode: boolean
  /** Undo / redo moved to another version: results of the last fix no longer describe what is on screen. */
  onVersion: () => void
  /** What Autofix's rules would change on this version (dry run). */
  preview: AutofixPreview
  fixer: AiFixer
  runAutofix: () => void
  autofixBusy: boolean
  autofixReport: AutofixReport | null
  autofixError: string | null
  applied?: Applied
  onAppliedChanged: () => void
  showOriginal: boolean
  setShowOriginal: (on: boolean) => void
  /** Show the Edit tab, to change it yourself. */
  openEditor: () => void
}

const TOOLS: Array<{ id: FixType; label: string; sub: string; icon: typeof Wand2 }> = [
  { id: "autofix", label: "Autofix", sub: "Rules for hard-coded values, sizes, labels and alt text. Instant, no AI", icon: Wand2 },
  { id: "ai", label: "AI fix", sub: "Claude, for redesigns and anything that needs judgment", icon: Sparkles },
]

export function ActionsTab(p: Props) {
  const { entry, a11y, tab: tool, setTab: setTool, fixer, autofixBusy } = p
  // Start with Autofix when its rules would change something; AI fix for what is left.
  const settled = p.hasCode && !!a11y?.draft && !a11y.draft.issues
  const rec = p.preview?.changes.length && !autofixBlocked(entry) ? "autofix" : settled ? null : recommendedFix(entry, a11y) ? "ai" : null
  const fixable = entry.confidence !== "not-rendered" && import.meta.env.DEV
  const blocked = autofixBlocked(entry)

  const hasFix = p.hasCode
  const live = !!p.applied && (p.applied.state === "done" || p.applied.state === "running") && !p.applied.retired
  const failing = p.a11y?.draft?.issues ?? 0
  const s1: StepState = hasFix || live ? "done" : "current"
  const s2: StepState = live ? (p.applied?.merged ? "done" : "current") : hasFix ? "current" : "locked"

  return (
    <ol className="space-y-3">
      <Step n={1} title="Fix it" state={s1} status={hasFix ? "A fix is drafted" : fixable ? "Pick a way to fix it" : "Not on the canvas"}>
        {fixable ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              {TOOLS.map((t) => {
                const busy = (t.id === "autofix" && autofixBusy) || (t.id === "ai" && fixer.busy)
                const on = tool === t.id
                return (
                  <button
                    key={t.id}
                    aria-pressed={on}
                    disabled={(t.id === "autofix" && (autofixBusy || !!blocked)) || (t.id === "ai" && fixer.cli === false)}
                    title={t.id === "autofix" && blocked ? `Autofix is off: ${blocked}` : t.sub}
                    onClick={() => {
                      setTool(t.id)
                      if (t.id === "autofix") p.runAutofix()
                    }}
                    className={cn(
                      "relative flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors disabled:opacity-50",
                      on ? "border-foreground bg-foreground text-background" : "hover:bg-accent",
                    )}
                  >
                    {busy ? <LoaderCircle className="size-4 animate-spin" /> : <t.icon className="size-4" />}
                    <span className="text-[13px] font-semibold">{t.label}</span>
                    {t.id === rec && <span className={cn("absolute top-1.5 right-1.5 rounded-full px-1.5 text-[11px] font-semibold", on ? "bg-background/20" : "bg-emerald-500/15 text-emerald-700")}><span className="sr-only">: </span>start here</span>}
                  </button>
                )
              })}
            </div>
            {blocked ? (
              <p className="text-muted-foreground mt-2 text-xs leading-snug">Autofix is off: {blocked}</p>
            ) : (
              p.preview &&
              !tool && (
                <p className="text-muted-foreground mt-2 text-xs leading-snug">
                  {p.preview.changes.length
                    ? `Autofix would make ${p.preview.changes.length} change${p.preview.changes.length > 1 ? "s" : ""} here. Start with it; use AI fix for what is left.`
                    : "Autofix's rules have nothing to change here: use AI fix, or settle what is not real in Checks."}
                </p>
              )
            )}
            <p className="text-muted-foreground mt-2 flex flex-wrap items-center gap-1 text-xs leading-snug">
              Rather change it yourself?
              <button onClick={p.openEditor} className="text-foreground inline-flex items-center gap-1 font-medium underline underline-offset-2">
                <PenTool className="size-3" /> Use the Edit tab
              </button>
              <span>: size, text, colours, borders, checked as you go.</span>
            </p>
            {tool && tool !== "manual" && (
              <div className="mt-3">
                {tool === "autofix" && <AutofixResult {...p} />}
                {tool === "ai" && <AiTab {...p} />}
              </div>
            )}
            <Versions {...p} />
          </>
        ) : (
          <p className="text-muted-foreground text-[13px]">This one is not rendered on the canvas, so it cannot be fixed here. Approve or remove it on the canvas.</p>
        )}
      </Step>

      <Step n={2} title="Compare and apply" state={s2} status={live ? (p.applied?.merged ? "Merged" : p.applied?.state === "running" ? "Applying…" : "In branch") : hasFix ? "Ready" : "After a fix"}>
        {s2 === "locked" ? (
          <p className="text-muted-foreground text-[12.5px]">Once a fix is drafted, compare it with the original on the canvas and apply it to the repo here.</p>
        ) : (
          <div className="space-y-3">
            {hasFix && !live && (
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={p.showOriginal} onChange={(e) => p.setShowOriginal(e.target.checked)} className="accent-foreground" />
                  Compare with the original (side by side on the canvas)
                </label>
                {p.a11y?.draft && <p className={cn("text-[12.5px]", failing ? "text-amber-700" : "text-emerald-700")}>{failing ? `The fix still fails ${failing} check${failing > 1 ? "s" : ""}: see Checks.` : "The fix passes the checks."}</p>}
              </div>
            )}
            <RepoSection {...p} />
          </div>
        )}
      </Step>
      <Promote {...p} live={live} />
    </ol>
  )
}

type StepState = "done" | "current" | "locked"

/** One step of the Actions tab: its number (a tick once done), title and where it stands, then what to do in it. */
function Step({ n, title, state, status, children }: { n: number; title: string; state: StepState; status: string; children: React.ReactNode }) {
  return (
    <li className={cn("rounded-xl border", state === "current" && "border-foreground/25 shadow-sm")} aria-current={state === "current" ? "step" : undefined}>
      <header className="flex items-center gap-2.5 px-3 py-2.5">
        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold", state === "done" ? "bg-emerald-600 text-white" : state === "current" ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>
          {state === "done" ? <Check className="size-3.5" aria-label="Done" /> : n}
        </span>
        <h3 className={cn("text-[13.5px] font-semibold", state === "locked" && "text-muted-foreground")}>{title}</h3>
        <span className="text-muted-foreground ml-auto text-[12px]">{status}</span>
      </header>
      <div className={cn("border-t px-3 py-3", state === "locked" && "opacity-70")}>{children}</div>
    </li>
  )
}

/* ── autofix result ── */

function AutofixResult(p: Props) {
  const { autofixReport: r, autofixBusy, autofixError, a11y } = p
  if (autofixBusy) return <p className="text-muted-foreground flex items-center gap-2 text-[13px]"><LoaderCircle className="size-3.5 animate-spin" /> Autofixing…</p>
  if (autofixError) return <p className="text-[13px] text-red-600">{autofixError}</p>
  if (!r) return null
  const byRule = [...new Set(r.changes.map((c) => c.rule))].map((rule) => ({ rule, items: r.changes.filter((c) => c.rule === rule) }))
  const left = a11y?.draft
  return (
    <div className="rounded-lg border p-3 text-xs">
      <div className="mb-2 flex items-center gap-2 text-[13px] font-medium">
        {r.changes.length ? `${r.changes.length} change${r.changes.length > 1 ? "s" : ""}` : "Nothing left that the rules can fix."}
        {left && <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[12px] font-semibold", left.issues ? "bg-amber-500/15 text-amber-700" : "bg-emerald-500/15 text-emerald-700")}>{left.issues ? `${left.issues} still open` : "passes the checks"}</span>}
      </div>
      {byRule.map((g) => (
        <details key={g.rule} className="group mb-1">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium">
            <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" /> {g.rule} <span className="text-muted-foreground font-normal">{g.items.length}</span>
          </summary>
          <ul className="text-muted-foreground mt-1 space-y-0.5 pl-5">
            {g.items.map((c, i) => (
              <li key={i}>
                {c.detail}
                {c.policy && <span className="ml-1 rounded bg-zinc-100 px-1 text-[12px] text-zinc-600" title="The fix policy this change followed (toolbar › Fix guide)">{POLICIES.find((x) => x.id === c.policy)?.title ?? c.policy}</span>}
              </li>
            ))}
          </ul>
        </details>
      ))}
      {!!r.left?.length && (
        <p className="mt-2 text-amber-700" title={r.left.join(" ")}>
          {r.left.length} raw palette colour{r.left.length > 1 ? "s were" : " was"} left as {r.left.length > 1 ? "they are" : "it is"} ({r.left.slice(0, 4).join(", ")}{r.left.length > 4 ? "…" : ""}): the theme has no token for {r.left.length > 1 ? "these hues" : "this hue"}, and the nearest one could mean something else. Add a token for it to the theme, or use AI fix.
        </p>
      )}
      {!!left?.issues && <p className="mt-2 text-amber-700">Rules cannot fix the rest. Use AI fix, or change it yourself in the Edit tab.</p>}
      <div className="mt-2 flex items-start gap-2">
        <p className="text-muted-foreground flex-1">Each change follows one of the project&apos;s fix policies. Change a policy and run Autofix again to get the other fix.</p>
        <button
          onClick={() => openFixGuide([...new Set(r.changes.map((c) => c.policy).filter((x): x is string => !!x))])}
          className="hover:bg-accent flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[12px] font-medium"
          title="Open the Fix guide at the policies these changes followed"
        >
          <BookOpenCheck className="size-3.5" /> Open policies
        </button>
      </div>
    </div>
  )
}

/* ── versions (undo / redo) ── */

type HistoryView = { index: number; versions: Array<{ label: string; at: string; original: boolean }> }

function Versions(p: Props) {
  const { project, entry, onDraftsChanged } = p
  const key = draftKey(entry.id)
  const [h, setH] = useState<HistoryView>({ index: 0, versions: [] })
  const load = () => fetch(`/__canvas/history?project=${encodeURIComponent(project.manifest.id)}&entry=${encodeURIComponent(key)}`).then((r) => r.json()).then(setH, () => {})
  useEffect(() => {
    load()
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string }) => d.project === project.manifest.id && d.entry === key && load()
    hot?.on("canvas:history", on)
    return () => hot?.off("canvas:history", on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.manifest.id, key])
  const go = async (body: { action: "undo" | "redo" | "goto"; to?: number }) => {
    const next = await fetch("/__canvas/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: project.manifest.id, entry: key, ...body }) }).then((r) => r.json())
    setH(next)
    p.setShowOriginal(false)
    p.onVersion()
    onDraftsChanged()
  }
  if (h.versions.length < 2) return null
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3">
      <span className="text-muted-foreground mr-1 text-[12px]" title="Every fix is a version: step back and forth between them">History</span>
      <ol className="flex flex-wrap items-center gap-1">
        {h.versions.map((v, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <span className="text-muted-foreground text-xs">→</span>}
            <button
              onClick={() => go({ action: "goto", to: i })}
              aria-current={i === h.index ? "step" : undefined}
              title={`${v.label} · ${new Date(v.at).toLocaleString()}`}
              className={cn("rounded-full border px-2 py-0.5 text-[12px]", i === h.index ? "border-foreground bg-foreground text-background" : "hover:bg-accent", i > h.index && "opacity-50")}
            >
              {v.label}
            </button>
          </li>
        ))}
      </ol>
      <span className="ml-auto flex gap-1">
        <button disabled={h.index <= 0} onClick={() => go({ action: "undo" })} title="Undo the last fix" aria-label="Undo" className="hover:bg-accent flex size-7 items-center justify-center rounded-md border disabled:opacity-40">
          <Undo2 className="size-3.5" />
        </button>
        <button disabled={h.index >= h.versions.length - 1} onClick={() => go({ action: "redo" })} title="Redo" aria-label="Redo" className="hover:bg-accent flex size-7 items-center justify-center rounded-md border disabled:opacity-40">
          <Redo2 className="size-3.5" />
        </button>
      </span>
    </div>
  )
}

/* ── apply to the repo ── */

/** What Apply would do for this decision, or why it cannot. */
export function applyPlan(p: Pick<Props, "entry" | "decision" | "hasCode" | "manual" | "status">): { kind: "fix" | "new" | "brief"; brief?: string; label: string; removes?: boolean } | { blocked: string } {
  const { entry, decision, hasCode: hasDraft, manual, status } = p
  const d = decision?.status
  // a screen that is one of the app's own pages has a source (its page file) though its entry names none: its fix is a
  // fix to that page, not something new for the library
  const noSource = !entry.where && !/^screen-/.test(entry.id)
  if (manual.length) return { blocked: "This component has visual edits (Edit tab). Apply in repo does not take them: they go out with the decisions. Discard them in the Edit tab to apply the drafted code." }
  if (d === "deprecate" && entry.proposal) return { blocked: "A dropped proposal was never in the repo: there is nothing to apply." }
  if (d === "deprecate")
    return { kind: "brief", label: "Remove it in the repo", removes: true, brief: `Remove ${entry.title}${entry.where ? ` (${entry.where})` : ""} and every use of it. Where it is used, replace it with what the reviewer says, or remove the use when the screen works without it.${decision?.note ? `\nReviewer: ${decision.note}` : ""}` }
  // a decision to merge it or keep it as a variant is what goes to the repo, with or without a drafted fix: the fix
  // (when there is one) is the version of its code to carry over, not a separate change that drops the decision
  if (d === "merge" || d === "variant")
    return {
      kind: "brief",
      label: d === "merge" ? "Merge it in the repo" : "Make it a variant in the repo",
      brief: `${entry.title}${entry.where ? ` (${entry.where})` : ""}: ${decision?.note || (d === "merge" ? "merge into the canonical component" : "keep as a named variant of the canonical component")}. Update every use.${hasDraft ? ` A fix for ${entry.title} was approved on the canvas: its code is the draft in the added directory (${draftKey(entry.id)}.tsx). Carry that version over, not the one in the repo.` : ""}`,
    }
  // a drafted fix is applied as it is shown: applying it is the approval (recorded with its version)
  if (hasDraft && (!d || d === "apply-fix" || d === "approved")) return entry.proposal || noSource ? { kind: "new", label: "Add it to the library" } : { kind: "fix", label: "Apply the fix" }
  if (!d || !["apply-fix", "approved", "merge", "variant"].includes(d)) return { blocked: status === "needs-fix" || status === "regressed" ? "Fix it in step 1 first; then the fix can be applied here." : "Nothing to apply: there is no fix." }
  if (!hasDraft)
    return entry.proposal
      ? { blocked: "There is no code yet. Draft it with AI fix above, then apply." }
      : // approved as it was, and then a check found something (a merge broke it, or a new check): that approval is not the end
        status === "needs-fix" || status === "regressed"
        ? { blocked: status === "regressed" ? "This was approved, then a merge broke it. Fix it again above (Autofix or AI fix) and approve the fix." : "This was approved as it is, but its checks now find something open. Fix it above (Autofix or AI fix), or settle what is not real in Checks." }
        : { blocked: "Approved as it is: nothing in the repo needs to change." }
  return entry.proposal || noSource ? { kind: "new", label: "Add it to the library" } : { kind: "fix", label: "Apply the fix" }
}

function RepoSection(p: Props) {
  const { project, entry, applied, decision, onAppliedChanged } = p
  const key = draftKey(entry.id)
  const repo = project.config.repo.replace(/^\.\.\//, "")
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const copy = (what: string, text: string) => navigator.clipboard.writeText(text).then(() => (setCopied(what), setTimeout(() => setCopied(null), 1500)))
  const plan = applyPlan(p)
  // How the fix reaches the repo. A page project's fix is its files, merged as they are. A React fix is written in as
  // it is when it only changes code inside what the file already declares (the server says: /apply-plan); anything
  // more is written by Claude.
  const isFix = "blocked" in plan || plan.kind === "fix"
  const [how, setHow] = useState<Awaited<ReturnType<typeof repoApi.plan>>>(null)
  useEffect(() => {
    let live = true
    if (project.config.kind === "page" || !p.hasCode || !isFix) return setHow(null)
    void repoApi.plan(project.manifest.id, key).then((h) => live && setHow(h))
    return () => void (live = false)
    // p.preview changes with every version of the fix (Autofix, undo, an AI fix landing)
  }, [project, key, p.hasCode, isFix, p.preview, applied?.state])
  const direct = isFix && (project.config.kind === "page" || !!how?.direct)
  const needsCli = !direct && how?.claude === false
  const findings = openNow(p)
  const brief = `Apply the canvas decision for ${entry.title}${entry.where ? ` (${entry.where})` : ""} in ${repo}: ${DECISIONS.find((d) => d.id === decision?.status)?.label ?? "review"}.${decision?.note ? ` ${decision.note}` : ""}${p.hasDraft ? ` The approved version is in motioncn/src/projects/${project.manifest.id}/drafts/${key}.tsx.` : ""}\n${findings.map((f) => `- ${f.text}`).join("\n")}`
  const apply = async () => {
    if ("blocked" in plan) return
    const failing = p.a11y?.draft?.issues ?? 0
    if (plan.kind === "fix" && failing && !confirm(`The fix still fails ${failing} automated check${failing > 1 ? "s" : ""} (see Checks). Apply it anyway?`)) return
    setErr(null)
    setBusy(true)
    // applying a fix is approving it: the decision records the version that went to the repo
    if (p.hasDraft && decision?.status !== "apply-fix") p.setDecision("apply-fix")
    try {
      await repoApi.apply({ project: project.manifest.id, entry: key, id: entry.id, title: entry.title, where: entry.where, note: decision?.note || undefined, kind: plan.kind, brief: plan.brief, removes: plan.removes })
      onAppliedChanged()
    } catch (e) {
      setErr(String((e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const live = applied && (applied.state === "done" || applied.state === "running") && !applied.retired
  const newRound = !!applied?.retired

  return (
    <section>
      <p className="text-muted-foreground mb-2.5 text-xs leading-snug">
        {direct ? (
          <>
            <span className="mr-1 rounded bg-emerald-500/10 px-1 text-[11px] font-semibold text-emerald-700">No AI</span>
            The fix is written into a local branch of {repo} as it is{how?.names?.length ? `: it only changes ${how.names.join(", ")} in ${how.file}` : ""}. Then the repo&apos;s checks run. Nothing is pushed.
          </>
        ) : needsCli ? (
          <>This fix needs AI to be written into the repo{how?.reason ? ` (${how.reason})` : ""}, and the Claude Code CLI is not installed. Install it, or copy the brief for whoever makes the change.</>
        ) : (
          <span title="Claude Code on this machine (your Claude account) writes the change; if the repo's checks fail, it gets one go at fixing them. Each call is listed under AI activity.">
            <span className="mr-1 rounded bg-fuchsia-500/10 px-1 text-[11px] font-semibold text-fuchsia-700">Uses AI</span>
            Claude writes the fix into a local branch of {repo}, then the repo&apos;s checks run. Nothing is pushed.
            {how?.reason && isFix ? ` It cannot be written in as it is: ${how.reason}.` : ""}
          </span>
        )}
      </p>
      {applied?.retired && applied.merged && (
        <p className="mb-2 flex items-center gap-1.5 rounded-lg bg-emerald-50 p-2.5 text-[12.5px] text-emerald-800">
          <Check className="size-3.5 shrink-0" /> {applied.branch} @ {applied.sha} is merged in main. Main was rescanned, so the canvas now shows main&apos;s code.
        </p>
      )}
      {live ? (
        <div className="rounded-lg border p-3">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            {applied.state === "running" ? <LoaderCircle className="size-4 animate-spin text-amber-600" /> : <GitBranch className="size-4" />}
            <span className="font-mono text-xs">{applied.branch}</span>
            {applied.sha && <span className="text-muted-foreground font-mono text-xs">@ {applied.sha}</span>}
            {applied.merged ? <span className="ml-auto rounded-full bg-emerald-600 px-2 py-0.5 text-[12px] font-semibold text-white">Merged</span> : applied.state === "done" && <span className="ml-auto rounded-full bg-amber-500/15 px-2 py-0.5 text-[12px] font-semibold text-amber-700">Not merged</span>}
          </div>
          {applied.state === "running" ? (
            <p className="text-muted-foreground mt-1.5 text-xs">{direct && applied.kind !== "brief" ? "Writing the fix into the branch in its own worktree" : "Claude is editing the branch in its own worktree"}, then the repo&apos;s checks run. Your clone and main are not touched. This takes a few minutes.</p>
          ) : (
            <>
              {applied.summary && <p className="mt-1.5 text-xs">{applied.summary}</p>}
              <ul className="text-muted-foreground mt-1.5 font-mono text-[12px]">
                {applied.files.map((f) => (
                  <li key={f} className="truncate">{f}</li>
                ))}
              </ul>
              {applied.checks && (
                <div className={cn("mt-2 rounded-md p-2 text-xs", applied.checks.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>
                  <p className="font-medium">
                    {applied.checks.ok ? (applied.checks.ran.length ? `Repo checks pass: ${applied.checks.ran.join(", ")}` : "No repo checks ran") : applied.checks.ran.length ? "Repo checks fail on this branch: do not merge it as it is" : "Repo checks could not run"}
                  </p>
                  {applied.checks.output && <pre className="mt-1 max-h-40 overflow-auto font-mono text-[12px] whitespace-pre-wrap">{applied.checks.output}</pre>}
                </div>
              )}
              {!applied.merged && (
                <>
                  <p className="mt-2 mb-1.5 text-xs font-medium">To finish: push the branch, open a pull request and merge it. The canvas sees the merge on main by itself, rescans, and marks it verified.</p>
                  <PublishButton project={project.manifest.id} entry={key} branch={applied.branch} sha={applied.sha} pushed={applied.pushed} checksFail={!!applied.checks && !applied.checks.ok} onDone={onAppliedChanged} />
                  <details className="mt-1.5 text-xs">
                    <summary className="text-muted-foreground cursor-pointer">Or do it by hand</summary>
                    <pre className="bg-muted mt-1.5 overflow-x-auto rounded-md p-2 font-mono text-[12px] leading-relaxed">{`cd ${applied.worktree}\ngit push -u origin ${applied.branch}\ngh pr create --fill`}</pre>
                  </details>
                </>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {!applied.merged && (
                  <Btn onClick={() => copy("push", `cd "${applied.worktree}" && git push -u origin ${applied.branch} && gh pr create --fill`)}>
                    {copied === "push" ? <Check className="size-3.5" /> : <ClipboardCopy className="size-3.5" />} Copy commands
                  </Btn>
                )}
                <a href={`vscode://file${applied.worktree}`} className="hover:bg-accent flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[13px]">
                  <ExternalLink className="size-3.5" /> Open branch
                </a>
                {!applied.merged && !("blocked" in plan) && (
                  <Btn disabled={busy} onClick={() => confirm(`Apply again? The branch ${applied.branch} is rebuilt from main with the current fix; its current commit is replaced.`) && apply()}>
                    <GitBranch className="size-3.5" /> Apply again
                  </Btn>
                )}
                {!applied.merged && (
                  <Btn
                    danger
                    className="ml-auto"
                    onClick={() => confirm(`Delete the local branch ${applied.branch} and its worktree? Commits that were not pushed are lost.`) && repoApi.discard(project.manifest.id, key).then(onAppliedChanged, (e) => setErr(String(e)))}
                  >
                    <Trash2 className="size-3.5" /> Discard branch
                  </Btn>
                )}
              </div>
            </>
          )}
        </div>
      ) : "blocked" in plan ? (
        <>
          <Btn primary disabled title={plan.blocked}>
            <GitBranch className="size-3.5" /> Apply the fix
          </Btn>
          {!(newRound && !decision?.status) && <p className="text-muted-foreground mt-2 text-[12.5px]">{plan.blocked}</p>}
          {!p.hasCode && !p.manual.length && <Instruct {...p} onApplied={onAppliedChanged} />}
        </>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Btn primary disabled={busy || needsCli} onClick={apply}>
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <GitBranch className="size-3.5" />} {plan.label}{direct ? "" : " (uses AI)"}
            </Btn>
            <Btn onClick={() => copy("brief", brief)}>
              {copied === "brief" ? <Check className="size-3.5" /> : <ClipboardCopy className="size-3.5" />} Copy brief instead
            </Btn>
          </div>
          <p className="text-muted-foreground text-xs">Makes branch canvas/{key} from main{plan.kind === "fix" ? " with the approved fix, updating every use" : plan.kind === "new" ? ", adding it to the library" : ""}.</p>
          {applied?.state === "error" && <p className="text-xs text-red-600">Last attempt failed: {applied.error}</p>}
        </div>
      )}
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </section>
  )
}

/**
 * The library file a component would most naturally move into: the one nearest to where it lives now (the longest
 * shared folder path), and among equals the one that already holds the most components.
 */
export function suggestLibraryFile(library: string[], from: string, components: Array<{ name: string; file: string }>): string {
  const shared = (a: string, b: string) => {
    const [x, y] = [a.split("/").slice(0, -1), b.split("/").slice(0, -1)]
    let n = 0
    while (n < x.length && n < y.length && x[n] === y[n]) n++
    return n
  }
  const size = (f: string) => components.filter((c) => c.file === f).length
  return [...library].sort((a, b) => shared(b, from) - shared(a, from) || size(b) - size(a))[0] ?? ""
}

/**
 * A component that lives inside a screen's file (or any file that is not part of the library) can be promoted: moved
 * into a library file and imported from there everywhere it is used. Moving code between files is a change to the
 * repo that rules cannot make, so Claude does it on a branch like any other decision; main then has a new library
 * component, which arrives on Review to be placed on a library page.
 */
function Promote(p: Props & { live: boolean }) {
  const { project, entry } = p
  const library = project.config.library ?? []
  const file = entry.where?.replace(/:\d+$/, "")
  const name = entry.inPlace?.component ?? entry.title
  const scan = project.scan as unknown as { usage?: Array<{ name: string; file: string }>; components?: Array<{ name: string; file: string }> }
  // where it is used now: what the move touches
  const usedIn = [...new Set((scan.usage ?? []).filter((u) => u.name === name).map((u) => u.file))]
  const uses = (scan.usage ?? []).filter((u) => u.name === name).length
  const [to, setTo] = useState(() => suggestLibraryFile(library, file ?? "", scan.components ?? []))
  // a library file that already has a component of this name cannot take another
  const clash = (scan.components ?? []).some((c) => c.file === to && c.name === name)
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // only for code the repo has, outside the library, that is one component (not a screen, a group or a proposal);
  // and not while it has a branch on its way (step 2 shows that one, the promotion included)
  if (p.live || !file || !library.length || library.includes(file) || entry.proposal || /^(screen-|buttons~|themes$)/.test(entry.id) || project.config.kind === "page" || !import.meta.env.DEV) return null
  const go = () => {
    if (p.hasCode && !confirm(`${name} has a drafted fix. Promoting moves the code the repo has now: apply the fix first, or it will have to be drafted again after the move. Promote anyway?`)) return
    setErr(null)
    setBusy(true)
    const brief = `Promote ${name} to the component library. Move it from ${entry.where} into ${to} and export it from there, with whatever it needs that is only its own (types, helpers, constants). In ${file} and every other file that uses it, import it from ${to} instead. Change nothing about how it looks or behaves, and do not rename it. If ${to} already exports something called ${name}, stop and say so instead of overwriting it.`
    p.setDecision("approved", `Promote to the library (${to})`)
    repoApi
      .apply({ project: project.manifest.id, entry: draftKey(entry.id), id: entry.id, title: entry.title, where: entry.where, kind: "brief", brief, note: `Promote ${name} to the library (${to})` })
      .then(p.onAppliedChanged, (e) => setErr(/claude-cli-missing/.test(String((e as Error).message)) ? "Moving a component between files needs the Claude Code CLI, which is not installed. Copy the brief for whoever makes the change." : String((e as Error).message)))
      .finally(() => setBusy(false))
  }
  return (
    <li className="rounded-xl border">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left">
        <span className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full">
          <LibraryBig className="size-3.5" />
        </span>
        <span className="text-[13.5px] font-semibold">Promote to the library</span>
        <span className="text-muted-foreground ml-auto text-[12px]">Not in the library</span>
        <ChevronDown className={cn("text-muted-foreground size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2 border-t px-3 py-3 text-[12.5px]">
          <p className="text-muted-foreground leading-snug">
            {name} is written in <code className="font-mono text-[12px]">{file}</code>, not in the library. Promoting moves it into a library file and imports it from there everywhere it is used, so every screen shares one version.
          </p>
          <p className="leading-snug">
            {uses ? (
              <>
                Used <b>{uses}</b> time{uses === 1 ? "" : "s"} in {usedIn.length} file{usedIn.length === 1 ? "" : "s"}: <span className="text-muted-foreground font-mono text-[12px]">{usedIn.slice(0, 4).map((f) => f.split("/").pop()).join(", ")}{usedIn.length > 4 ? `, +${usedIn.length - 4}` : ""}</span>. {usedIn.length > 1 ? "Those files change with it." : "Only its own file changes, besides the library."}
              </>
            ) : (
              <span className="text-amber-700">The scan finds no use of it. Removing it may be the better decision than promoting it.</span>
            )}
          </p>
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground shrink-0">Into</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} className="h-8 min-w-0 flex-1 rounded-md border bg-transparent px-2 font-mono text-[12px]" aria-label="The library file it moves into">
              {library.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <p className="text-muted-foreground text-xs">
            <span className="mr-1 rounded bg-fuchsia-500/10 px-1 text-[11px] font-semibold text-fuchsia-700">Uses AI</span>
            Claude moves the code on branch canvas/{draftKey(entry.id)}, then the repo&apos;s checks run. Nothing is pushed. Once merged, it arrives on Review as a new library component.
          </p>
          {clash && <p className="text-amber-700">{to.split("/").pop()} already has a component called {name}. Choose another file, or merge the two instead (Shift-click both on the canvas).</p>}
          <Btn primary disabled={busy || p.live || clash} onClick={go} title={p.live ? "This component already has a branch (step 2): merge or discard it first." : undefined}>
            {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <LibraryBig className="size-3.5" />} Promote {name}
          </Btn>
          {err && <p className="text-xs text-red-600">{err}</p>}
        </div>
      )}
    </li>
  )
}

/**
 * For what has no single component file to draft (tokens, the type scale, a screen, a refactor): describe the change,
 * and Claude makes it on a branch like any other fix. Writing it is the approval; it is recorded as the decision's note.
 */
function Instruct(p: Props & { onApplied: () => void }) {
  const { project, entry } = p
  const [text, setText] = useState("")
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const findings = openNow(p)
  if (!open)
    return (
      <button onClick={() => (setOpen(true), setText(findings.length ? `Fix these findings:\n${findings.map((f) => `- ${f.text.replace(/^Accessibility: /, "")}`).join("\n")}` : ""))} className="text-muted-foreground hover:text-foreground mt-2 text-xs underline underline-offset-2">
        Or change it in the repo with written instructions
      </button>
    )
  const go = () => {
    setErr(null)
    p.setDecision("approved", text.trim().split("\n")[0].slice(0, 140))
    repoApi
      .apply({ project: project.manifest.id, entry: draftKey(entry.id), id: entry.id, title: entry.title, where: entry.where, kind: "brief", brief: text.trim() })
      .then(p.onApplied, (e) => setErr(String((e as Error).message)))
  }
  return (
    <div className="mt-2 space-y-2 rounded-lg border p-2.5">
      <label className="block">
        <span className="text-muted-foreground mb-1 block text-xs">What should change in the repo? Claude follows this on branch canvas/{draftKey(entry.id)}; applying it counts as your approval.</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} className="focus-visible:ring-ring w-full resize-y rounded-md border bg-transparent px-2.5 py-2 text-[12.5px] outline-none focus-visible:ring-2" />
      </label>
      <div className="flex gap-2">
        <Btn primary disabled={!text.trim()} onClick={go}>
          <GitBranch className="size-3.5" /> Apply these instructions
        </Btn>
        <Btn onClick={() => setOpen(false)}>Cancel</Btn>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  )
}
