/**
 * The picked flow's panel on Journeys (when no screen is selected): its goal, Play (where it stopped and why), and the
 * flow's own findings. Its steps are on the map: numbered on the screens, ticked on the arrows Play got through.
 */
import { motion } from "motion/react"
import { GripVertical, X } from "lucide-react"
import type { ReactNode } from "react"
import type { Flow } from "../flows/flows"
import { Button } from "@/components/ui/button"
import { PlayControls, type Player } from "./player"
import type { Friction } from "../flows/experience"
import { cn } from "@/lib/utils"
import { useSheet } from "./sheet"

/** `floating`: held at the start of its journey on the canvas (anchored.tsx), moved by its header; else docked, on a small window. */
export function FlowPanel({ flow, index, player, onClose, children, floating, colour }: { flow: Flow; index: number; player: Player; onClose: () => void; children?: ReactNode; floating?: boolean; colour?: string }) {
  const h = "mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase"
  const { mine, at, status } = player
  const sheet = useSheet()
  const broken = status === "broken" ? mine.find((r) => !r.ok) : undefined
  return (
    <motion.aside
      initial={{ scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.96, opacity: 0 }}
      transition={{ duration: 0.16 }}
      className={cn(
        "bg-background flex flex-col overflow-hidden rounded-xl border shadow-lg",
        floating ? "max-h-full min-h-0" : sheet.className,
      )}
      aria-label={`${flow.title}, journey ${index}`}
    >
      {colour && <span className="h-1.5 shrink-0" style={{ background: colour }} aria-hidden />}
      {!floating && sheet.handle}
      <header data-drag-handle={floating || undefined} title={floating ? "Drag to move it; double-click to put it back" : undefined} className={cn("flex items-start gap-2 border-b p-4", floating && "cursor-grab [[data-dragging]_&]:cursor-grabbing")}>
        {floating && <GripVertical className="text-muted-foreground/60 -ml-1.5 mt-0.5 size-4 shrink-0" aria-hidden />}
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">Journey {index} · {flow.screens.length} steps</p>
          <h2 className="text-base font-semibold">{flow.title}</h2>
          <p className="text-muted-foreground mt-0.5 text-xs leading-snug">{flow.goal}</p>
        </div>
        <Button variant="quiet" size="icon-sm" onClick={onClose} aria-label="Stop following this journey">
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section>
          <h3 className={h}>Play</h3>
          <p className="text-muted-foreground mb-2 text-xs leading-snug">Presses through the steps on a live copy of the app, the view following each screen. It stops where a step breaks. No AI.</p>
          <PlayControls player={player} />
          {/* what Play is doing, said to screen readers as it happens */}
          <p className="sr-only" aria-live="polite">
            {status === "broken" ? `Play stopped at step ${(mine.find((r) => !r.ok)?.index ?? at) + 1}.` : status === "done" ? "Played end to end." : status !== "idle" ? `Step ${at + 1} of ${flow.screens.length}: ${flow.screens[at]?.title ?? ""}.` : ""}
          </p>
          {status === "done" && <p className="text-success mt-2 text-xs font-medium">Played end to end: every step did what the flow says.</p>}
          {broken && (
            <div className="text-danger mt-2 text-xs leading-snug">
              <p className="font-medium">Stopped at step {broken.index + 1}, {flow.screens[broken.index]?.title}</p>
              {broken.broken && <p>{broken.broken.message}</p>}
              {broken.broken?.code && <p className="mt-0.5 font-mono break-all">{broken.broken.code}</p>}
            </div>
          )}
        </section>
        {children}
      </div>
    </motion.aside>
  )
}

/** Presses and fields to fill in this flow, next to the others. */
export function FrictionSection({ flow, all }: { flow: Flow; all: Friction[] }) {
  const me = all.find((x) => x.flow === flow.id)
  if (!me) return null
  const effort = (x: Friction) => x.presses + x.fields
  const sorted = all.map(effort).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  const max = Math.max(1, ...sorted)
  return (
    <section>
      <h3 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Friction</h3>
      <p className="text-ui">
        <span className="font-semibold tabular-nums">{me.presses}</span> press{me.presses === 1 ? "" : "es"} and <span className="font-semibold tabular-nums">{me.fields}</span> field{me.fields === 1 ? "" : "s"} to fill, over {me.steps} steps.
      </p>
      <p className="text-muted-foreground mt-0.5 text-xs">
        {all.length < 2 ? "The only flow, so nothing to compare with." : `A flow here usually takes ${median}. Fields count once their screens have loaded.`}
      </p>
      <div className="mt-2 space-y-1" aria-hidden="true">
        {all.map((x) => (
          <div key={x.flow} className="flex items-center gap-2">
            <span className={`h-1.5 rounded-full ${x.flow === flow.id ? "bg-primary" : "bg-muted-foreground/30"}`} style={{ width: `${(effort(x) / max) * 100}%`, minWidth: 4 }} />
          </div>
        ))}
      </div>
    </section>
  )
}
