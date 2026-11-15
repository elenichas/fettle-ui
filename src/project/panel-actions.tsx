/**
 * The Actions tab: three ways to fix (Manual edit, Autofix, AI fix), the versions you can step between
 * (undo / redo), and applying an approved fix to the repo. Decisions themselves are made on the canvas.
 */
import { useEffect, useState } from "react"
import { Check, ChevronDown, ClipboardCopy, ExternalLink, GitBranch, LoaderCircle, MousePointerClick, Redo2, Sparkles, Trash2, Undo2, Wand2 } from "lucide-react"
import { draftKey } from "@/projects"
import { cn } from "@/lib/utils"
import { DECISIONS } from "./types"
import type { AutofixPreview } from "./panel-checks"
import { POLICIES } from "./policies"
import { repoApi } from "./draft-api"
import { autofixBlocked, recommendedFix, type Applied, type FixType } from "./review-model"
import { AiTab, Btn, ManualTab, openNow, type AiFixer, type AutofixReport, type FixProps } from "./fix-step"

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
}

const TOOLS: Array<{ id: FixType; label: string; sub: string; icon: typeof Wand2 }> = [
  { id: "manual", label: "Manual edit", sub: "Change colours, sizes and spacing yourself", icon: MousePointerClick },
  { id: "autofix", label: "Autofix", sub: "Rules for hard-coded values, sizes, labels and alt text. Instant, no AI", icon: Wand2 },
  { id: "ai", label: "AI fix", sub: "Claude, for redesigns and anything that needs judgment", icon: Sparkles },
]

export function ActionsTab(p: Props) {
  const { entry, a11y, tab: tool, setTab: setTool, fixer, autofixBusy } = p
  // Start with Autofix when its rules would change something; AI fix for what is left.
  const rec = p.preview?.changes.length && !autofixBlocked(entry) ? "autofix" : recommendedFix(entry, a11y) ? "ai" : null
  const fixable = entry.confidence !== "not-rendered" && import.meta.env.DEV
  const blocked = autofixBlocked(entry)

  return (
    <div className="space-y-6">
      {fixable ? (
        <section>
          <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Fix it on the canvas</h3>
          <div className="grid grid-cols-3 gap-2">
            {TOOLS.map((t) => {
              const busy = (t.id === "autofix" && autofixBusy) || (t.id === "ai" && fixer.busy)
              const on = tool === t.id
              return (
                <button
                  key={t.id}
                  aria-pressed={on}
                  disabled={(t.id === "autofix" && (autofixBusy || !!blocked)) || (t.id === "ai" && fixer.cli === false)}
                  title={t.id === "autofix" && blocked ? `Autofix is off: ${blocked}` : undefined}
                  onClick={() => {
                    setTool(t.id)
                    if (t.id === "autofix") p.runAutofix()
                    if (t.id === "manual") p.setInspect(true)
                    else p.setInspect(false)
                  }}
                  className={cn(
                    "relative flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors disabled:opacity-50",
                    on ? "border-foreground bg-foreground text-background" : "hover:bg-accent",
                  )}
                >
                  {t.id === rec && <span className={cn("absolute top-2 right-2 rounded-full px-1.5 text-[12px] font-semibold", on ? "bg-background/20" : "bg-emerald-500/15 text-emerald-700")}>start here</span>}
                  {busy ? <LoaderCircle className="size-4 animate-spin" /> : <t.icon className="size-4" />}
                  <span className="text-[13px] font-semibold">{t.label}</span>
                  <span className={cn("text-[12px] leading-snug", on ? "opacity-75" : "text-muted-foreground")}>{t.sub}</span>
                </button>
              )
            })}
          </div>

          {blocked ? (
            <p className="text-muted-foreground mt-2 text-xs leading-snug">Autofix is off: {blocked}</p>
          ) : (
            p.preview && tool !== "autofix" && (
              <p className="text-muted-foreground mt-2 text-xs leading-snug">
                {p.preview.changes.length
                  ? `Autofix would make ${p.preview.changes.length} change${p.preview.changes.length > 1 ? "s" : ""} here, following ${[...new Set(p.preview.changes.map((c) => POLICIES.find((x) => x.id === c.policy)?.title).filter(Boolean))].join(", ") || "the policies"}. Run it first; use AI fix for what is left.`
                  : "Autofix's rules have nothing to change here. What is open needs AI fix (or settling)."}
              </p>
            )
          )}
          <div className="mt-3">
            {tool === "manual" && <ManualTab {...p} fixer={fixer} />}
            {tool === "autofix" && <AutofixResult {...p} />}
            {tool === "ai" && <AiTab {...p} />}
          </div>
        </section>
      ) : (
        <p className="text-muted-foreground text-[13px]">This one is not rendered on the canvas, so it cannot be fixed here. Approve or remove it on the canvas.</p>
      )}

      {fixable && <Versions {...p} />}

      <RepoSection {...p} />
    </div>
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
      {!!left?.issues && <p className="mt-2 text-amber-700">Rules cannot fix the rest. Use Manual edit or AI fix.</p>}
      <p className="text-muted-foreground mt-2">Each change follows the project&apos;s fix policies (toolbar › Fix guide). Change a policy and run Autofix again to get the other fix.</p>
    </div>
  )
}

/* ── versions (undo / redo) ── */

type HistoryView = { index: number; versions: Array<{ label: string; at: string; original: boolean }> }

function Versions(p: Props) {
  const { project, entry, onDraftsChanged, hasDraft } = p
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
  if (!h.versions.length && !hasDraft) return null
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Versions</h3>
      <div className="flex items-center gap-2">
        <Btn disabled={h.index <= 0} onClick={() => go({ action: "undo" })} title="Undo the last fix">
          <Undo2 className="size-3.5" /> Undo
        </Btn>
        <Btn disabled={h.index >= h.versions.length - 1} onClick={() => go({ action: "redo" })} title="Redo">
          <Redo2 className="size-3.5" /> Redo
        </Btn>
        {hasDraft && (
          <label className="ml-auto flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={p.showOriginal} onChange={(e) => p.setShowOriginal(e.target.checked)} className="accent-fuchsia-600" />
            Peek at the original
          </label>
        )}
      </div>
      {!!h.versions.length && (
        <ol className="mt-2.5 flex flex-wrap items-center gap-1">
          {h.versions.map((v, i) => (
            <li key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-muted-foreground text-xs">→</span>}
              <button
                onClick={() => go({ action: "goto", to: i })}
                aria-current={i === h.index ? "step" : undefined}
                title={new Date(v.at).toLocaleString()}
                className={cn("rounded-full border px-2 py-0.5 text-[12px]", i === h.index ? "border-foreground bg-foreground text-background" : "hover:bg-accent", i > h.index && "opacity-50")}
              >
                {v.label}
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/* ── apply to the repo ── */

/** What Apply would do for this decision, or why it cannot. */
export function applyPlan(p: Pick<Props, "entry" | "decision" | "hasCode" | "manual" | "status">): { kind: "fix" | "new" | "brief"; brief?: string; label: string; removes?: boolean } | { blocked: string } {
  const { entry, decision, hasCode: hasDraft, manual, status } = p
  const d = decision?.status
  if (manual.length) return { blocked: "Your manual edits are not in the fix's code yet. Write them into the code (Manual edit), then apply." }
  if (d === "deprecate" && entry.proposal) return { blocked: "A dropped proposal was never in the repo: there is nothing to apply." }
  if (d === "deprecate")
    return { kind: "brief", label: "Remove it in the repo", removes: true, brief: `Remove ${entry.title}${entry.where ? ` (${entry.where})` : ""} and every use of it. Where it is used, replace it with what the reviewer says, or remove the use when the screen works without it.${decision?.note ? `\nReviewer: ${decision.note}` : ""}` }
  if ((d === "merge" || d === "variant") && !hasDraft)
    return { kind: "brief", label: d === "merge" ? "Merge it in the repo" : "Make it a variant in the repo", brief: `${entry.title}${entry.where ? ` (${entry.where})` : ""}: ${decision?.note || (d === "merge" ? "merge into the canonical component" : "keep as a named variant of the canonical component")}. Update every use.` }
  if (status === "fix-drafted" && d) return { blocked: "The fix changed after you approved it. Look at it again and press Approve fix above the component: only an approved version is applied." }
  if (!d || !["apply-fix", "approved", "merge", "variant"].includes(d)) return { blocked: status === "fix-drafted" ? "Approve the fix first: press Approve fix above the component." : status === "needs-fix" || status === "regressed" ? "Fix it first, above: Autofix or AI fix drafts a fix. Approve the fix above the component, and it can be applied here." : "Nothing to apply yet: approve it (Approve above the component) and it can be applied here." }
  if (!hasDraft)
    return entry.proposal
      ? { blocked: "There is no code yet. Draft it with AI fix above, then apply." }
      : // approved as it was, and then a check found something (a merge broke it, or a new check): that approval is not the end
        status === "needs-fix" || status === "regressed"
        ? { blocked: status === "regressed" ? "This was approved, then a merge broke it. Fix it again above (Autofix or AI fix) and approve the fix." : "This was approved as it is, but its checks now find something open. Fix it above (Autofix or AI fix), or settle what is not real in Checks." }
        : { blocked: "Approved as it is: nothing in the repo needs to change." }
  return entry.proposal || !entry.where ? { kind: "new", label: "Add it to the library" } : { kind: "fix", label: "Apply the fix" }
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
  // a page project's fix is its files: merged as they are, no AI port
  const direct = project.config.kind === "page" && ("blocked" in plan || plan.kind === "fix")
  const findings = openNow(p)
  const brief = `Apply the canvas decision for ${entry.title}${entry.where ? ` (${entry.where})` : ""} in ${repo}: ${DECISIONS.find((d) => d.id === decision?.status)?.label ?? "review"}.${decision?.note ? ` ${decision.note}` : ""}${p.hasDraft ? ` The approved version is in motioncn/src/projects/${project.manifest.id}/drafts/${key}.tsx.` : ""}\n${findings.map((f) => `- ${f.text}`).join("\n")}`
  const apply = async () => {
    if ("blocked" in plan) return
    setErr(null)
    setBusy(true)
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
      <h3 className="mb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Apply to the repo</h3>
      <p className="text-muted-foreground mb-2 text-xs">
        {direct
          ? <>The fix&apos;s edits to the app&apos;s files are merged into a local branch of {repo} as they are (no AI), then the canvas runs the repo&apos;s checks. Nothing is pushed.</>
          : <><span className="mr-1 rounded bg-fuchsia-500/10 px-1 text-[11px] font-semibold text-fuchsia-700">Uses AI</span>Claude (through Claude Code on this machine, with your Claude account) writes the change into the code on a local branch of {repo}, then the canvas runs the repo&apos;s checks; if they fail, Claude gets one go at fixing them. Nothing is pushed. Each call is listed under AI activity.</>}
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
            <p className="text-muted-foreground mt-1.5 text-xs">{project.config.kind === "page" && applied.kind === "fix" ? "Merging the fix into the branch in its own worktree" : "Claude is editing the branch in its own worktree"}, then the repo&apos;s checks run. Your clone and main are not touched. This takes a few minutes.</p>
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
                  <p className="mt-2 text-xs font-medium">To finish: push the branch, open a pull request and merge it. The canvas sees the merge on main by itself, rescans, and marks it verified.</p>
                  <pre className="bg-muted mt-1.5 overflow-x-auto rounded-md p-2 font-mono text-[12px] leading-relaxed">{`cd ${applied.worktree}\ngit push -u origin ${applied.branch}\ngh pr create --fill`}</pre>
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
          {!(newRound && !decision?.status) && <p className="bg-muted/60 rounded-lg p-2.5 text-[12.5px]">{plan.blocked}</p>}
          {!p.hasCode && !p.manual.length && <Instruct {...p} onApplied={onAppliedChanged} />}
        </>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Btn primary disabled={busy} onClick={apply}>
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
