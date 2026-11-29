/**
 * Send to repo: the one place the canvas talks to the repo. Everything you change on the canvas waits here (approved
 * fixes, the Edit tab's visual edits, theme changes, decisions and plans), with a line each. When you are ready you
 * tick what goes, name the branch, and send: one branch from main with a commit per change, the repo's checks, the
 * push and one pull request. Until then the repo is not touched.
 */
import { useEffect, useMemo, useState } from "react"
import { Check, ChevronDown, CircleSlash, ExternalLink, GitPullRequest, LoaderCircle, Send, Trash2, TriangleAlert, Undo2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { repoApi, type RepoChange, type SendInfo, type SendRecord } from "../model/draft-api"
import { OPEN_SEND, useOutbox } from "../model/outbox"
import { useDecisions } from "../model/decisions"
import { useWorkspace, workspaceApi } from "../model/workspace"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { confirmDialog } from "@/components/confirm"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

/** A component's change the canvas knows about, offered for the next send (project-canvas.tsx makes these). */
export type SendCandidate = {
  key: string
  title: string
  group: "fixes" | "edits" | "decisions" | "merges"
  /** what it changes, in a few words */
  what: string
  /** how far it reaches: "This screen only", "Component · 3 screens" (fixes/scope.ts) */
  scope?: string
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

type Row = { key: string; title: string; what: string; scope?: string; group: "fixes" | "edits" | "decisions" | "merges" | "theme"; change: RepoChange; on: boolean; failing?: number; ai?: boolean; discard: () => Promise<void> }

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
        title: ws.changes.some((c) => c.journey || c.ops.some((o) => o.op === "replace-button")) ? "Changes made on the canvas" : "Theme changes",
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
    if (!(await confirmDialog({ title: list.length === 1 ? `Discard the change to ${list[0].title}?` : `Discard ${list.length} changes?`, description: `${list.length === 1 ? "It goes" : "They go"} back to what the repo has.`, action: "Discard", destructive: true }))) return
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
    if (!(await confirmDialog({ title: `Send ${chosen.length} change${chosen.length === 1 ? "" : "s"} to the repo?`, description: `Makes branch ${name} from ${info?.watch ?? "main"}${byAi ? ` (${byAi} written by Claude Code)` : ""}, runs the repo's checks, then ${info?.remote ? `pushes it to ${remote}${info.gh ? " and opens a pull request" : ""}` : "keeps it local (the repo has no remote)"}.`, action: "Send" }))) return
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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
      <Button variant={count ? "default" : "ghost"} size="toolbar" data-tour="send" title="Everything changed on the canvas, and sending it to the repo as one branch and pull request">
        {running ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />} <span className="max-xl:sr-only">Send to repo</span>
        {count > 0 && <span className="bg-background/20 rounded px-1 text-xs tabular-nums">{count}</span>}
      </Button>
      </PopoverTrigger>
        <PopoverContent align="end" onInteractOutside={(e) => (e.target as Element).closest?.("[data-send-keep]") && e.preventDefault()} className="flex max-h-below-toolbar w-120 max-w-viewport flex-col overflow-hidden whitespace-normal p-0">
          <header className="border-b px-3.5 py-3">
            <p className="text-sm font-semibold">Send to repo</p>
            <p className="text-muted-foreground text-xs">
              {remote ? `${remote} · from ${info?.watch ?? "main"}` : project.config.repo.replace(/^.*\//, "")}. What you changed on the canvas waits here; the repo is not touched until you send.
            </p>
          </header>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
            {latest && <SendResult rec={latest} onClose={latest.state === "running" ? undefined : () => setShown(null)} />}
            {!running && (
              <>
                {!rows.length ? (
                  <p className="text-muted-foreground text-xs leading-snug">Nothing waiting. Fix a component, change it in the Edit tab, align the theme or make a decision: it collects here until you send.</p>
                ) : (
                  GROUPS.map((g) => {
                    const list = rows.filter((r) => r.group === g.id)
                    if (!list.length) return null
                    const body = (
                        <ul className="divide-y rounded-lg border">
                          {list.map((r) => (
                            <li key={r.key} className="flex items-start gap-2.5 px-2.5 py-2">
                              <Checkbox checked={isOn(r)} disabled={!usable(r)} onCheckedChange={(c) => setPicked((p) => ({ ...p, [r.key]: c === true }))} className="mt-0.5" aria-label={`Send ${r.title}`} />
                              <span className="min-w-0 flex-1 text-xs">
                                <span className="flex items-center gap-1.5">
                                  {r.group === "theme" || r.group === "merges" ? (
                                    <span className="truncate font-medium">{r.title}</span>
                                  ) : (
                                    <Button variant="link" size="inline" data-send-keep onClick={() => openEntryByKey(r.key)} className="min-w-0 justify-start truncate">
                                      {r.title}
                                    </Button>
                                  )}
                                  {r.key in ai && (ai[r.key] ? <Badge variant="brand" className="shrink-0 text-2xs">AI</Badge> : <Badge variant="success" className="shrink-0 text-2xs">No AI</Badge>)}
                                </span>
                                {r.group === "theme" ? (
                                  <ul className="mt-0.5 space-y-0.5">
                                    {ws.changes.map((c) => (
                                      <li key={c.id} className="text-muted-foreground flex items-center gap-1.5">
                                        <span className="min-w-0 flex-1 truncate">
                                          {c.title} · {c.swapped} place{c.swapped === 1 ? "" : "s"}
                                        </span>
                                        <Button variant="ghost" size="xs" onClick={() => void workspaceApi.undo(id, c.id)} className="px-1" title="Undo this change on the canvas">
                                          <Undo2 className="size-3" /> Undo
                                        </Button>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <span className="text-muted-foreground line-clamp-2 leading-snug">
                                    {r.scope && <span className="text-foreground">{r.scope} · </span>}
                                    {r.what}
                                  </span>
                                )}
                                {!!r.failing && <span className="block text-warning">Still fails {r.failing} check{r.failing === 1 ? "" : "s"}: open it to look, or tick it to send it anyway.</span>}
                                {!usable(r) && <span className="block text-warning">Needs Claude Code to be written into the code, and it is not installed here. Export it with the decisions instead.</span>}
                              </span>
                              {r.group !== "theme" && (
                                <Button variant="quiet" size="compact" onClick={() => void discard([r])} className="px-1.5 text-xs" title="Discard this change: it goes back to what the repo has">
                                  <Trash2 className="size-3.5" /> Discard
                                </Button>
                              )}
                            </li>
                          ))}
                        </ul>
                    )
                    return (
                      <section key={g.id}>
                        <h3 className="text-muted-foreground mb-1 flex items-center text-xs font-semibold tracking-wide uppercase">
                          <span>
                            {g.label} <span className="font-normal">{list.length}</span>
                          </span>
                          {list.length > 1 && (
                            <Button variant="link-quiet" size="inline" onClick={() => void discard(list)} className="ml-auto text-xs normal-case tracking-normal">
                              Discard all
                            </Button>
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
                      <span className="mb-1 block text-xs font-medium">Branch name</span>
                      <Input
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        placeholder={`canvas/${today()}`}
                        spellCheck={false}
                        className="h-8 w-full px-2 font-mono text-xs"
                      />
                    </label>
                    <Button onClick={send} disabled={busy || !chosen.length} className="w-full gap-1.5 text-ui">
                      {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <GitPullRequest className="size-3.5" />} Open branch and send {chosen.length} change{chosen.length === 1 ? "" : "s"}
                    </Button>
                    <p className="text-muted-foreground text-xs leading-snug">
                      Makes the branch from {info?.watch ?? "main"} in a worktree of its own (your clone is not touched), one commit per change, runs the repo&apos;s checks, then {info?.remote ? `pushes it to ${remote}${info.gh ? " and opens one pull request" : "; you open the pull request"}` : "keeps it local: the repo has no remote"}.
                      {chosen.some((r) => ai[r.key]) ? " Changes marked AI are written by Claude Code on this machine (listed under AI activity)." : ""}
                    </p>
                    {err && <p className="text-xs text-danger">{err}</p>}
                  </div>
                )}
              </>
            )}
            <History sends={(info?.sends ?? []).filter((s) => s.id !== latest?.id && s.state !== "running")} />
          </div>
        </PopoverContent>
    </Popover>
  )
}

/** A send as it runs and once it is done: each change, the checks, and the pull request. */
function SendResult({ rec, onClose }: { rec: SendRecord; onClose?: () => void }) {
  const done = rec.items.filter((i) => i.state === "done").length
  return (
    <div className={cn("rounded-lg border p-2.5 text-xs", rec.state === "error" ? "border-danger/25 bg-danger/5" : rec.state === "done" ? "border-success/25 bg-success/5" : "border-warning/25 bg-warning/5")}>
      <p className="flex items-center gap-1.5 font-medium">
        {rec.state === "running" ? <LoaderCircle className="size-3.5 animate-spin" /> : rec.state === "done" ? <Check className="size-3.5 text-success" /> : <TriangleAlert className="size-3.5 text-danger" />}
        <span className="truncate font-mono text-xs">{rec.branch}</span>
        {onClose && (
          <Button variant="link-quiet" size="inline" onClick={onClose} className="ml-auto text-xs">
            Close
          </Button>
        )}
      </p>
      {rec.step && <p className="text-muted-foreground mt-1">{rec.step}…</p>}
      <ul className="mt-1.5 space-y-0.5">
        {rec.items.map((i) => (
          <li key={i.entry} className="flex gap-1.5">
            {i.state === "done" ? <Check className="mt-0.5 size-3 shrink-0 text-success" /> : i.state === "writing" ? <LoaderCircle className="mt-0.5 size-3 shrink-0 animate-spin" /> : i.state === "skipped" ? <CircleSlash className="mt-0.5 size-3 shrink-0 text-danger" /> : <span className="bg-muted-foreground/40 mt-1.5 size-1.5 shrink-0 rounded-full" />}
            <span className="min-w-0">
              {i.title}
              {i.state === "done" && i.ai && <span className="text-muted-foreground"> · by Claude</span>}
              {i.error && <span className={cn("block", i.state === "skipped" ? "text-danger" : "text-warning")}>{i.state === "skipped" ? "Left out: " : ""}{i.error}</span>}
            </span>
          </li>
        ))}
      </ul>
      {rec.checks && (
        <p className={cn("mt-1.5 font-medium", rec.checks.ok ? "text-success" : "text-danger")}>
          {rec.checks.ok ? `Repo checks pass${rec.checks.ran.length ? `: ${rec.checks.ran.join(", ")}` : ""}` : "Repo checks fail on this branch: look before merging"}
          {rec.repaired ? " (after Claude fixed what they reported)" : ""}
        </p>
      )}
      {rec.checks?.output && !rec.checks.ok && <pre className="mt-1 max-h-32 overflow-auto font-mono text-xs whitespace-pre-wrap">{rec.checks.output}</pre>}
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
      {rec.error && <p className="mt-1.5 text-danger">{rec.error}</p>}
    </div>
  )
}

/** Earlier sends: where each went and where it stands. */
function History({ sends }: { sends: SendRecord[] }) {
  const [open, setOpen] = useState(false)
  if (!sends.length) return null
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
    <section>
      <CollapsibleTrigger className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs font-medium">
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} /> Sent before ({sends.length})
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-1.5 divide-y rounded-lg border">
          {sends.map((s) => (
            <li key={s.id} className="px-2.5 py-2 text-xs">
              <p className="flex items-center gap-1.5">
                <span className="min-w-0 flex-1 truncate font-mono">{s.branch}</span>
                <Badge variant={s.state === "error" ? "danger" : s.merged ? "success" : s.closed ? "neutral" : "warning"} className="px-1.5">
                  {s.state === "error" ? "Failed" : s.merged ? "Merged" : s.closed ? "Closed" : "Open"}
                </Badge>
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
              {s.error && <p className="mt-0.5 text-danger">{s.error}</p>}
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </section>
    </Collapsible>
  )
}
