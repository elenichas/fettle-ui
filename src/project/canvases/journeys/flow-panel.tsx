/**
 * The picked flow's panel on Journeys (when no screen is selected): its goal, Play, every step with what playing it
 * did, and the flow's own findings.
 */
import { motion } from "motion/react"
import { X } from "lucide-react"
import type { ReactNode } from "react"
import type { Flow } from "../flows/flows"
import { Button } from "@/components/ui/button"
import { PlayControls, StepLine, type Player } from "./player"

export function FlowPanel({ flow, index, player, onClose, children }: { flow: Flow; index: number; player: Player; onClose: () => void; children?: ReactNode }) {
  const h = "mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase"
  const { mine, at, status } = player
  return (
    <motion.aside initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }} transition={{ duration: 0.2 }} className="top-canvas bg-background absolute right-3 bottom-3 z-10 flex w-100 flex-col overflow-hidden rounded-xl border shadow-lg max-sm:inset-x-0 max-sm:top-[45dvh]! max-sm:bottom-0 max-sm:w-auto max-sm:rounded-b-none" aria-label={`${flow.title}, flow ${index}`}>
      <header className="flex items-start gap-2 border-b p-4">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">Flow {index} · {flow.screens.length} steps</p>
          <h2 className="text-base font-semibold">{flow.title}</h2>
          <p className="text-muted-foreground mt-0.5 text-xs leading-snug">{flow.goal}</p>
        </div>
        <Button variant="quiet" size="icon-sm" onClick={onClose} aria-label="Stop following this flow">
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section>
          <h3 className={h}>Play</h3>
          <p className="text-muted-foreground mb-2 text-xs leading-snug">Presses through the steps on a live copy of the app, the view following each screen. It stops where a step breaks. No AI.</p>
          <PlayControls player={player} />
          {status === "done" && <p className="text-success mt-2 text-xs font-medium">Played end to end: every step did what the flow says.</p>}
        </section>
        <section>
          <h3 className={h}>Steps</h3>
          <ol className="-mx-2 space-y-0.5">
            {flow.screens.map((s, i) => (
              <StepLine key={s.id} flow={flow} i={i} result={mine[i]} current={status !== "idle" && at === i} />
            ))}
          </ol>
        </section>
        {children}
      </div>
    </motion.aside>
  )
}
