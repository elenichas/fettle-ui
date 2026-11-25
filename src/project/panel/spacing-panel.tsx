/**
 * Wonky Watch (the spacing check), a widget at the bottom of the canvas while a component or screen is selected: on
 * or off, how much is off in it, and Straighten all. What is off shows in red on the canvas, each with its fixes to
 * press right there (padding evened out to one side's number or the other, a gap matched to the others, an element
 * lined up, two pulled apart); "Other…" on one opens a number field right under it. A fix is an edit, undone like any other.
 */
import { useEffect, useState } from "react"
import { CircleCheck, Ruler, Wand2 } from "lucide-react"
import type { ProblemView } from "@/preview/measure"
import { fixSpacing, spacingCheck, useSpacingCheck, type SpacingReport } from "../model/spacing-check"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** The findings the frame of this entry reported last. */
function useSpacingProblems(entry: string): ProblemView[] {
  const [list, setList] = useState<ProblemView[]>([])
  useEffect(() => {
    setList([])
    const on = (e: Event) => {
      const d = (e as CustomEvent<SpacingReport>).detail
      if (d.entry === entry) setList(d.problems)
    }
    addEventListener("fettle:spacing", on)
    return () => removeEventListener("fettle:spacing", on)
  }, [entry])
  return useSpacingCheck() ? list : []
}

export function WonkyWidget({ entry }: { entry: string }) {
  const on = useSpacingCheck()
  const problems = useSpacingProblems(entry)
  const n = problems.length
  return (
    <div role="group" aria-label="Wonky Watch" className="bg-background pointer-events-auto flex max-w-full flex-col overflow-hidden rounded-xl border text-xs shadow-lg">
      <div className="flex items-center gap-1 p-1">
        <Button
          variant="quiet"
          size="xs"
          role="switch"
          aria-checked={on}
          onClick={() => spacingCheck.set(!on)}
          className={cn("gap-1.5 rounded-lg font-semibold", on && "bg-primary/10 text-primary")}
          tooltip={on ? "Turn off: no more spacing overlay or fixes" : "Turn on: point at anything to see its spacing, and what is a pixel or two off shows in red with fixes to press"}
        >
          <Ruler className="size-3.5" /> Wonky Watch
          <span className={cn("relative h-3.5 w-6 rounded-full transition-colors", on ? "bg-primary" : "bg-muted-foreground/30")}>
            <span className={cn("absolute top-0.5 size-2.5 rounded-full bg-white shadow-sm transition-all", on ? "left-3" : "left-0.5")} />
          </span>
        </Button>
        {on && (n ? <span className="text-danger px-1 font-medium tabular-nums">{n} wonky</span> : <span className="text-muted-foreground flex items-center gap-1 px-1"><CircleCheck className="text-success size-3" /> All straight</span>)}
        {on && n > 0 && (
          <Button variant="outline" size="xs" className="h-6 gap-1 rounded-lg px-2" onClick={() => fixSpacing({ entry, id: null })} tooltip={`Straighten all ${n}, each with its first fix. Or press a fix on the canvas. Undo takes them back.`}>
            <Wand2 className="size-3.5" /> Straighten all
          </Button>
        )}
      </div>
    </div>
  )
}
