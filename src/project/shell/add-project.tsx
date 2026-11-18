/**
 * Add a project from a repo link. The dev server runs onboarding (scripts/onboard/onboard.mjs): clone, detect the
 * stack, install, write the canvas setup, scan, then AI-written sample content and flows, each self-checked.
 * This shows its steps as they happen and, at the end, what it set up and what is left to decide.
 */
import { useEffect, useState } from "react"
import { Check, CircleAlert, LoaderCircle, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { projectPath } from "./routes"
import { storageKey } from "@/lib/storage"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

type Step = { name: string; state: "running" | "done" | "failed"; detail?: string }
type Status = { id: string; state: "running" | "done" | "failed" | "choose"; steps: Step[]; notes: string[]; log: string[]; summary?: string[]; error?: string; apps?: Array<{ dir: string; name: string; kind: string }> }

/** The project being added, so closing the panel or reloading the page does not lose track of it. */
const JOB = storageKey("onboarding")
const remembered = () => {
  try {
    return JSON.parse(localStorage.getItem(JOB) ?? "null") as { id: string; url: string } | null
  } catch {
    return null
  }
}

/** Without onClose (the empty state, where there is nothing to go back to) it has no close button. */
export function AddProject({ onClose }: { onClose?: () => void }) {
  const [url, setUrl] = useState(() => remembered()?.url ?? "")
  const [id, setId] = useState<string | null>(() => remembered()?.id ?? null)
  const [st, setSt] = useState<Status | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  /** The dev server has not answered for a while (it may be restarting). */
  const [unreachable, setUnreachable] = useState(false)
  /** Whether Claude Code is on this machine (null: not known yet), and whether to use it for this project. */
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null)
  const [useAi, setUseAi] = useState(true)
  useEffect(() => {
    fetch("/__canvas/ai").then((r) => r.json()).then((d: { available: boolean }) => setAiAvailable(d.available), () => setAiAvailable(false))
  }, [])

  // an onboarding started somewhere else (the terminal, another tab, another person): show it instead of an empty form
  useEffect(() => {
    if (id) return
    fetch("/__canvas/onboard")
      .then((r) => (r.ok ? (r.json() as Promise<Array<{ id: string; state: string; source?: string }>>) : []))
      .then((all) => {
        const running = all.find((x) => x.state === "running")
        if (running) (setId(running.id), setUrl(running.source ?? ""))
      })
      .catch(() => {})
  }, [id])

  useEffect(() => {
    if (!id) return
    let stop = false
    let misses = 0
    const poll = async () => {
      // Three answers mean three things. The job: show it. "No such job" (null from a server that answered): it is
      // gone (records cleared, another server), so start again, keeping the link. No answer: the dev server restarts
      // once while a project is added, so keep asking, and say so (with a way out) if it stays away.
      const s: Status | null | "unreachable" = await fetch(`/__canvas/onboard?id=${encodeURIComponent(id)}`)
        .then((r) => (r.ok ? r.json() : "unreachable"), () => "unreachable")
        .catch(() => "unreachable")
      if (stop) return
      if (s === null) {
        localStorage.removeItem(JOB)
        setId(null)
        setSt(null)
        setUnreachable(false)
        return setErr("The dev server no longer knows that project's setup (it was restarted with other state, or its records were cleared). Start again: the link is still here.")
      }
      if (s === "unreachable") {
        if (++misses === 8) setUnreachable(true)
        return void setTimeout(poll, 1500)
      }
      misses = 0
      setUnreachable(false)
      setSt(s)
      setErr(null)
      if (s.state === "running") setTimeout(poll, 1500)
      else localStorage.removeItem(JOB)
    }
    void poll()
    return () => void (stop = true)
  }, [id])

  const start = async (app?: string) => {
    if (starting) return
    setErr(null)
    setStarting(true)
    try {
      const r = await fetch("/__canvas/onboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, app, ai: !!aiAvailable && useAi }) })
      const d = await r.json().catch(() => ({ error: `The dev server answered ${r.status}.` }))
      if (!r.ok) return setErr(d.error ?? "Could not start.")
      setSt(null)
      setId(d.id)
      try {
        localStorage.setItem(JOB, JSON.stringify({ id: d.id, url }))
      } catch {
        /* private mode: the panel just will not remember */
      }
    } catch {
      setErr("Could not reach the dev server, so nothing was started. Check it is running, then try again.")
    } finally {
      setStarting(false)
    }
  }
  const reset = () => {
    localStorage.removeItem(JOB)
    setId(null)
    setSt(null)
    setErr(null)
    setUnreachable(false)
  }

  return (
    <div className="bg-muted/60 mx-2 rounded-lg p-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <p className="leading-snug">Paste a repo link. The canvas clones it, works out its stack, writes its setup, and checks every frame renders.</p>
        {onClose && (
          <Button variant="quiet" size="xs" onClick={onClose} aria-label="Close" className="-m-1">
            <X className="size-3.5" />
          </Button>
        )}
      </div>
      {!id && (
        <form onSubmit={(e) => (e.preventDefault(), void start())} className="mt-2 flex flex-col gap-1.5">
          <label htmlFor="repo-link" className="sr-only">Repo link</label>
          <Input id="repo-link" value={url} onChange={(e) => setUrl(e.target.value)} disabled={starting} placeholder="https://github.com/owner/repo" className="w-full min-w-0 px-2 py-1.5 font-mono text-xs" />
          <AiChoice available={aiAvailable} on={useAi} set={setUseAi} />
          <Button size="sm" disabled={!url.trim() || starting} className="gap-1">
            {starting && <LoaderCircle className="size-3 animate-spin" />} {starting ? "Starting…" : err ? "Try again" : "Add"}
          </Button>
        </form>
      )}
      <div aria-live="polite">
        {err && <p className="mt-2 text-danger">{err}</p>}
        {unreachable && id && (
          <div className="mt-2 text-danger">
            <p>The dev server is not answering. It may be restarting; this keeps checking, and picks the setup up again when it is back.</p>
            <Button variant="outline" size="compact" onClick={reset} className="mt-1.5">
              Stop waiting and start again
            </Button>
          </div>
        )}
      </div>
      {st && (
        <div className="mt-3 space-y-2">
          <OnboardSteps steps={st.steps} />
          {st.state === "running" && st.log.length > 0 && <p className="text-muted-foreground truncate font-mono text-xs">{st.log[st.log.length - 1]}</p>}
          {st.state === "failed" && (
            <div className="text-danger">
              <p>{st.error}</p>
              <Button variant="link" size="inline" onClick={reset} className="mt-1">Start again</Button>
            </div>
          )}
          {st.state === "choose" && (
            <div className="bg-background rounded-md border p-2">
              <p className="mb-1.5 font-medium">This repo holds {st.apps?.length} apps. Which one should the canvas show?</p>
              <ul className="space-y-1">
                {st.apps?.map((a) => (
                  <li key={a.dir}>
                    <button onClick={() => void start(a.dir)} className="hover:bg-accent flex w-full items-baseline gap-2 rounded-md border px-2 py-1 text-left">
                      <span className="font-mono text-xs">{a.dir}</span>
                      <span className="text-muted-foreground ml-auto text-xs">{a.kind}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground mt-1.5 text-xs">Add another later the same way: each app is a project of its own.</p>
            </div>
          )}
          {st.state === "done" && (
            <div className="bg-background rounded-md border p-2">
              <ul className="space-y-1 leading-snug">
                {(st.summary ?? []).map((l, i) => (
                  <li key={i} className={i === 0 ? "font-medium" : "text-muted-foreground"}>{l}</li>
                ))}
              </ul>
              <a href={projectPath(st.id)} className="bg-primary text-primary-foreground mt-2 inline-flex rounded-md px-2.5 py-1 font-medium">Open its canvas</a>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Whether onboarding uses AI, said before it runs: what it adds, what the code does without it, and that it runs
 * through Claude Code on this machine (the account it is signed in to).
 */
function AiChoice({ available, on, set }: { available: boolean | null; on: boolean; set: (v: boolean) => void }) {
  if (available === null) return null
  if (!available)
    return (
      <p className="text-muted-foreground text-xs leading-snug">
        No AI: Claude Code is not installed here. Sample content and flows between pages come from the code. Install Claude Code to have AI write richer samples and user flows.
      </p>
    )
  return (
    <label className="flex items-start gap-1.5 text-xs leading-snug">
      <Checkbox checked={on} onCheckedChange={(c) => set(c === true)} className="mt-0.5" />
      <span>
        <span className="font-medium">Use AI for sample content and user flows</span>
        <span className="text-muted-foreground block">
          {on
            ? "Claude Code on this machine (your Claude account) reads the repo and writes them; each AI step is marked, and logged under AI activity."
            : "Without AI: samples and flows between pages come from the code. You can add AI later."}
        </span>
      </span>
    </label>
  )
}

/** A failed step's raw output (git, npm, the network) in plain words, when it is one we know; its output stays behind "What it said". */
function plainFailure(detail: string): string | null {
  if (/repository not found|not found.*\.git|404/i.test(detail)) return "GitHub says this repo does not exist, or it is private. Check the link; for a private repo, sign in first (gh auth login)."
  if (/authentication failed|could not read username|permission denied \(publickey\)|terminal prompts disabled/i.test(detail)) return "The repo needs a sign-in this machine does not have. Sign in (gh auth login), then try again."
  if (/could not resolve host|unable to access|failed to connect|network is unreachable|ETIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN/i.test(detail)) return "Could not reach the internet (or GitHub, or the package registry). Check the connection, then try again."
  if (/ENOSPC|no space left/i.test(detail)) return "The disk is full. Free some space, then try again."
  if (/ERESOLVE|peer dep|unable to resolve dependency tree/i.test(detail)) return "Its packages could not be installed as they are declared (conflicting versions)."
  return null
}

/** What each onboarding step does, in plain words, said under the step while it runs. */
const STEP_HINTS: Record<string, string> = {
  "Get the code": "Cloning the repo, or using the folder you gave.",
  "Work out the stack": "Reading its framework, styling, theme and checks.",
  "Install what it needs": "Installing its packages, so its components can render here.",
  "Write the canvas setup": "Writing the project's canvas files: its components, screens and theme.",
  "Scan it": "Reading every component and class it uses, for the audit.",
  "Load it on the canvas": "Restarting the canvas so it can load the repo's code. This page reloads once now; the progress comes back.",
  "Write sample content (AI)": "Claude writes sample content, so each component shows its states.",
  "Check every component renders": "Opening every component and screen in a hidden browser, to make sure each one renders.",
  "Repair what did not render (AI)": "Claude fixes the samples that did not render.",
  "Trace the user flows (AI)": "Claude follows the links in the code to map the user flows.",
  "Drive every flow screen": "Pressing through every flow at desktop and phone width, to check each screen can be reached.",
  "Repair flow steps that failed (AI)": "Claude fixes the flow steps that could not be pressed.",
}

/** Onboarding's steps as they happen: done, running (with what it is doing) or failed. */
export function OnboardSteps({ steps }: { steps: Step[] }) {
  return (
    <ol className="space-y-1">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-1.5">
          {s.state === "running" ? <LoaderCircle className="mt-px size-3.5 shrink-0 animate-spin text-info" /> : s.state === "done" ? <Check className="mt-px size-3.5 shrink-0 text-success" /> : <CircleAlert className="mt-px size-3.5 shrink-0 text-danger" />}
          <span>
            <span className="font-medium">{s.name.replace(/ \(AI\)$/, "")}</span>
            {/ \(AI\)$/.test(s.name) && <Badge variant="brand" className="ml-1 text-2xs" title="This step uses AI: Claude Code on this machine">AI</Badge>}
            {s.detail && s.state === "failed" && plainFailure(s.detail) ? (
              <span className="block text-xs leading-snug text-danger">
                {plainFailure(s.detail)}
                <Collapsible className="text-muted-foreground mt-0.5">
                  <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left cursor-pointer">What it said</CollapsibleTrigger><CollapsibleContent>
                  <code className="block font-mono text-xs break-all">{s.detail.slice(0, 600)}</code>
                </CollapsibleContent></Collapsible>
              </span>
            ) : (
              s.detail && <span className={cn("block text-xs leading-snug", s.state === "failed" ? "text-danger" : "text-muted-foreground")}>{s.detail.slice(0, 220)}</span>
            )}
            {s.state === "running" && STEP_HINTS[s.name] && <span className="text-muted-foreground block text-xs leading-snug">{STEP_HINTS[s.name]}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}
