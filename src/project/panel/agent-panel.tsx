/**
 * The design agent, in the component's or screen's panel (it replaces AI fix). The person sees what the agent is given
 * and what it can do before they say anything; then the conversation: its words, what it looked at and read, the
 * options it proposes, what it says it cannot do, and each change as a version on the canvas that can be undone.
 *
 * The agent runs on the server (server/agent), on the person's own Claude; this only talks to /__canvas/agent.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowUpRight, Ban, BookOpen, Bot, Check, ChevronRight, CircleAlert, Eye, FileCode2, Layers, Lightbulb, ListChecks, LoaderCircle, PenTool, RotateCcw, Send, Square, Undo2, Wand2, X } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry, Note } from "../model/types"
import type { EditCheck } from "../model/edit-check"
import { AGENT_NEVER, type AgentContext, type AgentItem, type AgentToolName, type AgentView } from "../model/agent"
import { ISSUES, issueOf } from "../fixes/issues"
import { scopeOf } from "../fixes/scope"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

/** Asked from the Checks tab: the kind of problem its "Ask the agent" button was on. */
export type AgentAsk = { kind?: string; n: number }
/** Opening a component to ask the agent about one kind of problem (from the Audit): the kind, and the components to ask about next. */
export type AgentRequest = { kind: string; next: string[] }

type Props = {
  project: Project
  entry: Entry
  /** the open findings, as the Checks tab counts them, and what it lists as Fixed */
  notes: Note[]
  fixedNotes?: Note[]
  /** design findings the changes made: on the fix, not on the repo's version (the live check does not measure them) */
  newDesign?: Note[]
  /** when the canvas last checked the version shown: every re-check is told to the agent */
  checkedAt?: number
  /** the Edit tab's live check of the version on the canvas (model/edit-check.ts), and how many visual edits it has */
  editCheck?: EditCheck | null
  visualEdits?: number
  /** the canvas shows a fix */
  fixed: boolean
  ask?: AgentAsk | null
  /** the agent is working (the cloud on the frame) */
  onBusy?: (busy: boolean) => void
  /** it ignores the system almost everywhere: regenerating it beats patching it (review-model.ts needsRedesign) */
  redesign?: boolean
}

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => {
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error((d as { error?: string }).error ?? `${r.status}`)
    return d
  })

/** Where the canvas draws it: the preview pages of its frames (the original's, and the fix's), and how wide. */
function framesOf(entryId: string): AgentContext["frames"] {
  const frames = [...document.querySelectorAll<HTMLIFrameElement>(`[data-frame="${CSS.escape(entryId)}"] iframe`)]
  const src = (f?: HTMLIFrameElement) => (f ? new URL(f.src, location.href).pathname + new URL(f.src, location.href).search : undefined)
  const fix = frames.find((f) => /[?&]draft=1/.test(f.src))
  const original = frames.find((f) => !/[?&]draft=1/.test(f.src))
  const width = (original ?? fix)?.getBoundingClientRect().width
  return { original: src(original), fix: src(fix), width: width ? Math.round(width) : undefined }
}

const asFinding = (n: Note) => {
  const t = issueOf(n)
  return { text: n.text, level: n.level, check: n.check, rule: n.rule, ...(t ? { issueType: t.id, issueTitle: t.title, route: t.route, policies: t.policies } : {}) }
}

function useAgentContext(p: Pick<Props, "project" | "entry" | "notes" | "fixedNotes" | "newDesign" | "fixed" | "checkedAt" | "editCheck" | "visualEdits">): () => AgentContext {
  const { project, entry, notes, fixed, fixedNotes, newDesign, checkedAt, editCheck, visualEdits } = p
  return useCallback(() => {
    const scope = scopeOf(project, entry)
    return {
      id: entry.id,
      title: entry.title,
      where: entry.where ?? entry.pageFile,
      scope: scope ? { kind: scope.kind, text: `${scope.short}. ${scope.text}` } : undefined,
      findings: notes.map(asFinding),
      fixedFindings: (fixedNotes ?? []).map(asFinding),
      fixed,
      checkedAt,
      ...(newDesign?.length ? { newDesign: newDesign.map(asFinding) } : {}),
      ...(editCheck
        ? { editCheck: { failing: editCheck.failing, elsewhere: editCheck.elsewhere, warnings: editCheck.warnings, fixed: editCheck.fixed, gone: editCheck.gone, at: editCheck.at, visualEdits: visualEdits ?? 0, worse: editCheck.worse.map((f) => ({ check: f.check, what: f.what, value: f.value, ...(f.drawnBy ? { owner: f.drawnBy } : {}) })) } }
        : {}),
      theme: project.manifest.themes?.map((t) => t.name).join(", ") || undefined,
      frames: framesOf(entry.id),
      issueTypes: ISSUES.map((t) => ({ id: t.id, title: t.title, route: t.route, policies: t.policies, ...(t.spec.actions.some((o) => o.action === "edit") ? { byHand: true } : {}) })),
    }
  }, [project, entry, notes, fixedNotes, newDesign, fixed, checkedAt, editCheck, visualEdits])
}

export function AgentTab(p: Props) {
  const { project, entry } = p
  const id = project.manifest.id
  const key = draftKey(entry.id)
  const [view, setView] = useState<AgentView | null>(null)
  const [text, setText] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const context = useAgentContext(p)
  const box = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)

  const load = useCallback(
    () =>
      fetch(`/__canvas/agent?project=${encodeURIComponent(id)}&entry=${encodeURIComponent(key)}`)
        .then((r) => r.json())
        .then((v: AgentView) => setView(v), () => {}),
    [id, key],
  )
  useEffect(() => {
    setView(null)
    setErr(null)
    void load()
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string }) => d.project === id && d.entry === key && void load()
    hot?.on("canvas:agent", on)
    // undo, redo, Autofix or an edit moved its history: the change cards say what is on the canvas now
    hot?.on("canvas:history", on)
    return () => {
      hot?.off("canvas:agent", on)
      hot?.off("canvas:history", on)
    }
  }, [id, key, load])

  const working = view?.state === "working" || sending
  const onBusy = p.onBusy
  // the cloud on the frame only while it changes the component (a change tool running), not while it reads or answers
  const changing = working ? view?.changing : undefined
  useEffect(() => {
    onBusy?.(!!changing)
  }, [changing, onBusy])
  useEffect(() => () => onBusy?.(false), [onBusy])
  // the newest message in view: the panel's own scrolling area only (scrollIntoView would move the panel's header too)
  useEffect(() => {
    const area = end.current?.closest<HTMLElement>(".overflow-y-auto")
    if (area && view?.items.length) area.scrollTop = area.scrollHeight
  }, [view?.items.length, working])

  // asked from Checks (or opened from the Audit): the message is ready, the person adds their guidance and sends it.
  // Opened from the Audit, the findings may arrive after the tab: the message follows them until the person types.
  const auto = useRef("")
  const asked = p.ask ? askFor(p.ask.kind, p.notes, entry.title) : ""
  useEffect(() => {
    if (!p.ask) return
    auto.current = asked
    setText(asked)
    setTimeout(() => box.current?.focus({ preventScroll: true }), 50)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.ask])
  useEffect(() => {
    if (!p.ask || asked === auto.current) return
    setText((t) => (t === auto.current ? asked : t))
    auto.current = asked
  }, [asked, p.ask])

  // what the canvas knows (the findings, where it draws it), sent when the tab opens and again whenever the canvas
  // re-checks: "What the agent knows" shows it, and the agent's read_state sees it, even mid-turn
  const notesKey = JSON.stringify([p.notes.map((n) => n.text), p.fixed, p.checkedAt, p.editCheck?.at, p.editCheck?.worse.map((f) => `${f.check} on ${f.what}`), p.visualEdits])
  const has = !!view?.items.length
  useEffect(() => {
    const t = setTimeout(() => void post("/__canvas/agent/context", { project: id, entry: key, context: context() }).then((v: AgentView) => setView((was) => (was ? { ...was, knows: v.knows } : v)), () => {}), 1200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesKey, id, key])

  const send = async (message: string) => {
    const m = message.trim()
    if (!m || working) return
    setErr(null)
    setSending(true)
    try {
      setView(await post("/__canvas/agent", { project: id, entry: key, text: m, context: context() }))
      setText("")
    } catch (e) {
      const msg = String((e as Error).message)
      setErr(msg === "claude-cli-missing" ? "Claude Code is not on this Mac." : msg)
    } finally {
      setSending(false)
    }
  }
  const act = (url: string, body: Record<string, unknown> = {}) => post(url, { project: id, entry: key, ...body }).then((v) => v && "items" in v && setView(v as AgentView), (e) => setErr(String((e as Error).message)))

  if (!view) return <p className="text-muted-foreground flex items-center gap-2 text-xs"><LoaderCircle className="size-3.5 animate-spin" /> Opening the design agent…</p>
  if (!view.available)
    return (
      <div className="bg-muted/60 rounded-lg p-3 text-xs leading-relaxed">
        <p className="font-medium">The design agent needs Claude Code on this Mac</p>
        <p className="text-muted-foreground mt-1">
          It runs on your own Claude. Run <code className="font-mono">claude</code> in a terminal once and sign in, then open this tab again.
        </p>
      </div>
    )

  const regenerate = "Regenerate it with the library's components"
  const suggestions = [
    ...(p.redesign ? [regenerate] : []),
    ...(p.notes.length ? ["What would you do about these findings?"] : []),
    "Explore two or three options",
    ...(p.notes.length ? ["Fix what Autofix can, then tell me what's left"] : []),
    ...(p.redesign ? [] : [regenerate]),
  ]
  return (
    <div className="flex flex-col gap-3" data-agent>
      <header className="flex items-center gap-2">
        <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full"><Bot className="size-4" /></span>
        <b className="text-xs font-semibold">Design agent</b>
      </header>

      <Section title="What it knows" count={view.knows.length || 8}>
        {view.knows.length ? (
          <ul className="space-y-1.5">
            {view.knows.map((k) => (
              <li key={k.label} className="flex gap-2 text-xs leading-snug">
                {k.ok ? <Check className="text-success mt-0.5 size-3 shrink-0" /> : <CircleAlert className="text-warning mt-0.5 size-3 shrink-0" />}
                <span><b className="font-medium">{k.label}</b> <span className="text-muted-foreground">{k.detail}</span></span>
              </li>
            ))}
          </ul>
        ) : (
          <KnowsBefore notes={p.notes.length} fixed={p.fixed} title={entry.title} />
        )}
      </Section>

      <Section title="What it can do" count={view.tools.filter((t) => t.available).length}>
        <ul className="space-y-1.5">
          {view.tools.map((t) => (
            <li key={t.name} className={cn("flex gap-2 text-xs leading-snug", !t.available && "opacity-60")}>
              <ToolIcon tool={t.name} className="mt-0.5 size-3 shrink-0" />
              <span>
                <b className="font-medium">{t.label}</b>
                {t.changes && <span className="text-primary"> · makes a version you can undo</span>} <span className="text-muted-foreground">{t.what}</span>
                {!t.available && <span className="text-warning block">{t.why}</span>}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs font-medium">It never</p>
        <ul className="text-muted-foreground mt-1 space-y-1 text-xs">
          {AGENT_NEVER.map((n) => (
            <li key={n} className="flex gap-2"><Ban className="mt-0.5 size-3 shrink-0" />{n}</li>
          ))}
        </ul>
      </Section>

      {has && (
        <ol className="space-y-2.5" aria-label="Conversation with the design agent" aria-live="polite">
          {view.items.map((it, i) => (
            <Item key={i} item={it} project={id} entry={key} last={lastChange(view.items) === it} working={working} onTry={(o) => void send(`Try option ${o.id}: ${o.title}`)} act={act} />
          ))}
        </ol>
      )}
      {working && (
        <p className="text-primary flex items-center gap-2 text-xs">
          <LoaderCircle className="size-3.5 animate-spin" /> {changing ? `${changing}…` : "Working…"}
          <Button variant="quiet" size="xs" className="ml-auto" onClick={() => void act("/__canvas/agent/stop")}>
            <Square className="size-3" /> Stop
          </Button>
        </p>
      )}
      <div ref={end} />

      <div className="space-y-2">
        {!working && !text && (
          <ul aria-label="Suggested questions" className="bg-muted/40 divide-y overflow-hidden rounded-lg border">
            {suggestions.map((s) => (
              <li key={s}>
                <button onClick={() => (setText(s), box.current?.focus({ preventScroll: true }))} className="group hover:bg-background focus-visible:bg-background flex w-full items-center gap-2 px-2.5 py-2 text-left text-xs outline-none">
                  <Lightbulb className="text-primary size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">{s}</span>
                  <ArrowUpRight className="text-muted-foreground size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className="block">
          <span className="sr-only">Message to the design agent</span>
          <Textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) (e.preventDefault(), void send(text))
            }}
            rows={2}
            placeholder={has ? "Reply, or guide it: “use the sea colour”, “try B”, “undo that”…" : "Ask, or guide it: “fix this by changing the background”, “explore a couple of fixes”…"}
            className="w-full resize-y px-2.5 py-2 text-ui"
          />
        </label>
        <div className="flex items-center gap-2">
          <Button size="sm" disabled={working || !text.trim()} onClick={() => void send(text)}>
            {sending ? <LoaderCircle className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Send
          </Button>
          <span className="text-muted-foreground text-xs">Enter sends</span>
          {has && !working && (
            <Button variant="link-quiet" size="inline" className="ml-auto text-xs" onClick={() => void act("/__canvas/agent/reset")} title="Start again: the agent forgets this conversation. Its versions stay in the component's history.">
              <RotateCcw className="size-3" /> New conversation
            </Button>
          )}
        </div>
        {err && <p className="text-xs text-danger">{err}</p>}
        {view.costUsd !== undefined && <p className="text-muted-foreground text-2xs">This conversation has cost about ${view.costUsd.toFixed(2)} of your Claude usage.</p>}
      </div>
    </div>
  )
}

/** The agent is asked for plain text; what it still marks as bold is shown bold, not as asterisks. */
const plain = (t: string) => t.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i} className="font-semibold">{part}</b> : part))

/**
 * The request "Ask the agent" in Checks puts in the box, for the person to send or add to: the findings themselves, of
 * that kind, so it reads well for any kind (the spec gives the agent every kind without an automatic fix).
 */
export function askFor(kind: string | undefined, notes: Note[], title: string): string {
  const type = ISSUES.find((x) => x.id === kind)
  const list = notes.filter((n) => (kind === "other" ? (issueOf(n)?.id ?? "other") === "other" : !kind || issueOf(n)?.id === kind))
  const shown = list.slice(0, 4).map((n) => `- ${n.text.replace(/^Accessibility: /, "")}`)
  const more = list.length > 4 ? [`- and ${list.length - 4} more of this kind`] : []
  if (kind === "other")
    return [`${list.length === 1 ? "This note on" : "These notes on"} ${title} have no automatic fix:`, ...shown, ...more, "Is it a real problem? If it is, how would you fix it?"].join("\n")
  const head = `Fix ${list.length === 1 ? "this finding" : "these findings"} on ${title}${type ? ` (${type.title}${list.length > 1 ? `, ${list.length}` : ""})` : ""}:`
  return [head, ...shown, ...more, "Use the theme's tokens and the library's components. If there is a real choice, show me the options first."].join("\n")
}

const lastChange = (items: AgentItem[]) => [...items].reverse().find((i) => i.kind === "change" && !i.undone)

function Section({ title, count, defaultOpen, children }: { title: string; count: number; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen)
  useEffect(() => {
    setOpen(!!defaultOpen)
  }, [defaultOpen])
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-lg border">
      <CollapsibleTrigger className="hover:bg-accent/50 flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium">
        <ChevronRight className={cn("text-muted-foreground size-3.5 transition-transform", open && "rotate-90")} />
        {title}
        <span className="text-muted-foreground tabular-nums">{count}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t px-2.5 py-2">{children}</CollapsibleContent>
    </Collapsible>
  )
}

/** Before the first message the server has no context yet: what it will be given, from what the panel knows. */
function KnowsBefore({ notes, fixed, title }: { notes: number; fixed: boolean; title: string }) {
  const lines = [
    ["The component", `${title}, selected on the canvas`],
    ["Its code", fixed ? "The fix on the canvas" : "A copy of the repo's"],
    ["Its versions", "Who made each, and which one is shown"],
    ["Its open findings", `${notes}, each with its issue type`],
    ["The theme and library", "Its tokens and components"],
    ["The fix policies", "This project's choices"],
    ["The fix spec", "What can be done about each kind of problem"],
    ["A picture of the frame", "When it looks"],
  ]
  return (
    <ul className="space-y-1.5">
      {lines.map(([l, d]) => (
        <li key={l} className="flex gap-2 text-xs leading-snug">
          <Check className="text-success mt-0.5 size-3 shrink-0" />
          <span><b className="font-medium">{l}</b> <span className="text-muted-foreground">{d}</span></span>
        </li>
      ))}
    </ul>
  )
}

function ToolIcon({ tool, className }: { tool: AgentToolName; className?: string }) {
  const I = { read_spec: BookOpen, read_state: ListChecks, read_code: FileCode2, read_layers: Layers, read_library: BookOpen, look: Eye, autofix: Wand2, edit: PenTool, write_code: FileCode2, undo: Undo2, propose: Lightbulb, cannot: Ban }[tool] ?? Bot
  return <I className={className} />
}

function Item({ item, project, entry, last, working, onTry, act }: { item: AgentItem; project: string; entry: string; last: boolean; working: boolean; onTry: (o: { id: string; title: string }) => void; act: (url: string, body?: Record<string, unknown>) => Promise<unknown> }) {
  const [big, setBig] = useState(false)
  switch (item.kind) {
    case "you":
      return <li className="bg-muted ml-6 rounded-lg px-2.5 py-1.5 text-ui whitespace-pre-wrap">{item.text}</li>
    case "agent":
      return (
        <li className="flex gap-2 text-ui leading-snug">
          <Bot className="text-primary mt-0.5 size-3.5 shrink-0" />
          <span className="min-w-0 whitespace-pre-wrap">{plain(item.text)}</span>
        </li>
      )
    case "tool":
      return (
        <li className={cn("text-muted-foreground ml-5 text-xs", !item.ok && "text-warning")}>
          <span className="flex items-center gap-1.5"><ToolIcon tool={item.tool} className="size-3 shrink-0" /> {item.summary}</span>
          {item.shot && (
            <button onClick={() => setBig((b) => !b)} className="mt-1 block" title={big ? "Smaller" : "Larger"}>
              <img src={`/__canvas/agent/shot?project=${encodeURIComponent(project)}&entry=${encodeURIComponent(entry)}&name=${item.shot}`} alt="What the agent looked at" className={cn("rounded border object-cover object-top", big ? "w-full" : "h-24 w-auto")} />
            </button>
          )}
        </li>
      )
    case "change":
      return (
        <li className={cn("rounded-lg border p-2.5 text-xs", item.undone ? "border-dashed opacity-75" : "border-primary/40 bg-primary/5")}>
          <p className="flex items-center gap-1.5 font-medium">
            <ToolIcon tool={item.tool} className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{item.label}</span>
            {item.version < 0 ? <Badge variant="outline" className="text-2xs" title="Shown on the canvas as visual edits, not in the code: written in at Send to repo, taken back in the Edit tab">Visual edits</Badge> : item.undone ? <Badge variant="outline" className="text-2xs" title="Not in the version the canvas shows (undone, or replaced by a later version)">Undone</Badge> : <Badge variant="brand" className="text-2xs">On the canvas</Badge>}
          </p>
          {!!item.detail.length && (
            <ul className="text-muted-foreground mt-1 space-y-0.5">
              {item.detail.slice(0, 6).map((d, i) => <li key={i}>{d}</li>)}
              {item.detail.length > 6 && <li>and {item.detail.length - 6} more</li>}
            </ul>
          )}
          <div className="mt-1.5 flex gap-2">
            {!item.undone && last && item.version >= 0 && (
              <Button variant="outline" size="xs" disabled={working} onClick={() => void act("/__canvas/agent/version", { id: item.id, action: "undo" })}>
                <Undo2 className="size-3" /> Undo
              </Button>
            )}
            {item.undone && item.kept && (
              <Button variant="outline" size="xs" disabled={working} onClick={() => void act("/__canvas/agent/version", { id: item.id, action: "restore" })} title="Make this version the one on the canvas again">
                <RotateCcw className="size-3" /> Use this again
              </Button>
            )}
          </div>
        </li>
      )
    case "options":
      return (
        <li className="rounded-lg border p-2.5 text-xs">
          <p className="flex items-center gap-1.5 font-medium"><Lightbulb className="text-primary size-3.5" /> {item.intro || "Options"}</p>
          <ul className="mt-1.5 space-y-2">
            {item.options.map((o) => (
              <li key={o.id} className="flex gap-2">
                <span className="bg-muted flex size-5 shrink-0 items-center justify-center rounded-full font-semibold">{o.id}</span>
                <span className="min-w-0 flex-1">
                  <b className="font-medium">{o.title}</b>
                  <span className="text-muted-foreground block">{o.what}</span>
                </span>
                <Button variant="outline" size="xs" disabled={working} onClick={() => onTry(o)}>Try {o.id}</Button>
              </li>
            ))}
          </ul>
        </li>
      )
    case "cannot":
      return (
        <li className="rounded-lg border border-warning/40 bg-warning/5 p-2.5 text-xs">
          <p className="flex items-center gap-1.5 font-medium"><X className="text-warning size-3.5" /> It cannot: {item.asked}</p>
          <p className="mt-1">{item.why}</p>
          {item.instead && <p className="text-muted-foreground mt-1">Instead: {item.instead}</p>}
        </li>
      )
    case "error":
      return <li className="rounded-lg border border-danger/30 bg-danger/5 p-2.5 text-xs text-danger whitespace-pre-wrap">{item.text}</li>
  }
}
