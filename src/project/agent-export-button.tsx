import { cn } from "@/lib/utils"
import { useEffect, useRef, useState } from "react"
import { Bot, Check, ClipboardCopy, LoaderCircle } from "lucide-react"
import type { Project } from "@/projects"
import { buildAgentExport } from "./agent-export"
import { screenGraph } from "./map"
import type { Audit } from "./audit-data"

/** Export for agents: writes the audit as files under exports/<id>/agent/ and says where. */
export function ExportForAgents({ project, audit }: { project: Project; audit: Audit }) {
  const [state, setState] = useState<{ busy?: boolean; dir?: string; count?: number; error?: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!state || state.busy) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setState(null)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [state])
  const run = async () => {
    setState({ busy: true })
    try {
      const files = buildAgentExport({
        project,
        issues: audit.issues,
        patterns: audit.patterns,
        graph: project.flows.length ? screenGraph(project) : undefined,
        decisions: audit.decisions,
        triage: audit.triage,
        live: audit.live,
        exportedAt: new Date().toISOString(),
      })
      const r = await fetch(`/__canvas/export?project=${encodeURIComponent(project.manifest.id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ files }) })
      const d = (await r.json()) as { dir?: string; count?: number; error?: string }
      setState(r.ok ? { dir: d.dir, count: d.count } : { error: d.error ?? "The export failed." })
    } catch (e) {
      setState({ error: String(e) })
    }
  }
  const open = audit.issues.filter((x) => x.status === "open").length
  return (
    <div ref={ref} className="relative">
      <button onClick={() => void run()} disabled={state?.busy} className={cn("flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium disabled:opacity-50", open ? "bg-primary text-primary-foreground" : "hover:bg-accent border")} title="Write every issue as files an agent can triage and file from, with what was checked (also when there are none)">
        {state?.busy ? <LoaderCircle className="size-4 animate-spin" /> : <Bot className="size-4" />} Export for agents
      </button>
      {state && !state.busy && (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 z-20 mt-2 w-[min(24rem,calc(100vw-24px))] whitespace-normal rounded-xl border p-3 text-sm shadow-lg" role="status">
          {state.error ? (
            <p className="text-red-700">{state.error}</p>
          ) : (
            <>
              <p className="font-medium">Exported {open} open issue{open === 1 ? "" : "s"} ({state.count} files)</p>
              <p className="text-muted-foreground mt-1 text-xs leading-snug">
                {audit.live.checked < audit.live.total ? `Live checks were included for ${audit.live.checked} of ${audit.live.total} components. ` : ""}Point an agent at llms.txt in:
              </p>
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
            </>
          )}
        </div>
      )}
    </div>
  )
}
