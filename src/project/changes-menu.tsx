/**
 * Changes: what was fixed on the canvas and is not in the repo yet (the workspace, workspace.ts). Each can be undone.
 * Sending to the repo is its own, explicit step: one press puts every change on one branch of the repo and runs the
 * repo's checks there; the next opens a pull request. Until then the repo is not touched.
 */
import { useEffect, useRef, useState } from "react"
import { LoaderCircle, Send, Undo2, Wand2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { repoApi } from "./draft-api"
import type { Applied } from "./review-model"
import { PublishButton } from "./publish-button"
import { useWorkspace, workspaceApi } from "./workspace"
import type { AddTokenOp, SwapOp } from "./theme-align"

export const OPEN_CHANGES = "canvas:open-changes"
/** Opens the Changes menu from anywhere (a fix made on the canvas says where to send it). */
export const openChanges = () => window.dispatchEvent(new Event(OPEN_CHANGES))

/** The repo branch every change goes to. */
const ENTRY = "changes"

export function ChangesMenu({ project, applied, ready }: { project: Project; applied: Applied[]; /** component fixes approved and not in the repo: they still go from Branches */ ready: number }) {
  const id = project.manifest.id
  const ws = useWorkspace(id)
  const [open, setOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [record, setRecord] = useState<Applied | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(OPEN_CHANGES, show)
    return () => window.removeEventListener(OPEN_CHANGES, show)
  }, [])
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open])
  useEffect(() => setRecord(applied.find((a) => a.entry === ENTRY && !a.retired) ?? null), [applied])

  const places = ws.changes.reduce((n, c) => n + c.swapped, 0)
  const latest = ws.changes.reduce((t, c) => (c.at > t ? c.at : t), "")
  // sent, and nothing changed on the canvas since
  const sent = record?.state === "done" && !record.merged && record.at >= latest
  const running = sending || record?.state === "running"

  const send = async () => {
    setSending(true)
    setErr(null)
    try {
      const ops = ws.changes.flatMap((c) => c.ops) as Array<SwapOp | AddTokenOp>
      await repoApi.apply({ project: id, entry: ENTRY, id: ENTRY, title: "Changes from the canvas", kind: "brief", brief: ws.changes.map((c) => c.title).join("; "), ops })
      for (;;) {
        await new Promise((r) => setTimeout(r, 2000))
        const r = (await repoApi.list(id)).find((a) => a.entry === ENTRY) ?? null
        setRecord(r)
        if (r?.state !== "running") break
      }
    } catch (e) {
      setErr(String((e as Error).message))
    } finally {
      setSending(false)
    }
  }

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="hover:bg-accent flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium" title="What was fixed on the canvas, not in the repo yet">
        {running ? <LoaderCircle className="size-4 animate-spin" /> : <Wand2 className="size-4" />} <span className="max-2xl:sr-only">Changes</span>
        {places > 0 && <span className={cn("rounded px-1 text-[12px] tabular-nums", sent ? "bg-emerald-500/15 text-emerald-800" : "bg-sky-500/15 text-sky-800")}>{places}</span>}
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 z-10 mt-2 w-[min(24rem,calc(100vw-24px))] whitespace-normal rounded-xl border p-3 shadow-lg">
          <p className="text-[13px] font-semibold">Changes on the canvas</p>
          {!ws.changes.length ? (
            <p className="text-muted-foreground mt-1 text-[12.5px] leading-snug">Nothing yet. Autofix makes its changes here, on the canvas; you send them to the repo when you are ready.</p>
          ) : (
            <>
              <p className="text-muted-foreground mt-0.5 text-[12px]">On the canvas now, not in the repo yet.</p>
              <ul className="mt-2 divide-y rounded-lg border">
                {ws.changes.map((c) => (
                  <li key={c.id} className="flex items-center gap-2 px-2.5 py-2 text-[12.5px]">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.title}</span>
                      <span className="text-muted-foreground">
                        {c.swapped} place{c.swapped === 1 ? "" : "s"} in {c.files.length} file{c.files.length === 1 ? "" : "s"}
                      </span>
                    </span>
                    <button onClick={() => void workspaceApi.undo(id, c.id)} disabled={running} className="text-muted-foreground hover:bg-accent hover:text-foreground flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] whitespace-nowrap disabled:opacity-50" title="Undo this change on the canvas">
                      <Undo2 className="size-3.5" /> Undo
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 space-y-2">
                {!sent && (
                  <>
                    <button onClick={send} disabled={running} className="bg-primary text-primary-foreground flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-[13px] font-medium disabled:opacity-50">
                      {running ? <LoaderCircle className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} {running ? "Sending…" : record?.state === "done" ? "Send again, with the latest changes" : `Send ${places} change${places === 1 ? "" : "s"} to the repo`}
                    </button>
                    <p className="text-muted-foreground text-[12px] leading-snug">Puts them on one new branch of {project.config.repo.replace(/^.*\//, "")} and runs its checks. Your main branch does not change; you open a pull request next.</p>
                  </>
                )}
                {record?.state === "error" && !running && <p className="text-[12px] text-red-700">It did not go through: {record.error}</p>}
                {err && <p className="text-[12px] text-red-700">{err}</p>}
                {sent && record && (
                  <div className="space-y-2">
                    <p className={cn("text-[12.5px]", record.checks && !record.checks.ok ? "text-red-700" : "text-emerald-700")}>
                      On branch <span className="font-mono">{record.branch}</span>
                      {record.checks ? (record.checks.ok ? `; the repo's checks pass (${record.checks.ran.join(", ")}).` : "; the repo's checks fail on it: look before opening a pull request.") : "."}
                    </p>
                    <PublishButton project={id} entry={ENTRY} branch={record.branch} sha={record.sha} pushed={record.pushed} checksFail={!!record.checks && !record.checks.ok} />
                  </div>
                )}
              </div>
            </>
          )}
          {ready > 0 && <p className="text-muted-foreground mt-3 border-t pt-2 text-[12px] leading-snug">{ready} approved component fix{ready === 1 ? " is" : "es are"} not in here yet: they go to the repo from Branches.</p>}
        </div>
      )}
    </div>
  )
}
