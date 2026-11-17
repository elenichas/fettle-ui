/**
 * Show or hide the results of the checks on the screens of the User flows and Map canvases (each screen's
 * accessibility chip). Hidden at first, so the screens read as the app; the choice is remembered per canvas.
 */
import { useState } from "react"
import { Accessibility } from "lucide-react"
import { cn } from "@/lib/utils"
import { storageKey } from "@/lib/storage"
import { Button } from "@/components/ui/button"

const KEY = (canvas: string) => storageKey(canvas, "checks")

export function useChecksShown(canvas: "flows" | "map"): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(KEY(canvas)) === "1"
    } catch {
      return false
    }
  })
  const set = (v: boolean) => {
    setOn(v)
    try {
      localStorage.setItem(KEY(canvas), v ? "1" : "0")
    } catch {
      // not remembered; it still switches
    }
  }
  return [on, set]
}

export function ChecksSwitch({ on, set }: { on: boolean; set: (on: boolean) => void }) {
  return (
    <Button variant="ghost" size="sm"
      role="switch"
      aria-checked={on}
      onClick={() => set(!on)}
      title={on ? "Hide the results of the checks on the screens" : "Show the results of the checks on each screen (accessibility issues, and what to look at by eye)"}
      className={cn("gap-2 px-2", on ? "text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-accent")}
    >
      <Accessibility className="size-4" aria-hidden="true" />
      Checks
      <span className={cn("relative h-4 w-7 rounded-full transition-colors", on ? "bg-foreground" : "bg-muted-foreground/40")} aria-hidden="true">
        <span className={cn("absolute top-0.5 size-3 rounded-full bg-card shadow transition-[left]", on ? "left-3.5" : "left-0.5")} />
      </span>
    </Button>
  )
}
