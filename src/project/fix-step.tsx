/**
 * The fix tools used by the Actions tab: the Autofix report and AI fix (Claude, re-checked by the canvas). Both change
 * the component on the canvas, never the repo. Changing it yourself is the Editor (editor-panel.tsx), a tool of its own.
 */
import { useEffect, useRef, useState } from "react"
import { ChevronDown, LoaderCircle, Sparkles, Wand2 } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Decision, Entry } from "./types"
import type { FrameA11y } from "./project-frame"
import type { DecisionRecord } from "./decisions"
import { autofix, type AutofixJob } from "./draft-api"
import { needsRedesign, openFindings, type FixType, type Status } from "./review-model"
import type { ManualEdit } from "./manual"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

export const MAX_ATTEMPTS = 3

export type FixProps = {
  project: Project
  entry: Entry
  status: Status
  a11y?: FrameA11y
  hasDraft: boolean
  decision?: DecisionRecord
  setDecision: (status: Decision | null, note?: string) => void
  onDraftsChanged: () => void
  manual: ManualEdit[]
  setManual: (edits: ManualEdit[]) => void
  tab: FixType | null
  setTab: (t: FixType | null) => void
}

export const Btn = ({ primary, danger, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; danger?: boolean }) => (
  <Button variant="ghost" size="sm"
    {...props}
    className={cn(
      "gap-1.5 px-2.5 text-ui",
      primary ? "bg-primary text-primary-foreground hover:bg-primary/90" : danger ? "text-destructive hover:bg-destructive/10" : "hover:bg-accent border",
      className,
    )}
  />
)

/* ───────────────────────── AI fix with the canvas re-check ───────────────────────── */

type Phase = "idle" | "running" | "checking" | "passed" | "failed" | "error" | "unchecked"
export type AiFixer = ReturnType<typeof useAiFixer>

/**
 * Claude writes the draft; then the canvas judges it: once the fix frame has been re-scanned at every width,
 * anything still failing goes back to Claude, up to MAX_ATTEMPTS. Claude's own word is never the check.
 */
export function useAiFixer(p: Pick<FixProps, "project" | "entry" | "a11y" | "hasDraft" | "onDraftsChanged">) {
  const { project, entry, a11y, onDraftsChanged } = p
  const key = draftKey(entry.id)
  const [cli, setCli] = useState<boolean | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [attempt, setAttempt] = useState(0)
  const [log, setLog] = useState<string[]>([])
  const doneAt = useRef(0)
  const brief = useRef<{ instruction?: string; options?: boolean }>({})

  useEffect(() => {
    setPhase("idle")
    setAttempt(0)
    setLog([])
    autofix.status(project.manifest.id, key).then(
      (s) => {
        setCli(s.cli)
        if (s.job?.state === "running") (setPhase("running"), setAttempt(1), setLog([`Claude has been working on this since ${new Date(s.job.startedAt).toLocaleTimeString()}.`]))
        // the last run ended badly (stopped by a restart, or failed): say so rather than looking idle
        else if (s.job?.state === "error") (setPhase("error"), setLog([`Last AI fix: ${s.job.error ?? "failed"}`]))
      },
      () => setCli(false),
    )
  }, [project.manifest.id, key])

  const start = async (n: number, findings: string[]) => {
    setAttempt(n)
    setPhase("running")
    try {
      await autofix.start({ project: project.manifest.id, entry: key, title: entry.title, where: entry.where, findings: findings.slice(0, 40), ...brief.current, attempt: n, proposal: entry.proposal ? entry.id : undefined })
    } catch (e) {
      const msg = String((e as Error).message)
      if (msg.includes("claude-cli-missing")) setCli(false)
      setPhase("error")
      setLog((l) => [...l, msg])
    }
  }

  useEffect(() => {
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string; job: AutofixJob }) => {
      if (d.project !== project.manifest.id || d.entry !== key || d.job.state === "running") return
      if (d.job.state === "error") {
        setPhase("error")
        setLog((l) => [...l, d.job.error ?? "Failed"])
        return
      }
      setLog((l) => [...l, `Claude, attempt ${attempt || 1}: ${d.job.summary ?? "done"}`])
      doneAt.current = Date.now()
      setPhase("checking")
      onDraftsChanged()
    }
    hot?.on("canvas:autofix", on)
    return () => hot?.off("canvas:autofix", on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.manifest.id, key, attempt])

  // If the fix frame never reports (it failed to render, or the machine is busy), say so instead of waiting forever.
  useEffect(() => {
    if (phase !== "checking") return
    const t = setTimeout(() => {
      setPhase("unchecked")
      setLog((l) => [...l, "The canvas did not get a re-check of the fix within 90 seconds: its preview may not render. Look at the fix on the canvas; the Checks tab updates when a result arrives."])
    }, 90_000)
    return () => clearTimeout(t)
  }, [phase])
  useEffect(() => {
    if (phase !== "checking") return
    const r = a11y?.draft
    if (!r?.at || r.at < doneAt.current + 1500) return
    const failing = r.findings.filter((f) => f.level === "fail").map((f) => `Accessibility: ${f.check} ${f.value} on ${f.what}`)
    const unique = [...new Set(failing)]
    if (!unique.length) {
      setPhase("passed")
      setLog((l) => [...l, "Canvas re-check: the fix passes the live checks."])
    } else if (attempt < MAX_ATTEMPTS) {
      setLog((l) => [...l, `Canvas re-check: ${unique.length} still failing. Sending back to Claude.`])
      start(attempt + 1, unique)
    } else {
      setPhase("failed")
      setLog((l) => [...l, `Canvas re-check: ${unique.length} still failing after ${MAX_ATTEMPTS} attempts. Needs you.`])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, a11y?.draft?.at])

  const run = (instruction?: string, options?: boolean) => {
    brief.current = { instruction: instruction?.trim() || undefined, options }
    setLog([])
    start(1, openNow(p).map((n) => n.text))
  }
  return { cli, phase, attempt, log, run, busy: phase === "running" || phase === "checking" }
}

/** What is open on the version on screen: the fix when there is one (plus the review's notes), else the original. */
export function openNow(p: Pick<FixProps, "entry" | "a11y" | "hasDraft">) {
  const review = (p.entry.findings ?? []).filter((n) => n.level !== "info")
  const live = openFindings({ entry: { ...p.entry, findings: [] }, result: p.hasDraft ? (p.a11y?.draft ?? p.a11y?.current) : p.a11y?.current })
  const seen = new Set<string>()
  return [...review, ...live].filter((n) => (seen.has(n.text) ? false : (seen.add(n.text), true)))
}

/* ───────────────────────── step 2 ───────────────────────── */

/* ── autofix ── */

export type AutofixReport = { created: boolean; changes: Array<{ rule: string; detail: string; policy?: string }>; /** raw palette colours the rules left: hues the theme has no token for */ left?: string[] }

export function AutofixTab(p: FixProps & { runAutofix: () => void; autofixBusy: boolean; autofixReport: AutofixReport | null; autofixError: string | null }) {
  const { autofixReport: r, autofixBusy, autofixError } = p
  const left = p.a11y?.draft
  const byRule = r ? [...new Set(r.changes.map((c) => c.rule))].map((rule) => ({ rule, items: r.changes.filter((c) => c.rule === rule) })) : []
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Btn primary disabled={autofixBusy || !p.entry.where} onClick={p.runAutofix}>
          {autofixBusy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} {p.hasDraft ? "Run autofix on the draft" : "Run autofix"}
        </Btn>
        <span className="text-muted-foreground text-xs">{p.entry.where ? "Instant. No AI." : "Needs a source file to work on."}</span>
      </div>
      {autofixError && <p className="text-xs text-danger">{autofixError}</p>}
      {r && (
        <div className="rounded-lg border p-3 text-xs">
          <div className="mb-2 font-medium">{r.changes.length ? `${r.changes.length} change${r.changes.length > 1 ? "s" : ""}${r.created ? " (draft created from the source)" : ""}` : "Nothing left that the rules can fix."}</div>
          {byRule.map((g) => (
            <Collapsible key={g.rule} className="group mb-1.5">
              <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left flex cursor-pointer items-center gap-1.5 font-medium">
                <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" /> {g.rule} <span className="text-muted-foreground font-normal">{g.items.length}</span>
              </CollapsibleTrigger><CollapsibleContent>
              <ul className="text-muted-foreground mt-1 space-y-0.5 pl-5">
                {g.items.map((c, i) => (
                  <li key={i}>{c.detail}</li>
                ))}
              </ul>
            </CollapsibleContent></Collapsible>
          ))}
          {left && (
            <p className={cn("mt-2 font-medium", left.issues ? "text-warning" : "text-success")}>
              {left.issues ? `Still ${left.issues} accessibility issue${left.issues > 1 ? "s" : ""} after the rules: finish with Manual or AI fix.` : "The fix now passes the live checks."}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/* ── AI ── */

export function AiTab(p: FixProps & { fixer: AiFixer }) {
  const { fixer, entry, a11y, manual } = p
  const redesign = needsRedesign(entry, a11y)
  const [instruction, setInstruction] = useState("")
  useEffect(() => {
    setInstruction(redesign ? "Rebuild it with the library components and tokens, keeping its purpose and props." : "")
  }, [entry.id, redesign])
  const count = openNow(p).length
  if (fixer.cli === false)
    return (
      <div className="bg-muted/60 rounded-lg p-3 text-xs leading-relaxed">
        <p className="font-medium">Claude Code is not signed in on this Mac</p>
        <p className="text-muted-foreground mt-1">
          Run <code className="font-mono">claude</code> in a terminal once and sign in.
        </p>
      </div>
    )
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="text-muted-foreground mb-1 block text-xs">What should Claude do? Optional: the findings are always sent.</span>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={3}
          placeholder="e.g. Add loading and error states. Match the Card component. Keep the photo."
          className="focus-visible:ring-ring w-full resize-y rounded-md border bg-transparent px-2.5 py-2 text-ui outline-none focus-visible:ring-2"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Btn primary disabled={fixer.busy} onClick={() => fixer.run(instruction)} className="bg-primary text-primary-foreground hover:bg-primary">
          {fixer.busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} {p.hasDraft ? "Improve with AI" : "AI fix"}
        </Btn>
        <span className="text-muted-foreground text-xs">
          {count} finding{count === 1 ? "" : "s"}
          {manual.length ? ` · keeps your ${manual.length} manual edit${manual.length > 1 ? "s" : ""}` : ""} · re-checked, up to {MAX_ATTEMPTS} attempts
        </span>
      </div>
      <FixerLog fixer={fixer} />
    </div>
  )
}

/** What the AI fix is doing (and did), shown wherever it was started. */
export function FixerLog({ fixer }: { fixer: AiFixer }) {
  return (
    <>
      {(!!fixer.log.length || fixer.busy) && (
        <ol className="bg-muted/40 space-y-1 rounded-lg p-2.5 text-xs leading-snug">
          {fixer.log.map((l, i) => (
            <li key={i} className="flex gap-1.5">
              <span className="text-muted-foreground tabular-nums">{i + 1}.</span>
              <span>{l}</span>
            </li>
          ))}
          {fixer.busy && (
            <li className="flex items-center gap-1.5 text-primary">
              <LoaderCircle className="size-3 animate-spin" /> {fixer.phase === "running" ? `Claude, attempt ${fixer.attempt}…` : "Waiting for the canvas to re-scan the draft…"}
            </li>
          )}
        </ol>
      )}
    </>
  )
}

