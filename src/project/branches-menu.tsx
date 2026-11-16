/**
 * Every branch the canvas made in the repo, in one place: which are waiting to be merged, which are in main,
 * and a way to combine all unmerged ones into one branch for a single pull request.
 */
import { useEffect, useRef, useState } from "react"
import { Check, ClipboardCopy, GitBranch, GitMerge, LoaderCircle, TriangleAlert } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Applied, Pushed, RepoChecks } from "./review-model"
import { PublishButton } from "./publish-button"

export const OPEN_BRANCHES = "canvas:open-branches"
/** Opens the Branches menu from anywhere (a fix that made a branch, to merge it). */
export const openBranches = () => window.dispatchEvent(new Event(OPEN_BRANCHES))

type Combined = { branch: string; worktree: string; sha: string; at: string; included: string[]; conflicts: Array<{ branch: string; files: string[] }>; files: string[]; checks?: RepoChecks; merged?: boolean; state?: "resolving" | "done"; pushed?: Pushed; resolving?: string[]; rebuilt?: string[]; error?: string; /** conflicting branches AI could make again on top */ canRebuild?: boolean }

export function BranchesMenu({ project, applied, openEntry, ready }: { project: Project; applied: Applied[]; openEntry: (draftKey: string) => void; ready: Array<{ title: string; apply: () => Promise<void> }> }) {
  const [applying, setApplying] = useState(false)
  const [open, setOpen] = useState(false)
  const [combined, setCombined] = useState<Combined | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const id = project.manifest.id
  // opened from elsewhere: a fix that just made a branch says where to merge it (openBranches)
  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(OPEN_BRANCHES, show)
    return () => window.removeEventListener(OPEN_BRANCHES, show)
  }, [])
  // Combine keeps working after it answers (rebuilding branches that conflicted): follow it
  useEffect(() => {
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === id && fetch(`/__canvas/combined?project=${id}`).then((r) => r.json()).then(setCombined, () => {})
    hot?.on("canvas:combined", on)
    return () => hot?.off("canvas:combined", on)
  }, [id])
  useEffect(() => {
    if (!open) return
    fetch(`/__canvas/combined?project=${id}`).then((r) => r.json()).then(setCombined, () => {})
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open, id])
  const live = applied.filter((a) => !a.retired)
  const waiting = live.filter((a) => a.state === "done" && !a.merged)
  const running = live.filter((a) => a.state === "running").length
  const combine = async (ai = false) => {
    setBusy(true)
    setErr(null)
    try {
      const r = await fetch(`/__canvas/combined?project=${id}${ai ? "&ai=1" : ""}`, { method: "POST" })
      // 202: combined what merges cleanly; still rebuilding the branches that conflicted (followed over the websocket)
      const body = await r.json()
      if (!r.ok) throw new Error(body.error)
      setCombined(body)
    } catch (e) {
      setErr(String((e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const commands = combined ? `cd "${combined.worktree}" && git push -u --force-with-lease origin ${combined.branch} && gh pr create --fill --head ${combined.branch}` : ""
  const state = (a: Applied) =>
    a.state === "running" ? "applying…" : a.state === "error" ? "failed" : a.merged ? (a.scanned ? "in main" : "merged, rescanning") : a.checks && !a.checks.ok ? "checks fail" : "not merged"

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="hover:bg-accent flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium" title="Branches the canvas made in the repo">
        {running ? <LoaderCircle className="size-4 animate-spin" /> : <GitBranch className="size-4" />} <span className="max-2xl:sr-only">Branches</span>
        {!!waiting.length && <span className="rounded bg-amber-500/20 px-1 text-[12px] text-amber-800 tabular-nums">{waiting.length}</span>}
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 z-10 mt-2 w-[min(26rem,calc(100vw-24px))] whitespace-normal rounded-xl border p-3 shadow-lg">
          <p className="text-muted-foreground text-xs leading-snug">
            Apply in repo makes one local branch per component. Merge them one by one, or combine them into one branch and open a single pull request. When main has a fix, the canvas rescans and marks it verified by itself.
          </p>
          {!!ready.length && (
            <div className="mt-3 rounded-lg border border-violet-300 bg-violet-50/60 p-2.5">
              <p className="text-[12.5px] font-medium">{ready.length} approved, not in the repo yet</p>
              <p className="text-muted-foreground text-[12px] leading-snug">{ready.map((r) => r.title).join(", ")}</p>
              <button disabled={applying} onClick={() => (setApplying(true), Promise.all(ready.map((r) => r.apply())).finally(() => setApplying(false)))} className="bg-primary text-primary-foreground mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-[13px] font-medium disabled:opacity-50">
                {applying ? <LoaderCircle className="size-3.5 animate-spin" /> : <GitBranch className="size-3.5" />} Apply all {ready.length}: one branch each
              </button>
            </div>
          )}
          {!live.length ? (
            <p className="mt-3 text-[13px]">No branches yet. Approve a fix, then use Apply in repo in its Actions tab.</p>
          ) : (
            <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
              {live.map((a) => (
                <li key={a.entry}>
                  <button onClick={() => (openEntry(a.entry), setOpen(false))} className="hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px]">
                    <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{a.branch}</span>
                    {a.sha && <span className="text-muted-foreground font-mono text-[12px]">{a.sha}</span>}
                    <span className={cn("rounded-full px-1.5 text-[12px] font-semibold", a.merged ? "bg-emerald-500/15 text-emerald-700" : a.state === "error" || (a.checks && !a.checks.ok) ? "bg-red-500/15 text-red-700" : "bg-amber-500/15 text-amber-800")}>{state(a)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {waiting.length > 1 && (
            <button disabled={busy} onClick={() => void combine()} className="bg-primary text-primary-foreground mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-[13px] font-medium disabled:opacity-50">
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <GitMerge className="size-3.5" />} Combine {waiting.length} branches into one
            </button>
          )}
          {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
          {combined && (
            <div className="mt-3 rounded-lg border p-2.5 text-xs">
              <p className="flex items-center gap-1.5 font-medium">
                <GitMerge className="size-3.5" /> <span className="font-mono">{combined.branch}</span> {combined.sha && <span className="text-muted-foreground font-mono">@ {combined.sha}</span>}
                {combined.merged && <span className="ml-auto rounded-full bg-emerald-600 px-1.5 text-[12px] font-semibold text-white">Merged</span>}
              </p>
              <p className="text-muted-foreground mt-1">{combined.included.length} branch{combined.included.length === 1 ? "" : "es"} combined · {new Date(combined.at).toLocaleString()}</p>
              {combined.state === "resolving" && (
                <p className="mt-1 flex items-start gap-1.5 text-amber-800">
                  <LoaderCircle className="mt-0.5 size-3 shrink-0 animate-spin" /> {combined.resolving?.length} conflicted. Claude is making those changes again on top of the others, one at a time, then they join this branch: {combined.resolving?.join(", ")}
                </p>
              )}
              {!!combined.rebuilt?.length && <p className="mt-1 text-emerald-700">Rebuilt on top of the others and combined: {combined.rebuilt.join(", ")}</p>}
              {combined.error && <p className="mt-1 text-red-700">{combined.error}</p>}
              {combined.state !== "resolving" &&
                combined.conflicts.map((c) => (
                  <p key={c.branch} className="mt-1 flex gap-1 text-amber-800">
                    <TriangleAlert className="mt-0.5 size-3 shrink-0" /> {c.branch} could not join ({c.files.join(", ") || "conflicts"}). Merge this branch first, then apply that one again.
                  </p>
                ))}
              {combined.state !== "resolving" && combined.canRebuild && !!combined.conflicts.length && (
                <div className="mt-2 rounded-md border border-fuchsia-200 bg-fuchsia-50/60 p-2">
                  <p className="text-fuchsia-900">Or let AI make the conflicting changes again on top of the combined ones (Claude, through Claude Code on this machine; one call per branch, listed under AI activity).</p>
                  <button onClick={() => void combine(true)} disabled={busy} className="mt-1.5 rounded-md border border-fuchsia-300 bg-white px-2 py-1 font-medium text-fuchsia-900 hover:bg-fuchsia-100 disabled:opacity-50">
                    Rebuild {combined.conflicts.length} with AI
                  </button>
                </div>
              )}
              {combined.checks && (
                <p className={cn("mt-1 font-medium", combined.checks.ok ? "text-emerald-700" : "text-red-700")}>
                  {combined.checks.ok ? `Repo checks pass on the combined branch${combined.checks.ran.length ? `: ${combined.checks.ran.join(", ")}` : ""}` : "Repo checks fail on the combined branch"}
                </p>
              )}
              {combined.checks?.output && !combined.checks.ok && <pre className="mt-1 max-h-32 overflow-auto font-mono text-[12px] whitespace-pre-wrap">{combined.checks.output}</pre>}
              {!!combined.sha && !combined.merged && combined.state !== "resolving" && (
                <div className="mt-2">
                  <PublishButton project={id} branch={combined.branch} sha={combined.sha} pushed={combined.pushed} checksFail={!!combined.checks && !combined.checks.ok} />
                </div>
              )}
              {!!combined.sha && !combined.merged && (
                <button onClick={() => navigator.clipboard.writeText(commands).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))} className="hover:bg-accent mt-2 flex h-7 items-center gap-1.5 rounded-md border px-2 text-[12px]">
                  {copied ? <Check className="size-3.5" /> : <ClipboardCopy className="size-3.5" />} Or copy the commands
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
