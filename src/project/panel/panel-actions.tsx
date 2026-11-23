/**
 * The Agent tab: the design agent (agent-panel.tsx), for what the rules cannot fix (Autofix runs from Checks, where the
 * findings are), written instructions for what has no file to draft, and promoting a component to the library. Undo and redo sit in the
 * panel's header (UndoRedo). Every change waits in Send to repo; nothing here writes to the repo.
 */
import { usePanelUndoKeys } from "./editor-structure"
import { useEffect, useState } from "react"
import { ChevronDown, LibraryBig, LoaderCircle, Redo2, Send, Undo2 } from "lucide-react"
import { draftKey } from "@/projects"
import { cn } from "@/lib/utils"
import type { AutofixPreview } from "./panel-checks"
import { openSend } from "../model/outbox"
import { repoApi } from "../model/draft-api"
import { needsRedesign, type Applied } from "../model/review-model"
import { editCheckOf } from "../model/edit-check"
import { openNow, type AutofixReport, type FixProps } from "./fix-step"
import { AgentTab, type AgentAsk } from "./agent-panel"
import type { Note } from "../model/types"
import { Button } from "@/components/ui/button"
import { confirmDialog } from "@/components/confirm"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toSelect, fromSelect } from "@/lib/select"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"

type Props = FixProps & {
  /** A draft file with code exists (hasDraft also covers manual edits and picking). */
  hasCode: boolean
  /** Undo / redo moved to another version: results of the last fix no longer describe what is on screen. */
  onVersion: () => void
  /** What Autofix's rules would change on this version (dry run). */
  preview: AutofixPreview
  /** the open findings, as Checks counts them, and whether the canvas shows the fix: what the agent is told */
  notes: Note[]
  fixedNotes: Note[]
  /** design findings the changes made (on the fix, not on the repo's version) */
  newDesign: Note[]
  /** when the canvas last checked the version shown */
  checkedAt?: number
  fixed: boolean
  /** the components on the canvas, by name: what one draws inside this one is counted on it (model/edit-check.ts) */
  owners?: Record<string, unknown>
  /** "Ask the agent" pressed in Checks, on one kind of problem */
  agentAsk: AgentAsk | null
  onAgentBusy: (busy: boolean) => void
  runAutofix: () => void
  autofixBusy: boolean
  autofixReport: AutofixReport | null
  autofixError: string | null
  applied?: Applied
  onAppliedChanged: () => void
  showOriginal: boolean
  setShowOriginal: (on: boolean) => void
  /** Show the Edit tab, to change it yourself. */
  openEditor: () => void
}

export function ActionsTab(p: Props) {
  const { entry } = p
  const fixable = entry.confidence !== "not-rendered" && import.meta.env.DEV
  const live = !!p.applied && (p.applied.state === "done" || p.applied.state === "running") && !p.applied.retired
  const plan = applyPlan(p)
  return (
    <div className="space-y-4">
      {fixable ? <AgentTab project={p.project} entry={entry} notes={p.notes} fixedNotes={p.fixedNotes} newDesign={p.newDesign} checkedAt={p.checkedAt} editCheck={editCheckOf(p.a11y, p.manual.length > 0 || p.hasCode, { entry, owners: p.owners })} visualEdits={p.manual.length} fixed={p.fixed} ask={p.agentAsk} onBusy={p.onAgentBusy} redesign={needsRedesign(entry, p.a11y)} /> : <p className="text-muted-foreground text-ui">This one is not rendered on the canvas, so it cannot be fixed here. Keep it, or mark it for removal on the canvas.</p>}
      {/* what has no single file to draft (the theme, a refactor): written instructions, followed by Claude when sent */}
      {"blocked" in plan && !p.manual.length && !p.hasCode && !live && (
        <Instruct {...p} />
      )}
      <ul>
        <Promote {...p} live={live} />
      </ul>
    </div>
  )
}

/* ── undo and redo ── */

type HistoryView = { index: number; versions: Array<{ label: string; at: string; original: boolean }> }

/**
 * Undo and redo for a component's fixes, in the panel's header: every fix (Autofix, an AI fix, one taken back) is a
 * version, and these step between them. Shown once there is something to step to.
 */
export function UndoRedo({ project, entry, onDraftsChanged, setShowOriginal, onVersion }: Pick<Props, "project" | "entry" | "onDraftsChanged" | "setShowOriginal" | "onVersion">) {
  const key = draftKey(entry.id)
  const [h, setH] = useState<HistoryView>({ index: 0, versions: [] })
  const load = () => fetch(`/__canvas/history?project=${encodeURIComponent(project.manifest.id)}&entry=${encodeURIComponent(key)}`).then((r) => r.json()).then(setH, () => {})
  useEffect(() => {
    setH({ index: 0, versions: [] })
    load()
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string }) => d.project === project.manifest.id && d.entry === key && load()
    hot?.on("canvas:history", on)
    return () => hot?.off("canvas:history", on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.manifest.id, key])
  const go = async (action: "undo" | "redo") => {
    const next = await fetch("/__canvas/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: project.manifest.id, entry: key, action }) }).then((r) => r.json())
    setH(next)
    setShowOriginal(false)
    onVersion()
    onDraftsChanged()
  }
  // the same with ⌘Z / ⇧⌘Z, outside the Edit tab (whose own undo covers its visual edits too)
  usePanelUndoKeys(entry.id, (dir) => void ((dir === "undo" ? h.index > 0 : h.index < h.versions.length - 1) && go(dir)))
  if (h.versions.length < 2) return null
  const at = h.versions[h.index]
  const back = h.versions[h.index - 1]
  const forward = h.versions[h.index + 1]
  return (
    // the label gives way (truncated, in full on hover) so Undo and Redo always stay inside the panel
    <span className="ml-auto flex min-w-0 items-center gap-1" role="group" aria-label="Undo and redo">
      <span className="text-muted-foreground mr-0.5 flex min-w-0 text-xs tabular-nums" title={h.versions.map((v, i) => `${i === h.index ? "● " : "○ "}${v.label}`).join("\n")}>
        <span className="truncate">{at?.label ?? "Original"}</span>
        <span className="shrink-0">&nbsp;· {h.index + 1}/{h.versions.length}</span>
      </span>
      <Button variant="outline" size="icon-compact" className="shrink-0" disabled={!back} onClick={() => void go("undo")} tooltip={back ? `Undo: back to ${back.label}` : "Nothing to undo"} aria-label="Undo">
        <Undo2 className="size-3.5" />
      </Button>
      <Button variant="outline" size="icon-compact" className="shrink-0" disabled={!forward} onClick={() => void go("redo")} tooltip={forward ? `Redo: ${forward.label}` : "Nothing to redo"} aria-label="Redo">
        <Redo2 className="size-3.5" />
      </Button>
    </span>
  )
}

/* ── apply to the repo ── */

/** What sending this decision to the repo would do, or why there is nothing to send. */
export function applyPlan(p: Pick<Props, "entry" | "decision" | "hasCode" | "manual" | "status">): { kind: "fix" | "new" | "brief"; brief?: string; label: string; removes?: boolean } | { blocked: string } {
  const { entry, decision, hasCode: hasDraft, status } = p
  const d = decision?.status
  // a screen that is one of the app's own pages has a source (its page file) though its entry names none: its fix is a
  // fix to that page, not something new for the library
  const noSource = !entry.where && !/^screen-/.test(entry.id)
  if (d === "deprecate" && entry.proposal) return { blocked: "A dropped proposal was never in the repo: there is nothing to apply." }
  if (d === "deprecate")
    return { kind: "brief", label: "Remove it in the repo", removes: true, brief: `Remove ${entry.title}${entry.where ? ` (${entry.where})` : ""} and every use of it. Where it is used, replace it with what the reviewer says, or remove the use when the screen works without it.${decision?.note ? `\nReviewer: ${decision.note}` : ""}` }
  // a decision to merge it or keep it as a variant is what goes to the repo, with or without a drafted fix: the fix
  // (when there is one) is the version of its code to carry over, not a separate change that drops the decision
  if (d === "merge" || d === "variant")
    return {
      kind: "brief",
      label: d === "merge" ? "Merge it in the repo" : "Make it a variant in the repo",
      brief: `${entry.title}${entry.where ? ` (${entry.where})` : ""}: ${decision?.note || (d === "merge" ? "merge into the canonical component" : "keep as a named variant of the canonical component")}. Update every use.${hasDraft ? ` A fix for ${entry.title} was made on the canvas: its code is the draft in the added directory (${draftKey(entry.id)}.tsx). Carry that version over, not the one in the repo.` : ""}`,
    }
  // the fix on the canvas is what goes, as it is shown
  if (hasDraft) return entry.proposal || noSource ? { kind: "new", label: "Add it to the library" } : { kind: "fix", label: "Send the fix" }
  if (entry.proposal) return { blocked: "There is no code yet. Ask the design agent above to draft it." }
  return { blocked: status === "needs-fix" || status === "regressed" ? "Fix it first (Autofix in Checks, the design agent or the Edit tab); the change then waits in Send to repo." : "Nothing to send: it is as the repo has it." }
}

/**
 * The library file a component would most naturally move into: the one nearest to where it lives now (the longest
 * shared folder path), and among equals the one that already holds the most components.
 */
export function suggestLibraryFile(library: string[], from: string, components: Array<{ name: string; file: string }>): string {
  const shared = (a: string, b: string) => {
    const [x, y] = [a.split("/").slice(0, -1), b.split("/").slice(0, -1)]
    let n = 0
    while (n < x.length && n < y.length && x[n] === y[n]) n++
    return n
  }
  const size = (f: string) => components.filter((c) => c.file === f).length
  return [...library].sort((a, b) => shared(b, from) - shared(a, from) || size(b) - size(a))[0] ?? ""
}

/**
 * A component that lives inside a screen's file (or any file that is not part of the library) can be promoted: moved
 * into a library file and imported from there everywhere it is used. Moving code between files is a change to the
 * repo that rules cannot make, so Claude does it on a branch like any other decision; main then has a new library
 * component, which arrives on Review to be placed on a library page.
 */
function Promote(p: Props & { live: boolean }) {
  const { project, entry } = p
  const library = project.config.library ?? []
  const file = entry.where?.replace(/:\d+$/, "")
  const name = entry.inPlace?.component ?? entry.title
  const scan = project.scan as unknown as { usage?: Array<{ name: string; file: string }>; components?: Array<{ name: string; file: string }> }
  // where it is used now: what the move touches
  const usedIn = [...new Set((scan.usage ?? []).filter((u) => u.name === name).map((u) => u.file))]
  const uses = (scan.usage ?? []).filter((u) => u.name === name).length
  const [to, setTo] = useState(() => suggestLibraryFile(library, file ?? "", scan.components ?? []))
  // a library file that already has a component of this name cannot take another
  const clash = (scan.components ?? []).some((c) => c.file === to && c.name === name)
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // only for code the repo has, outside the library, that is one component (not a screen, a group or a proposal);
  // and not while it has a branch on its way (step 2 shows that one, the promotion included)
  if (p.live || !file || !library.length || library.includes(file) || entry.proposal || /^(screen-|buttons~|themes$)/.test(entry.id) || project.config.kind === "page" || !import.meta.env.DEV) return null
  const go = async () => {
    if (p.hasCode && !(await confirmDialog({ title: `Promote ${name} anyway?`, description: "It has a drafted fix. Promoting moves the code the repo has now: apply the fix first, or it will have to be drafted again after the move.", action: "Promote" }))) return
    setErr(null)
    setBusy(true)
    const brief = `Promote ${name} to the component library. Move it from ${entry.where} into ${to} and export it from there, with whatever it needs that is only its own (types, helpers, constants). In ${file} and every other file that uses it, import it from ${to} instead. Change nothing about how it looks or behaves, and do not rename it. If ${to} already exports something called ${name}, stop and say so instead of overwriting it.`
    repoApi
      .queue(project.manifest.id, { entry: draftKey(entry.id), id: entry.id, title: entry.title, where: entry.where, kind: "brief", brief, note: `Promote ${name} to the library (${to})` })
      .then(() => openSend(), (e) => setErr(String((e as Error).message)))
      .finally(() => setBusy(false))
  }
  return (
    <li className="rounded-xl border">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left">
        <span className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full">
          <LibraryBig className="size-3.5" />
        </span>
        <span className="text-ui font-semibold">Promote to the library</span>
        <span className="text-muted-foreground ml-auto text-xs">Not in the library</span>
        <ChevronDown className={cn("text-muted-foreground size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2 border-t px-3 py-3 text-xs">
          <p className="text-muted-foreground leading-snug">
            {name} is written in <code className="font-mono text-xs">{file}</code>, not in the library. Promoting moves it into a library file and imports it from there everywhere it is used, so every screen shares one version.
          </p>
          <p className="leading-snug">
            {uses ? (
              <>
                Used <b>{uses}</b> time{uses === 1 ? "" : "s"} in {usedIn.length} file{usedIn.length === 1 ? "" : "s"}: <span className="text-muted-foreground font-mono text-xs">{usedIn.slice(0, 4).map((f) => f.split("/").pop()).join(", ")}{usedIn.length > 4 ? `, +${usedIn.length - 4}` : ""}</span>. {usedIn.length > 1 ? "Those files change with it." : "Only its own file changes, besides the library."}
              </>
            ) : (
              <span className="text-warning">The scan finds no use of it. Removing it may be the better decision than promoting it.</span>
            )}
          </p>
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground shrink-0">Into</span>
            <Select value={toSelect(to)} onValueChange={(v) => setTo(fromSelect(v))}>
              <SelectTrigger size="sm" aria-label="The library file it moves into" className="min-w-0 flex-1 font-mono text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {library.map((f) => (
                  <SelectItem key={f} value={String(f)}>{f}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <p className="text-muted-foreground text-xs">
            <Badge variant="brand" className="mr-1 text-2xs">Uses AI</Badge>
            Promoting adds the move to Send to repo; when you send, Claude moves the code on your branch and the repo&apos;s checks run. Once merged, it arrives on Review as a new library component.
          </p>
          {clash && <p className="text-warning">{to.split("/").pop()} already has a component called {name}. Choose another file, or merge the two instead (Shift-click both on the canvas).</p>}
          <Button size="sm" disabled={busy || p.live || clash} onClick={go} title={p.live ? "This component was sent already (step 2): merge its pull request first." : undefined}>
            {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <LibraryBig className="size-3.5" />} Promote {name}
          </Button>
          {err && <p className="text-xs text-danger">{err}</p>}
        </div>
      )}
    </li>
  )
}

/**
 * For what has no single component file to draft (tokens, the type scale, a screen, a refactor): describe the change,
 * and it waits in Send to repo; when sent, Claude makes it on the branch like any other change.
 */
function Instruct(p: Props) {
  const { project, entry } = p
  const [text, setText] = useState("")
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const findings = openNow(p)
  if (!open)
    return (
      <Button variant="link-quiet" size="inline" onClick={() => (setOpen(true), setText(findings.length ? `Fix these findings:\n${findings.map((f) => `- ${f.text.replace(/^Accessibility: /, "")}`).join("\n")}` : ""))} className="mt-2 text-xs">
        Or change it in the repo with written instructions
      </Button>
    )
  const go = () => {
    setErr(null)
    repoApi
      .queue(project.manifest.id, { entry: draftKey(entry.id), id: entry.id, title: entry.title, where: entry.where, kind: "brief", brief: text.trim(), note: text.trim().split("\n")[0].slice(0, 140) })
      .then(() => (setOpen(false), openSend()), (e) => setErr(String((e as Error).message)))
  }
  return (
    <div className="mt-2 space-y-2 rounded-lg border p-2.5">
      <label className="block">
        <span className="text-muted-foreground mb-1 block text-xs">What should change in the repo? It waits in Send to repo; when you send, Claude follows it on your branch.</span>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} className="w-full resize-y px-2.5 py-2 text-xs" />
      </label>
      <div className="flex gap-2">
        <Button size="sm" disabled={!text.trim()} onClick={go}>
          <Send className="size-3.5" /> Add to Send to repo
        </Button>
        <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      {err && <p className="text-xs text-danger">{err}</p>}
    </div>
  )
}
