/**
 * Decisions made on the canvas, in a small bar above the selected component(s).
 * One selected: Approve (or Approve fix) and Remove. Several (shift-click): keep one and merge the others into it,
 * or keep them all as variants of the first.
 */
import { useState } from "react"
import { Check, Copy, GitBranch, GitMerge, Layers, PenTool, Trash2, Undo2, Wrench } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry, Page } from "./types"
import { placeable, suggestPlacement, targets, type Placements } from "./placements"
import type { Decisions } from "./decisions"
import type { FixType } from "./review-model"
import type { PanelTab } from "./detail-panel"

type Props = {
  project: Project
  entry: Entry
  selection: string[]
  entries: Entry[]
  decisions: Decisions
  hasFix: boolean
  setSelected: (id: string | null) => void
  setPanelTab: (t: PanelTab) => void
  setTab: (t: FixType | null) => void
  placements: Placements
  pages: Page[]
  /** The component is on the Review page: approving it also places it in the library. */
  inReview: boolean
  /** Visual edits (the Edit tab): approved, they go out with the decisions; Apply in repo does not take them. */
  sketch: boolean
  /** The draft's current version: approving records it, and an approval of an older version no longer counts. */
  version?: string
  /** Apply in repo, when it is approved and ready. */
  apply?: () => Promise<void>
  /** Failed live checks on the fix as it is on screen: approving it anyway needs a second thought. */
  failing?: number
}

const pill = "flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium transition-colors"

export function CanvasActions({ entry, selection, entries, decisions, hasFix, setSelected, setPanelTab, placements, pages, inReview, sketch, version, apply, failing }: Props) {
  const d = decisions.get(entry.id)
  const [placing, setPlacing] = useState<string | null>(null)
  const options = targets(pages)
  const value = (t: { page: string; section: string }) => `${t.page}::${t.section}`
  const placement = placements.get(entry.id)
  // one row at any zoom (the label it sits in narrows as you zoom out): it may run past the frame, never wrap into a blob
  const bar = (children: React.ReactNode) => <div className="bg-background inline-flex w-max flex-nowrap items-center gap-1 rounded-full border p-1 whitespace-nowrap shadow-md">{children}</div>

  if (selection.length < 2) {
    const approveAs = hasFix ? "apply-fix" : "approved"
    const approved = (d?.status === "apply-fix" || d?.status === "approved") && (!hasFix || !version || d?.version === version)
    const removed = d?.status === "deprecate"
    const confirmPlace = () => {
      const [page, section] = (placing ?? "").split("::")
      if (!approved) decisions.set(entry.id, approveAs, undefined, undefined, version)
      placements.place({ id: entry.id, title: entry.title.replace(/ · new$/, ""), where: entry.where, page, section })
      setPlacing(null)
      setSelected(null)
    }
    if (placing !== null)
      return bar(
        <>
          <span className="px-1.5 text-[12px] font-semibold">Add to</span>
          <select value={placing} onChange={(e) => setPlacing(e.target.value)} className="h-7 rounded-full border bg-transparent px-2 text-[12px]" aria-label="Where it goes in the library">
            {options.map((o) => (
              <option key={value(o)} value={value(o)}>
                {o.pageTitle} › {o.section}
              </option>
            ))}
          </select>
          <button onClick={confirmPlace} className={cn(pill, "bg-emerald-600 text-white")}>
            <Check className="size-3.5" /> Approve and add
          </button>
          <button onClick={() => setPlacing(null)} className={cn(pill, "text-muted-foreground hover:bg-accent")}>
            Cancel
          </button>
        </>,
      )
    return bar(
      <>
        <button
          onClick={() => {
            if (approved) {
              decisions.set(entry.id, null)
              if (placement) placements.unplace(entry.id)
            } else if (hasFix && failing && !confirm(`The fix still fails ${failing} automated check${failing > 1 ? "s" : ""} (see Checks). Approve it anyway?`)) {
              return
            } else if (inReview && placeable(entry)) setPlacing(value(suggestPlacement(entry, pages)))
            else decisions.set(entry.id, approveAs, undefined, undefined, version)
          }}
          className={cn(pill, "disabled:opacity-40", approved ? "bg-emerald-600 text-white" : "hover:bg-emerald-50 hover:text-emerald-800")}
          title={sketch && !approved ? "Approve the visual edits: they go out with the decisions (export, agent brief)" : approved && placement ? "Undo: un-approve and move it back to Review" : undefined}
        >
          <Check className="size-3.5" /> {approved ? (hasFix ? "Fix approved" : "Approved") : hasFix ? "Approve fix" : "Approve"}
        </button>
        {approved && apply && !inReview && (
          <button onClick={() => void apply()} className={cn(pill, "bg-foreground text-background")} title="Claude makes the change on a branch of the repo, then its checks run">
            <GitBranch className="size-3.5" /> Apply in repo
          </button>
        )}
        {approved && inReview && placeable(entry) && !placement && (
          <button onClick={() => setPlacing(value(suggestPlacement(entry, pages)))} className={cn(pill, "bg-foreground text-background")} title="Move it out of Review onto a library page">
            <Layers className="size-3.5" /> Add to library
          </button>
        )}
        {placement && (
          <select
            value={value(placement)}
            onChange={(e) => {
              const [page, section] = e.target.value.split("::")
              placements.place({ ...placement, page, section })
            }}
            className="text-muted-foreground h-7 max-w-44 rounded-full border bg-transparent px-2 text-[12px]"
            aria-label="Move to"
            title="Move to another page or section"
          >
            {options.map((o) => (
              <option key={value(o)} value={value(o)}>
                {o.pageTitle} › {o.section}
              </option>
            ))}
          </select>
        )}
        {placement && (
          <button onClick={() => (placements.unplace(entry.id), decisions.set(entry.id, null))} className={cn(pill, "text-muted-foreground hover:bg-accent")} title="Un-approve and move it back to Review">
            <Undo2 className="size-3.5" /> Back to review
          </button>
        )}
        <button onClick={() => setPanelTab("actions")} className={cn(pill, "text-muted-foreground hover:bg-accent hover:text-foreground")} title="Fix it (Shift-click another component to compare the two)">
          <Wrench className="size-3.5" /> Fix
        </button>
        <button onClick={() => setPanelTab("edit")} className={cn(pill, "text-muted-foreground hover:bg-accent hover:text-foreground")} title="Change it yourself, and measure its spacing: the Edit tab">
          <PenTool className="size-3.5" /> Edit
        </button>
        {/* away from Approve: marking for removal is a decision the repo acts on */}
        <span className="bg-border mx-0.5 h-4 w-px" />
        <button onClick={() => decisions.set(entry.id, removed ? null : "deprecate")} className={cn(pill, removed ? "bg-red-600 text-white" : "text-muted-foreground hover:bg-red-50 hover:text-red-700")} title={removed ? "Undo: keep it" : entry.proposal ? "Drop this proposal" : "Mark it for removal: Apply in repo would then remove it and its uses. Press again to undo."}>
          <Trash2 className="size-3.5" /> {entry.proposal ? (removed ? "Dropped" : "Drop") : removed ? "Marked for removal" : "Remove"}
        </button>
      </>,
    )
  }

  const picked = selection.map((id) => entries.find((e) => e.id === id)).filter((e): e is Entry => !!e)
  const [first, ...rest] = picked
  const keep = (winner: Entry) => {
    decisions.set(winner.id, "approved")
    for (const e of picked) if (e.id !== winner.id) decisions.set(e.id, "merge", `Merge into ${winner.title}`, winner.id)
  }
  const variants = () => {
    decisions.set(first.id, "approved")
    for (const e of rest) decisions.set(e.id, "variant", `Keep as a variant of ${first.title}`, first.id)
  }
  const winner = (e: Entry) => decisions.get(e.id)?.status === "approved" && picked.every((x) => x.id === e.id || decisions.get(x.id)?.target === e.id)
  return bar(
    <>
      <span className="px-1.5 text-[12px] font-semibold">Compare {picked.length}</span>
      {picked.map((e, i) => (
        <button key={e.id} onClick={() => keep(e)} className={cn(pill, winner(e) && decisions.get(rest[0]?.id)?.status === "merge" ? "bg-emerald-600 text-white" : "hover:bg-emerald-50 hover:text-emerald-800")} title={`Keep ${e.title}; merge the others into it`}>
          <GitMerge className="size-3.5" /> Keep {String.fromCharCode(65 + i)}
          <span className="max-w-28 truncate font-normal opacity-70">· {e.title}</span>
        </button>
      ))}
      <button onClick={variants} className={cn(pill, rest.every((e) => decisions.get(e.id)?.status === "variant") ? "bg-sky-600 text-white" : "hover:bg-sky-50 hover:text-sky-800")} title="Keep them all; the others become named variants of A">
        <Layers className="size-3.5" /> Keep all as variants
      </button>
      <span className="text-muted-foreground flex items-center gap-1 px-1.5 text-[12px]">
        <Copy className="size-3" /> A is {first.title}
      </span>
    </>,
  )
}
