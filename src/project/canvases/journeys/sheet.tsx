/**
 * On a phone, a Journeys card is a sheet at the bottom of the window: low at first (its title and first section, so
 * the canvas stays in view), taller with its handle. On a wider window the cards sit beside their screen instead
 * (anchored.tsx), and this is not used.
 */
import { useState } from "react"
import { cn } from "@/lib/utils"

/** Docked at the side on a tablet; a sheet at the bottom on a phone. */
const DOCKED = "top-canvas absolute right-3 bottom-3 z-10 w-100 max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto! max-sm:w-auto max-sm:rounded-b-none"

export function useSheet() {
  const [tall, setTall] = useState(false)
  return {
    className: cn(DOCKED, tall ? "max-sm:h-[85dvh]" : "max-sm:h-[38dvh]"),
    handle: (
      <button type="button" onClick={() => setTall((t) => !t)} aria-expanded={tall} aria-label={tall ? "Show less of this card" : "Show all of this card"} className="grid h-6 w-full shrink-0 place-items-center sm:hidden">
        <span className="bg-muted-foreground/40 h-1.5 w-10 rounded-full" aria-hidden />
      </button>
    ),
  }
}
