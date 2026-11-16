/**
 * Send to repo: the one place the canvas talks to the repo. Everything you change on the canvas waits here (approved
 * fixes, the Edit tab's visual edits, theme changes, decisions and plans), with a line each. When you are ready you
 * tick what goes, name the branch, and send: one branch from main with a commit per change, the repo's checks, the
 * push and one pull request. Until then the repo is not touched.
 */
import { useEffect, useMemo, useRef, useState } from "react"
import { Check, ChevronDown, CircleSlash, ExternalLink, GitPullRequest, LoaderCircle, Send, Trash2, TriangleAlert, Undo2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { repoApi, type RepoChange, type SendInfo, type SendRecord } from "./draft-api"
import { OPEN_SEND, useOutbox } from "./outbox"
import { useDecisions } from "./decisions"
import { useWorkspace, workspaceApi } from "./workspace"

/** A component's change the canvas knows about, offered for the next send (project-canvas.tsx makes these). */
export type SendCandidate = {
  key: string
  title: string
  group: "fixes" | "edits" | "decisions" | "merges"
  /** what it changes, in a few words */
  what: string
  change: RepoChange
  /** ticked to start with: everything, except a fix that still fails its checks */
  on: boolean
  /** live checks the fix still fails */
  failing?: number
  /** whether Claude writes it, when the canvas knows it already */
  ai?: boolean
  /** put it back as the repo has it: drop the fix, the edits, the decision */
  discard: () => Promise<void>
}

type Row = { key: string; title: string; what: string; group: "fixes" | "edits" | "decisions" | "merges" | "theme"; change: RepoChange; on: boolean; failing?: number; ai?: boolean; discard: () => Promise<void> }

const GROUPS: Array<{ id: Row["group"]; label: string }> = [
  { id: "fixes", label: "Fixes" },
  { id: "edits", label: "Visual edits" },
  { id: "merges", label: "Merges" },
  { id: "theme", label: "Theme" },
  { id: "decisions", label: "Decisions" },
]

/** The remote in a few words: "owner/repo", or the path or host it is. */
const short = (remote: string) => /github\.com[:/](.+?)(?:\.git)?$/.exec(remote)?.[1] ?? remote.replace(/^.*[/\\]([^/\\]+[/\\][^/\\]+)$/, "…/$1")
const today = () => new Date().toISOString().slice(0, 10)

export function SendMenu({ project, candidates, openEntryByKey }: { project: Project; candidates: SendCandidate[]; openEntryByKey: (key: string) => void }) {
  const id = project.manifest.id
  const outbox = useOutbox(id)
  const decisions = useDecisions(id)
  const ws = useWorkspace(id)
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<SendInfo | null>(null)
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [branch, setBranch] = useState("")
  const [ai, setAi] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(OPEN_SEND, show)
    return () => window.removeEventListener(OPEN_SEND, show)
  }, [])
  useEffect(() => {
    const load = () => void repoApi.sends(id).then(setInfo, () => {})
    load()
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === id && load()
    hot?.on("canvas:send", on)
    return () => hot?.off("canvas:send", on)
  }, [id])
  useEffect(() => {
    if (!open) return
    void repoApi.sends(id).then(setInfo, () => {})
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.("[data-send-keep]") && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open, id])

  // while a send runs, ask again every few seconds too: its news comes over the dev server's socket, which can drop
  const runningNow = !!info?.sends.some((s) => s.state === "running")
  useEffect(() => {
    if (!runningNow) return
    const t = setInterval(() => void repoApi.sends(id).then(setInfo, () => {}), 3000)
    return () => clearInterval(t)
  }, [runningNow, id])

  // everything waiting, one row per entry: what the canvas offers, the outbox's instructions and plans, the theme changes
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = []
    const seen = new Set<string>()
    for (const [key, c] of Object.entries(outbox)) {
      seen.add(key)
      out.push({ key, title: c.title, group: "decisions", what: c.note || (c.brief ?? "").split("\n")[0].slice(0, 140), change: c, on: true, discard: () => repoApi.unqueue(id, key).then(() => void (c.id && decisions.get(c.id) && decisions.set(c.id, null))) })
    }
    for (const c of candidates) if (!seen.has(c.key)) out.push(c)
    if (ws.changes.length) {
      const places = ws.changes.reduce((n, c) => n + c.swapped, 0)
      out.push({
        key: "changes",
        title: "Theme changes",
        group: "theme",
        what: `${ws.changes.map((c) => c.title).join("; ")} · ${places} place${places === 1 ? "" : "s"}`,
        change: { entry: "changes", id: "changes", title: "Theme changes from the canvas", kind: "brief", brief: ws.changes.map((c) => c.title).join("; "), ops: ws.changes.flatMap((c) => c.ops) as RepoChange["ops"] },
        on: true,
        discard: () => workspaceApi.undo(id).then(() => {}),
      })
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outbox, candidates, ws.changes, id])

  // which rows Claude would write: a fix the canvas cannot write in as it is, instructions, visual edits
  useEffect(() => {
    if (!open) return
    for (const r of rows) {
      if (r.key in ai) continue
      if (r.ai !== undefined) setAi((a) => ({ ...a, [r.key]: r.ai! }))
      else if (r.change.ops?.length) setAi((a) => ({ ...a, [r.key]: false }))
      else if (r.change.kind === "fix" && !r.change.edits)
        project.config.kind === "page" ? setAi((a) => ({ ...a, [r.key]: false })) : void repoApi.plan(id, r.key).then((h) => setAi((a) => ({ ...a, [r.key]: !h?.direct })))
      else setAi((a) => ({ ...a, [r.key]: true }))
    }
  }, [open, rows, ai, id, project.config.kind])

  const claude = info?.claude !== false
  const usable = (r: Row) => claude || ai[r.key] === false
  const isOn = (r: Row) => usable(r) && (picked[r.key] ?? r.on)
  const chosen = rows.filter(isOn)
  const running = info?.sends.find((s) => s.state === "running")
  const latest = info?.sends.find((s) => s.id === shown) ?? running
  const count = rows.filter((r) => r.on).length
  const remote = info?.remote ? short(info.remote) : ""

  /** Put changes back as the repo has them, after asking. */
  const discard = async (list: Row[]) => {
    if (!confirm(list.length === 1 ? `Discard the change to ${list[0].title}? It goes back to what the repo has.` : `Discard ${list.length} changes? They go back to what the repo has.`)) return
    setErr(null)
    try {
      for (const r of list) await r.discard()
    } catch (e) {
      setErr(String((e as Error).message))
    }
  }

  const send = async () => {
    const name = (branch || `canvas/${today()}`).trim()
    const byAi = chosen.filter((r) => ai[r.key] !== false).length
    if (!confirm(`Make branch ${name} from ${info?.watch ?? "main"} with ${chosen.length} change${chosen.length === 1 ? "" : "s"}${byAi ? ` (${byAi} written by Claude Code)` : ""}, run the repo's checks, ${info?.remote ? `push it to ${remote}${info.gh ? " and open a pull request" : ""}` : "and keep it local (the repo has no remote)"}?`)) return
    setBusy(true)
    setErr(null)
    try {
      const rec = await repoApi.send(id, { branch: name, items: chosen.map((r) => ({ ...r.change, what: r.what })) })
      setShown(rec.id)
      setPicked({})
      setBranch("")
      setInfo((i) => (i ? { ...i, sends: [rec, ...i.sends] } : i))
    } catch (e) {
      setErr(String((e as Error).message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn("flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium", count ? "bg-foreground text-background hover:bg-foreground/90" : "hover:bg-accent")} title="Everything changed on the canvas, and sending it to the repo as one branch and pull request">
        {running ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />} <span className="max-xl:sr-only">Send to repo</span>
        {count > 0 && <span className="bg-background/20 rounded px-1 text-[12px] tabular-nums">{count}</span>}
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 z-20 mt-2 flex max-h-[calc(100vh-var(--canvas-top,64px)-16px)] w-[min(30rem,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border whitespace-normal shadow-lg">
          <header className="border-b px-3.5 py-3">
            <p className="text-[14px] font-semibold">Send to repo</p>
            <p className="text-muted-foreground text-[12px]">
              {remote ? `${remote} · from ${info?.watch ?? "main"}` : project.config.repo.replace(/^.*\//, "")}. What you changed on the canvas waits here; the repo is not touched until you send.
            </p>
          </header>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
            {latest && <SendResult rec={latest} onClose={latest.state === "running" ? undefined : () => setShown(null)} />}
            {!running && (
              <>
                {!rows.length ? (
                  <p className="text-muted-foreground text-[12.5px] leading-snug">Nothing waiting. Fix a component, change it in the Edit tab, align the theme or make a decision: it collects here until you send.</p>
                ) : (
                  GROUPS.map((g) => {
                    const list = rows.filter((r) => r.group === g.id)
                    if (!list.length) return null
                    const body = (
                        <ul className="divide-y rounded-lg border">
                          {list.map((r) => (
                            <li key={r.key} className="flex items-start gap-2.5 px-2.5 py-2">
                              <input type="checkbox" checked={isOn(r)} disabled={!usable(r)} onChange={(e) => setPicked((p) => ({ ...p, [r.key]: e.target.checked }))} className="accent-foreground mt-0.5" aria-label={`Send ${r.title}`} />
                              <span className="min-w-0 flex-1 text-[12.5px]">
                                <span className="flex items-center gap-1.5">
                                  {r.group === "theme" || r.group === "merges" ? (
                                    <span className="truncate font-medium">{r.title}</span>
                                  ) : (
                                    <button data-send-keep onClick={() => openEntryByKey(r.key)} className="truncate text-left font-medium hover:underline">
                                      {r.title}
                                    </button>
                                  )}
                                  {r.key in ai && (ai[r.key] ? <span className="shrink-0 rounded bg-fuchsia-500/10 px-1 text-[11px] font-semibold text-fuchsia-700">AI</span> : <span className="shrink-0 rounded bg-emerald-500/10 px-1 text-[11px] font-semibold text-emerald-700">No AI</span>)}
                                </span>
                                {r.group === "theme" ? (
                                  <ul className="mt-0.5 space-y-0.5">
                                    {ws.changes.map((c) => (
                                      <li key={c.id} className="text-muted-foreground flex items-center gap-1.5">
                                        <span className="min-w-0 flex-1 truncate">
                                          {c.title} · {c.swapped} place{c.swapped === 1 ? "" : "s"}
                                        </span>
                                        <button onClick={() => void workspaceApi.undo(id, c.id)} className="hover:bg-accent hover:text-foreground flex h-6 shrink-0 items-center gap-1 rounded px-1 text-[11.5px]" title="Undo this change on the canvas">
                                          <Undo2 className="size-3" /> Undo
                                        </button>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <span className="text-muted-foreground line-clamp-2 leading-snug">{r.what}</span>
                                )}
                                {!!r.failing && <span className="block text-amber-700">Still fails {r.failing} check{r.failing === 1 ? "" : "s"}: open it to look, or tick it to send it anyway.</span>}
                                {!usable(r) && <span className="block text-amber-700">Needs Claude Code to be written into the code, and it is not installed here. Export it with the decisions instead.</span>}
                              </span>
                              {r.group !== "theme" && (
                                <button onClick={() => void discard([r])} className="text-muted-foreground hover:bg-accent hover:text-foreground flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px]" title="Discard this change: it goes back to what the repo has">
                                  <Trash2 className="size-3.5" /> Discard
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                    )
                    return (
                      <section key={g.id}>
                        <h3 className="text-muted-foreground mb-1 flex items-center text-[11.5px] font-semibold tracking-wide uppercase">
                          <span>
                            {g.label} <span className="font-normal">{list.length}</span>
                          </span>
                          {list.length > 1 && (
                            <button onClick={() => void discard(list)} className="hover:text-foreground ml-auto text-[11.5px] font-medium normal-case tracking-normal">
                              Discard all
                            </button>
                          )}
                        </h3>
                        {body}
                      </section>
                    )
                  })
                )}
                {!!rows.length && (
                  <div className="space-y-2 rounded-lg border p-2.5">
                    <label className="block">
                      <span className="mb-1 block text-[12px] font-medium">Branch name</span>
                      <input
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        placeholder={`canvas/${today()}`}
                        spellCheck={false}
                        className="focus-visible:ring-ring h-8 w-full rounded-md border bg-transparent px-2 font-mono text-[12.5px] outline-none focus-visible:ring-2"
                      />
                    </label>
                    <button onClick={send} disabled={busy || !chosen.length} className="bg-primary text-primary-foreground flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-[13px] font-medium disabled:opacity-50">
                      {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <GitPullRequest className="size-3.5" />} Open branch and send {chosen.length} change{chosen.length === 1 ? "" : "s"}
                    </button>
                    <p className="text-muted-foreground text-[11.5px] leading-snug">
                      Makes the branch from {info?.watch ?? "main"} in a worktree of its own (your clone is not touched), one commit per change, runs the repo&apos;s checks, then {info?.remote ? `pushes it to ${remote}${info.gh ? " and opens one pull request" : "; you open the pull request"}` : "keeps it local: the repo has no remote"}.
                      {chosen.some((r) => ai[r.key]) ? " Changes marked AI are written by Claude Code on this machine (listed under AI activity)." : ""}
                    </p>
                    {err && <p className="text-[12px] text-red-700">{err}</p>}
                  </div>
                )}
              </>
            )}
            <History sends={(info?.sends ?? []).filter((s) => s.id !== latest?.id && s.state !== "running")} />
          </div>
        </div>
      )}
    </div>
  )
}

/** A send as it runs and once it is done: each change, the checks, and the pull request. */
function SendResult({ rec, onClose }: { rec: SendRecord; onClose?: () => void }) {
  const done = rec.items.filter((i) => i.state === "done").length
  return (
    <div className={cn("rounded-lg border p-2.5 text-[12.5px]", rec.state === "error" ? "border-red-200 bg-red-50/60" : rec.state === "done" ? "border-emerald-200 bg-emerald-50/50" : "border-amber-200 bg-amber-50/50")}>
      <p className="flex items-center gap-1.5 font-medium">
        {rec.state === "running" ? <LoaderCircle className="size-3.5 animate-spin" /> : rec.state === "done" ? <Check className="size-3.5 text-emerald-700" /> : <TriangleAlert className="size-3.5 text-red-700" />}
        <span className="truncate font-mono text-[12px]">{rec.branch}</span>
        {onClose && (
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground ml-auto text-[12px]">
            Close
          </button>
        )}
      </p>
      {rec.step && <p className="text-muted-foreground mt-1">{rec.step}…</p>}
      <ul className="mt-1.5 space-y-0.5">
        {rec.items.map((i) => (
          <li key={i.entry} className="flex gap-1.5">
            {i.state === "done" ? <Check className="mt-0.5 size-3 shrink-0 text-emerald-700" /> : i.state === "writing" ? <LoaderCircle className="mt-0.5 size-3 shrink-0 animate-spin" /> : i.state === "skipped" ? <CircleSlash className="mt-0.5 size-3 shrink-0 text-red-700" /> : <span className="bg-muted-foreground/40 mt-1.5 size-1.5 shrink-0 rounded-full" />}
            <span className="min-w-0">
              {i.title}
              {i.state === "done" && i.ai && <span className="text-muted-foreground"> · by Claude</span>}
              {i.error && <span className={cn("block", i.state === "skipped" ? "text-red-700" : "text-amber-700")}>{i.state === "skipped" ? "Left out: " : ""}{i.error}</span>}
            </span>
          </li>
        ))}
      </ul>
      {rec.checks && (
        <p className={cn("mt-1.5 font-medium", rec.checks.ok ? "text-emerald-700" : "text-red-700")}>
          {rec.checks.ok ? `Repo checks pass${rec.checks.ran.length ? `: ${rec.checks.ran.join(", ")}` : ""}` : "Repo checks fail on this branch: look before merging"}
          {rec.repaired ? " (after Claude fixed what they reported)" : ""}
        </p>
      )}
      {rec.checks?.output && !rec.checks.ok && <pre className="mt-1 max-h-32 overflow-auto font-mono text-[11.5px] whitespace-pre-wrap">{rec.checks.output}</pre>}
      {rec.state === "done" && (
        <p className="mt-1.5">
          {rec.pushed?.pr ? (
            <a href={rec.pushed.pr} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline underline-offset-2">
              Open the pull request <ExternalLink className="size-3" />
            </a>
          ) : (
            (rec.pushed?.note ?? rec.note)
          )}
          {` ${done} of ${rec.items.length} change${rec.items.length === 1 ? "" : "s"} in it. Merge it there: the canvas sees the merge by itself.`}
        </p>
      )}
      {rec.error && <p className="mt-1.5 text-red-700">{rec.error}</p>}
    </div>
  )
}

/** Earlier sends: where each went and where it stands. */
function History({ sends }: { sends: SendRecord[] }) {
  const [open, setOpen] = useState(false)
  if (!sends.length) return null
  return (
    <section>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-[12px] font-medium">
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} /> Sent before ({sends.length})
      </button>
      {open && (
        <ul className="mt-1.5 divide-y rounded-lg border">
          {sends.map((s) => (
            <li key={s.id} className="px-2.5 py-2 text-[12px]">
              <p className="flex items-center gap-1.5">
                <span className="min-w-0 flex-1 truncate font-mono">{s.branch}</span>
                <span className={cn("shrink-0 rounded-full px-1.5 text-[11.5px] font-semibold", s.state === "error" ? "bg-red-500/15 text-red-700" : s.merged ? "bg-emerald-500/15 text-emerald-700" : s.closed ? "bg-zinc-500/15 text-zinc-700" : "bg-amber-500/15 text-amber-800")}>
                  {s.state === "error" ? "Failed" : s.merged ? "Merged" : s.closed ? "Closed" : "Open"}
                </span>
              </p>
              <p className="text-muted-foreground mt-0.5">
                {new Date(s.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {s.items.filter((i) => i.state === "done").length} change{s.items.filter((i) => i.state === "done").length === 1 ? "" : "s"}
                {s.pushed?.pr && (
                  <>
                    {" · "}
                    <a href={s.pushed.pr} target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-2">
                      pull request
                    </a>
                  </>
                )}
              </p>
              {s.error && <p className="mt-0.5 text-red-700">{s.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
