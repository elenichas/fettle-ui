/**
 * What AI did for this project, in one place: whether AI is available here (Claude Code on this machine, signed in to
 * the person's Claude account), and every call the canvas made with it: onboarding's sample content and flows, AI
 * fixes, applying fixes to the repo, and combining branches. Nothing else in the canvas uses AI.
 */
import { useEffect, useRef, useState } from "react"
import { Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"

type Call = { at: string; kind: "onboarding" | "fix" | "apply" | "repair" | "combine" | "review"; what: string; ok: boolean; ms: number; error?: string }
const KIND: Record<Call["kind"], string> = { onboarding: "Onboarding", fix: "AI fix", apply: "Apply to repo", repair: "Repair after checks", combine: "Combine branches", review: "Flow logic review" }

export function AiActivity({ project }: { project: string }) {
  const [data, setData] = useState<{ available: boolean; calls: Call[] } | null>(null)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const load = () => fetch(`/__canvas/ai?project=${encodeURIComponent(project)}`).then((r) => r.json()).then(setData, () => {})
  useEffect(() => {
    void load()
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project])
  useEffect(() => {
    if (!open) return
    void load()
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  if (!data) return null
  const n = data.calls.length
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn("flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium", open ? "bg-accent" : "hover:bg-accent")} title="What AI did for this project">
        <Sparkles className={cn("size-4", data.available ? "text-fuchsia-600" : "text-muted-foreground")} /> <span className="max-2xl:sr-only">AI</span>
        <span className="text-muted-foreground tabular-nums">{n}</span>
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 z-20 mt-2 w-[min(26rem,calc(100vw-24px))] whitespace-normal rounded-xl border p-3 text-sm shadow-lg">
          <p className="font-medium">AI activity</p>
          <p className="text-muted-foreground mt-1 text-xs leading-snug">
            {data.available
              ? "AI runs through Claude Code on this machine, with the Claude account it is signed in to. The canvas uses it only for: onboarding's sample content and user flows (when chosen), AI fix, applying a fix to the repo, and rebuilding branches that conflict when combining. Everything else (scans, checks, Autofix, the Audit, exports) uses no AI."
              : "Claude Code is not installed here, so nothing uses AI: samples and flows come from the code, and fixes from Autofix and manual edits. AI fix and applying React fixes to the repo need it."}
          </p>
          {n ? (
            <ul className="mt-2 max-h-72 space-y-1 overflow-auto text-xs">
              {data.calls.map((c, i) => (
                <li key={i} className="flex items-start gap-2 rounded-md border px-2 py-1.5">
                  <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", c.ok ? "bg-emerald-500" : "bg-red-500")} aria-label={c.ok ? "worked" : "failed"} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{c.what}</span>
                    <span className="text-muted-foreground block">
                      {KIND[c.kind]} · {new Date(c.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · {Math.round(c.ms / 1000)}s{c.ok ? "" : " · failed"}
                    </span>
                    {c.error && <span className="block text-red-700">{c.error.slice(0, 160)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground mt-2 text-xs">No AI used for this project yet.</p>
          )}
        </div>
      )}
    </div>
  )
}
