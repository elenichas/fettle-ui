import { cn } from "@/lib/utils"
import { useEffect, useRef, useState } from "react"
import { Bot, Check, ClipboardCopy, Download, LoaderCircle } from "lucide-react"
import type { Project } from "@/projects"
import { buildAgentExport } from "./agent-export"
import { screenGraph } from "./map"
import type { Audit } from "./audit-data"
import { useStoreStatus, type StoreProblem } from "./store"

/**
 * Export for agents: writes the audit as files (exports/<id>/agent/ is always the latest; each export is also kept as
 * its own version) and says where. Any version downloads as one .tar.gz, to hand to someone without the repo.
 */
export function ExportForAgents({ project, audit }: { project: Project; audit: Audit }) {
  /** What one export held, kept with it: the confirmation describes the files written, not the audit as it is now. */
  type Snapshot = { issues: number; open: number; checked: number; total: number; at: string; unsaved: boolean }
  const [state, setState] = useState<{ busy?: boolean; dir?: string; count?: number; version?: string; versions?: string[]; error?: string; unsaved?: StoreProblem[]; snapshot?: Snapshot } | null>(null)
  const store = useStoreStatus()
  const storeRef = useRef(store)
  storeRef.current = store
  const [copied, setCopied] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!state || state.busy) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setState(null)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [state])
  /**
   * The export is a record others act on: it is made from saved state. Saves still travelling are waited for; if one
   * failed (or saved state could not be read), you choose: fix that first, or export this browser's view, marked so.
   */
  const run = async (anyway = false) => {
    setState({ busy: true })
    for (const until = Date.now() + 10_000; storeRef.current.saving > 0 && Date.now() < until; ) await new Promise((r) => setTimeout(r, 200))
    const problems = storeRef.current.problems
    if ((problems.length || storeRef.current.saving) && !anyway) return setState({ unsaved: problems })
    try {
      const exportedAt = new Date().toISOString()
      const snapshot: Snapshot = { issues: audit.issues.length, open: audit.issues.filter((x) => x.status === "open").length, checked: audit.live.checked, total: audit.live.total, at: exportedAt, unsaved: anyway }
      const files = buildAgentExport({
        unsaved: anyway ? problems.map((p) => p.error) : undefined,
        unmatched: audit.unmatchedTriage,
        families: audit.families,
        project,
        issues: audit.issues,
        patterns: audit.patterns,
        graph: project.flows.length ? screenGraph(project) : undefined,
        decisions: audit.decisions,
        triage: audit.triage,
        live: audit.live,
        exportedAt,
      })
      const r = await fetch(`/__canvas/export?project=${encodeURIComponent(project.manifest.id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ files }) })
      const d = (await r.json().catch(() => ({ error: `The dev server answered ${r.status}.` }))) as { dir?: string; count?: number; version?: string; versions?: string[]; error?: string }
      setState(r.ok ? { dir: d.dir, count: d.count, version: d.version, versions: d.versions, snapshot } : { error: plainExportError(d.error) })
    } catch {
      setState({ error: "Could not reach the canvas's dev server, so nothing was exported. Check that it is running, then try again." })
    }
  }
  const open = audit.issues.filter((x) => x.status === "open").length
  const download = (v: string) => `/__canvas/export?project=${encodeURIComponent(project.manifest.id)}&version=${encodeURIComponent(v)}`
  /** "2026-11-14T19-02-11-123Z" → the local date and time it was made. */
  const when = (v: string) => new Date(v.replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, "T$1:$2:$3.$4Z")).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
  return (
    <div ref={ref} className="relative">
      <button onClick={() => void run()} disabled={state?.busy} className={cn("flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium disabled:opacity-50", open ? "bg-primary text-primary-foreground" : "hover:bg-accent border")} title="Write every issue as files an agent can triage and file from, with what was checked (also when there are none)">
        {state?.busy ? <LoaderCircle className="size-4 animate-spin" /> : <Bot className="size-4" />} Export for agents
      </button>
      {state && !state.busy && (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 z-20 mt-2 w-[min(24rem,calc(100vw-24px))] whitespace-normal rounded-xl border p-3 text-sm shadow-lg" role="status">
          {state.unsaved ? (
            <div>
              <p className="font-medium">Some review changes are not saved</p>
              <ul className="text-muted-foreground mt-1 list-disc space-y-0.5 pl-4 text-xs leading-snug">
                {state.unsaved.length ? state.unsaved.map((p) => <li key={`${p.id}/${p.kind}`}>{p.error}</li>) : <li>A save is still in progress.</li>}
              </ul>
              <p className="text-muted-foreground mt-2 text-xs leading-snug">An export is what others act on, so it is made from what the project has saved. Retry the save (bottom of the screen), or export what this browser shows, marked as not saved.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {state.unsaved.map((p) => (
                  <button key={`${p.id}/${p.kind}`} onClick={() => (p.retry(), setState(null))} className="bg-primary text-primary-foreground h-8 rounded-md px-2.5 text-[13px] font-medium">
                    {state.unsaved!.length > 1 ? `Retry saving ${p.key}` : "Retry saving"}
                  </button>
                ))}
                <button onClick={() => void run(true)} className="hover:bg-accent h-8 rounded-md border px-2.5 text-[13px] font-medium">
                  Export anyway, marked unsaved
                </button>
              </div>
            </div>
          ) : state.error ? (
            <p className="text-red-700">{state.error}</p>
          ) : (
            <>
              {(() => {
                const snap = state.snapshot!
                const changed = snap.issues !== audit.issues.length || snap.open !== open || snap.checked !== audit.live.checked
                return (
                  <>
                    <p className="font-medium">
                      Exported {snap.open} open issue{snap.open === 1 ? "" : "s"}{snap.issues !== snap.open ? ` of ${snap.issues}` : ""} ({state.count} files){snap.unsaved ? ", marked unsaved" : ""}
                    </p>
                    <p className="text-muted-foreground mt-1 text-xs leading-snug">
                      Made {new Date(snap.at).toLocaleTimeString(undefined, { timeStyle: "short" })}. {snap.checked < snap.total ? `Live checks were included for ${snap.checked} of ${snap.total} components. ` : ""}Point an agent at llms.txt in:
                    </p>
                    {changed && (
                      <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs leading-snug text-amber-950" role="status">
                        Newer results arrived since: the Audit now has {open} open issue{open === 1 ? "" : "s"}
                        {audit.live.checked !== snap.checked ? ` and live checks for ${audit.live.checked} of ${audit.live.total} components` : ""}. This export does not include them.
                        <button onClick={() => void run()} className="mt-1.5 block rounded-md border border-amber-300 bg-white px-2 py-1 font-medium hover:bg-amber-100">
                          Export again
                        </button>
                      </div>
                    )}
                  </>
                )
              })()}
              <div className="bg-muted mt-2 flex items-center gap-2 rounded-md px-2 py-1.5">
                <code className="min-w-0 flex-1 truncate text-[12px]" title={state.dir}>{state.dir}</code>
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(state.dir ?? "")
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                  }}
                  className="hover:bg-background flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-[12px] font-medium"
                >
                  {copied ? <Check className="size-3.5" /> : <ClipboardCopy className="size-3.5" />} {copied ? "Copied" : "Copy"}
                </button>
              </div>
              {state.version && (
                <a href={download(state.version)} download className="hover:bg-accent mt-2 flex h-8 items-center justify-center gap-1.5 rounded-md border text-[13px] font-medium">
                  <Download className="size-3.5" /> Download this export (.tar.gz)
                </a>
              )}
              {(state.versions?.length ?? 0) > 1 && (
                <details className="mt-2 text-xs">
                  <summary className="text-muted-foreground hover:text-foreground cursor-pointer">Earlier exports ({state.versions!.length - 1})</summary>
                  <ul className="mt-1 space-y-0.5">
                    {state.versions!.filter((v) => v !== state.version).map((v) => (
                      <li key={v}>
                        <a href={download(v)} download className="flex items-center gap-1.5 rounded px-1 py-0.5 hover:underline">
                          <Download className="size-3" /> {when(v)}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** What went wrong with an export, for the person who pressed it. */
function plainExportError(error?: string) {
  if (!error) return "The export failed. Nothing was written."
  if (/refused path/.test(error)) return `One of the export's files has a name the dev server refuses, so nothing was written (${error.replace(/^refused path: /, "")}). This is a bug in the export: please report it.`
  if (/too many files|too large/.test(error)) return `The export is too big to write (${error}). Narrow the Audit's filters, or export fewer issues.`
  return `The export failed, and nothing was written: ${error}`
}
