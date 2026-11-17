/**
 * Show or hide the results of the checks on the screens of the User flows and Map canvases (each screen's
 * accessibility chip). Hidden at first, so the screens read as the app; the choice is remembered per canvas.
 */
import { useState } from "react"
import { Accessibility } from "lucide-react"
import { storageKey } from "@/lib/storage"
import { Switch } from "@/components/ui/switch"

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
    <label
      className="hover:bg-accent flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-medium"
      title={on ? "Hide the results of the checks on the screens" : "Show the results of the checks on each screen (accessibility issues, and what to look at by eye)"}
    >
      <Accessibility className="size-4" aria-hidden="true" />
      Checks
      <Switch checked={on} onCheckedChange={set} aria-label="Show the checks on the screens" />
    </label>
  )
}
