/**
 * Short messages over the canvas, for things that happened without you pressing anything: someone else changed the
 * component you have open, or your change replaced theirs. They go away by themselves (errors stay until closed).
 */
import { useSyncExternalStore } from "react"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"

type Notice = { id: number; text: string; tone: "info" | "error" }
let notices: Notice[] = []
let n = 0
const listeners = new Set<() => void>()
const emit = (next: Notice[]) => ((notices = next), listeners.forEach((l) => l()))
const dismiss = (id: number) => emit(notices.filter((x) => x.id !== id))

export function notify(text: string, tone: Notice["tone"] = "info") {
  const id = ++n
  // the same message twice in a row (a burst of edits) shows once
  emit([...notices.filter((x) => x.text !== text), { id, text, tone }].slice(-3))
  if (tone === "info") setTimeout(() => dismiss(id), 6000)
}

export function Notices() {
  const list = useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => notices)
  return (
    <div data-presence-ui onPointerDown={(e) => e.stopPropagation()} role="status" aria-live="polite" style={{ top: "calc(var(--canvas-top, 64px) + 8px)" }} className="absolute left-1/2 z-20 flex w-[min(28rem,calc(100%-32px))] -translate-x-1/2 flex-col gap-2">
      {list.map((x) => (
        <div key={x.id} className={cn("bg-background flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px] shadow-md", x.tone === "error" && "border-red-300 text-red-800")}>
          <p className="min-w-0 flex-1">{x.text}</p>
          <button aria-label="Close" onClick={() => dismiss(x.id)} className="text-muted-foreground hover:text-foreground -mr-1 rounded p-0.5">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
