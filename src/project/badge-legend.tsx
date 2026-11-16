/**
 * What the badges on the Components canvas mean: a small widget in the bottom-right corner that opens into a legend.
 * The chips are the canvas's own (BadgeView), so the legend looks exactly like the cards. Whether it is open is
 * remembered in this browser.
 */
import { useState } from "react"
import { ChevronDown, Info } from "lucide-react"
import { cn } from "@/lib/utils"
import { BadgeView, type Badge, type Tone } from "./badges"

type Row = { b: Badge; means: string }
const row = (tone: Tone, text: string, means: string): Row => ({ b: { tone, text, hint: means }, means })

const GROUPS: Array<{ title: string; rows: Row[] }> = [
  {
    title: "Where it stands",
    rows: [
      row("purple", "Changed", "Fixed, edited or decided on the canvas. Waits in Send to repo."),
      row("purple", "Sending", "Being written onto the branch you are sending."),
      row("purple", "Sent", "In an open pull request. Merge it there."),
      row("purple", "Merged", "In main; the canvas is re-checking it."),
      row("purple", "Not sent", "The last send left it out. Actions says why."),
    ],
  },
  {
    title: "Decisions",
    rows: [
      row("purple", "Merge", "To be merged into another component."),
      row("purple", "Variant", "To be kept as a variant of another component."),
      row("purple", "To remove", "Marked for removal; your next send removes it."),
      row("purple", "Removed", "Main no longer has it."),
      row("purple", "Flagged", "Sent back to its author."),
    ],
  },
  {
    title: "New things",
    rows: [
      row("purple", "New", "Arrived with a commit on main; not reviewed yet."),
      row("purple", "Proposal", "Drawn on the canvas; no code in the repo yet."),
      row("purple", "Dropped", "A proposal you decided not to build."),
    ],
  },
  {
    title: "What the checks found",
    rows: [
      row("green", "No issues", "Checked, and nothing is open."),
      row("red", "2 a11y", "Accessibility problems on the rendered component."),
      row("red", "Broken", "It does not render, so nothing else was checked."),
      row("red", "5 off the theme", "Values in the code the theme does not have."),
      row("blue", "3 lint", "Design-system rules its code breaks."),
      row("grey", "Not checked", "Nothing could be measured yet, or it cannot render here."),
    ],
  },
]

const KEY = "motioncn:badge-legend"
const readOpen = () => {
  try {
    return localStorage.getItem(KEY) === "1"
  } catch {
    return false
  }
}

export function BadgeLegend({ right = 12 }: { right?: number }) {
  const [open, setOpenState] = useState(readOpen)
  const setOpen = (on: boolean) => {
    setOpenState(on)
    try {
      localStorage.setItem(KEY, on ? "1" : "0")
    } catch {
      // private window: it just is not remembered
    }
  }
  return (
    <div className="absolute bottom-3 z-10 transition-[right] duration-200" style={{ right }}>
      {open ? (
        <section aria-label="What the badges mean" className="bg-background/95 flex max-h-[min(70vh,560px)] w-[min(316px,calc(100vw-24px))] flex-col rounded-xl border shadow-lg backdrop-blur">
          <header className="flex items-center gap-1.5 border-b px-3 py-2">
            <Info className="text-muted-foreground size-3.5" />
            <h2 className="text-[13px] font-semibold">Badges</h2>
            <span className="text-muted-foreground text-[11.5px]">hover one on a card for more</span>
            <button onClick={() => setOpen(false)} aria-label="Close the legend" className="text-muted-foreground hover:bg-accent hover:text-foreground ml-auto flex size-6 items-center justify-center rounded-md">
              <ChevronDown className="size-4" />
            </button>
          </header>
          <div className="min-h-0 space-y-2.5 overflow-y-auto px-3 py-2.5">
            {GROUPS.map((g) => (
              <div key={g.title}>
                <h3 className="text-muted-foreground mb-1 text-[11px] font-semibold tracking-wide uppercase">{g.title}</h3>
                <ul className="space-y-1">
                  {g.rows.map((r) => (
                    <li key={r.b.text} className="grid grid-cols-[108px_1fr] items-start gap-2">
                      <span className="flex">
                        <BadgeView b={r.b} className="text-[11.5px]" />
                      </span>
                      <span className="text-muted-foreground text-[11.5px] leading-snug">{r.means}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div>
              <h3 className="text-muted-foreground mb-1 text-[11px] font-semibold tracking-wide uppercase">Around a component</h3>
              <ul className="space-y-1.5">
                <li className="grid grid-cols-[108px_1fr] items-center gap-2">
                  <span className="h-5 w-16 rounded-md outline-2 outline-offset-2 outline-amber-400 outline-dashed" aria-hidden />
                  <span className="text-muted-foreground text-[11.5px] leading-snug">Not in main yet: changed or sent.</span>
                </li>
                <li className="grid grid-cols-[108px_1fr] items-center gap-2">
                  <span className="h-5 w-16 rounded-md border-2 border-fuchsia-400" aria-hidden />
                  <span className="text-muted-foreground text-[11.5px] leading-snug">Shows your change, not the repo&apos;s code.</span>
                </li>
              </ul>
            </div>
          </div>
        </section>
      ) : (
        <button onClick={() => setOpen(true)} className="bg-background/90 hover:bg-accent flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[12.5px] font-medium shadow-sm backdrop-blur" title="What the badges mean">
          <span className="flex -space-x-0.5" aria-hidden>
            {(["bg-violet-500", "bg-emerald-500", "bg-red-500", "bg-sky-500", "bg-zinc-400"] as const).map((c) => (
              <span key={c} className={cn("ring-background size-2.5 rounded-full ring-2", c)} />
            ))}
          </span>
          Badges
        </button>
      )}
    </div>
  )
}
