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
export function FlowPanel({ flow, index, player, onClose, children, floating }: { flow: Flow; index: number; player: Player; onClose: () => void; children?: ReactNode; floating?: boolean }) {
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
      {!floating && sheet.handle}
      <header data-drag-handle={floating || undefined} title={floating ? "Drag to move it; double-click to put it back" : undefined} className={cn("flex items-start gap-2 px-3 pt-3 pb-2", floating && "cursor-grab [[data-dragging]_&]:cursor-grabbing")}>
        {floating && <GripVertical className="text-muted-foreground/60 -ml-1 mt-1 size-4 shrink-0" aria-hidden />}
        <div className="min-w-0 flex-1">
          <h2 className="text-ui leading-snug font-semibold">
            <span className="text-muted-foreground mr-1.5 tabular-nums" aria-hidden>{index}</span>
            <span className="sr-only">Journey {index}: </span>
            {flow.title}
          </h2>
          <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs leading-snug" title={flow.goal}>{flow.goal}</p>
        </div>
        <Button variant="quiet" size="icon-sm" onClick={onClose} aria-label="Stop following this journey">
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto px-3 pb-3">
        <section aria-label="Play">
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

/** What the journey asks of the user, in one line: clicks, fields to fill, and screens. */
export function FrictionSection({ flow, all }: { flow: Flow; all: Friction[] }) {
  const me = all.find((x) => x.flow === flow.id)
  if (!me) return null
  const stats = [
    { n: me.presses, label: me.presses === 1 ? "click" : "clicks" },
    { n: me.fields, label: me.fields === 1 ? "field" : "fields", title: "Fields to fill. They count once their screens have loaded." },
    { n: flow.screens.length, label: flow.screens.length === 1 ? "screen" : "screens" },
  ]
  return (
    <p className="bg-muted/50 text-muted-foreground flex justify-between rounded-lg px-3 py-1.5 text-xs" aria-label="Effort">
      {stats.map((x) => (
        <span key={x.label} title={x.title}>
          <span className="text-foreground text-ui font-semibold tabular-nums">{x.n}</span> {x.label}
        </span>
      ))}
    </p>
  )
}
