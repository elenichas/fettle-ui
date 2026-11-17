/**
 * Decisions made on the canvas, in a small bar above the selected component(s).
 * One selected: Fix, Edit and Remove (and Approve on the Review page, which accepts a new component into the library). Several (shift-click): keep one and merge the others into it,
 * or keep them all as variants of the first.
 */
import { useState } from "react"
import { Check, Layers, PenTool, Trash2, Undo2, Wrench } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry, Page } from "./types"
import { placeable, suggestPlacement, targets, type Placements } from "./placements"
import type { Decisions } from "./decisions"
import type { FixType } from "./review-model"
import type { PanelTab } from "./detail-panel"
import { Button } from "@/components/ui/button"
import { confirmDialog } from "@/components/confirm"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toSelect, fromSelect } from "@/lib/select"

type Props = {
  project: Project
  entry: Entry
  selection: string[]
  decisions: Decisions
  hasFix: boolean
  setSelected: (id: string | null) => void
  setPanelTab: (t: PanelTab) => void
  setTab: (t: FixType | null) => void
  placements: Placements
  pages: Page[]
  /** The component is on the Review page: approving it also places it in the library. */
  inReview: boolean
  /** The draft's current version: approving records it, and an approval of an older version no longer counts. */
  version?: string
  /** Failed live checks on the fix as it is on screen: approving it anyway needs a second thought. */
  failing?: number
}


export function CanvasActions({ entry, selection, decisions, hasFix, setSelected, setPanelTab, placements, pages, inReview, version, failing }: Props) {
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
          <span className="px-1.5 text-xs font-semibold">Add to</span>
          <Select value={toSelect(placing)} onValueChange={(v) => setPlacing(fromSelect(v))}>
            <SelectTrigger size="sm" aria-label="Where it goes in the library" className="text-xs data-[size=sm]:h-7">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={value(o)} value={String(value(o))}>
                  {o.pageTitle} › {o.section}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="compact" onClick={confirmPlace} className={cn("gap-1 rounded-full px-2.5 text-xs", "bg-success text-on-status")}>
            <Check className="size-3.5" /> Approve and add
          </Button>
          <Button variant="ghost" size="compact" onClick={() => setPlacing(null)} className={cn("gap-1 rounded-full px-2.5 text-xs", "text-muted-foreground hover:bg-accent")}>
            Cancel
          </Button>
        </>,
      )
    return bar(
      <>
        {/* on Review, approving accepts a new component into the library; elsewhere a change needs no approval: it waits in Send to repo */}
        {(inReview || !!placement) && (
          <Button variant="ghost" size="compact"
            onClick={async () => {
              if (approved) {
                decisions.set(entry.id, null)
                if (placement) placements.unplace(entry.id)
              } else if (hasFix && failing && !(await confirmDialog({ title: "Approve it anyway?", description: `The fix still fails ${failing} automated check${failing > 1 ? "s" : ""} (see Checks).`, action: "Approve" }))) {
                return
              } else if (inReview && placeable(entry)) setPlacing(value(suggestPlacement(entry, pages)))
              else decisions.set(entry.id, approveAs, undefined, undefined, version)
            }}
            className={cn("gap-1 rounded-full px-2.5 text-xs", "disabled:opacity-40", approved ? "bg-success text-on-status" : "hover:bg-success/5 hover:text-success")}
            title={approved && placement ? "Undo: un-approve and move it back to Review" : approved ? "Approved into the library. Press to undo." : "Approve it into the library"}
          >
            <Check className="size-3.5" /> {approved ? "Approved" : "Approve"}
          </Button>
        )}
        {approved && inReview && placeable(entry) && !placement && (
          <Button variant="ghost" size="compact" onClick={() => setPlacing(value(suggestPlacement(entry, pages)))} className={cn("gap-1 rounded-full px-2.5 text-xs", "bg-primary text-primary-foreground")} title="Move it out of Review onto a library page">
            <Layers className="size-3.5" /> Add to library
          </Button>
        )}
        {placement && (
          <Select value={toSelect(value(placement))} onValueChange={(v) => {
              const [page, section] = fromSelect(v).split("::")
              placements.place({ ...placement, page, section })
            }}>
            <SelectTrigger size="sm" aria-label="Move to" title="Move to another page or section" className="text-muted-foreground max-w-44 text-xs data-[size=sm]:h-7">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={value(o)} value={String(value(o))}>
                  {o.pageTitle} › {o.section}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {placement && (
          <Button variant="ghost" size="compact" onClick={() => (placements.unplace(entry.id), decisions.set(entry.id, null))} className={cn("gap-1 rounded-full px-2.5 text-xs", "text-muted-foreground hover:bg-accent")} title="Un-approve and move it back to Review">
            <Undo2 className="size-3.5" /> Back to review
          </Button>
        )}
        <Button variant="ghost" size="compact" onClick={() => setPanelTab("actions")} className={cn("gap-1 rounded-full px-2.5 text-xs", "text-muted-foreground hover:bg-accent hover:text-foreground")} title="Fix it (Shift-click another component to compare the two)">
          <Wrench className="size-3.5" /> Fix
        </Button>
        <Button variant="ghost" size="compact" onClick={() => setPanelTab("edit")} className={cn("gap-1 rounded-full px-2.5 text-xs", "text-muted-foreground hover:bg-accent hover:text-foreground")} title="Change it yourself, and measure its spacing: the Edit tab">
          <PenTool className="size-3.5" /> Edit
        </Button>
        {/* away from Approve: marking for removal is a decision the repo acts on */}
        <span className="bg-border mx-0.5 h-4 w-px" />
        <Button variant="ghost" size="compact" onClick={() => decisions.set(entry.id, removed ? null : "deprecate")} className={cn("gap-1 rounded-full px-2.5 text-xs", removed ? "bg-danger text-on-status" : "text-muted-foreground hover:bg-danger/5 hover:text-danger")} title={removed ? "Undo: keep it" : "Mark it for removal: your next Send to repo removes it and its uses. Press again to undo."}>
          <Trash2 className="size-3.5" /> {removed ? "Marked for removal" : "Remove"}
        </Button>
      </>,
    )
  }

  // several selected: nothing to do across components here (merging is in the Variants tab and for duplicates)
  return null
}
