/**
 * What the badges on the Components canvas mean: a small widget in the bottom-right corner that opens into a legend.
 * The chips are the canvas's own (BadgeView), so the legend looks exactly like the cards. Whether it is open is
 * remembered in this browser.
 */
import { useState } from "react"
import { ChevronDown, Info } from "lucide-react"
import { cn } from "@/lib/utils"
import { BadgeView, type Badge, type Tone } from "./badges"

/** One badge: its chip, a few words, and the full meaning on hover. */
type Row = { b: Badge; short: string; /** the merge chip: outlined, says what went into what */ merge?: boolean }
const row = (tone: Tone, text: string, short: string, means: string): Row => ({ b: { tone, text, hint: means }, short })

const GROUPS: Array<{ title: string; rows: Row[] }> = [
  {
    title: "Where it stands",
    rows: [
      row("purple", "Changed", "not sent", "Fixed, edited or decided on the canvas. It waits in Send to repo."),
      row("purple", "Sending", "writing", "Being written onto the branch you are sending."),
      row("purple", "Sent", "PR open", "In an open pull request. Merge it there; the canvas notices."),
      row("purple", "Merged", "re-checking", "In main; the canvas is rescanning it."),
      row("purple", "Not sent", "cut off", "A send was cut off (the dev server restarted). Send it again."),
    ],
  },
  {
    title: "Decisions",
    rows: [
      { ...row("purple", "dark → sulphur", "merged", "Merged on the canvas: what went → what it went into (two values of a component, or two duplicate components). Hover one on a card for the details."), merge: true },
      row("purple", "To remove", "next send", "Marked for removal: your next Send to repo removes it and its uses."),
      row("purple", "Removed", "gone", "You removed it, and main no longer has it."),
      row("purple", "New", "from main", "Arrived with a commit on main; not reviewed yet."),
    ],
  },
  {
    title: "Checks",
    rows: [
      row("green", "No issues", "all pass", "Checked, and nothing is open."),
      row("red", "2 a11y", "a11y fails", "Accessibility problems on the rendered component."),
      row("red", "Broken", "won't render", "It does not render, so nothing else could be checked."),
      row("red", "5 off the theme", "theme", "Places in the code that use values the theme does not have."),
      row("blue", "3 lint", "code rules", "Design-system rules its code breaks."),
      row("grey", "Not checked", "no data", "Nothing could be measured yet, or it cannot render here."),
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
        <section aria-label="What the badges mean" className="bg-background/95 w-[min(300px,calc(100vw-24px))] rounded-xl border p-2.5 shadow-lg backdrop-blur">
          <header className="mb-1.5 flex items-center gap-1.5">
            <Info className="text-muted-foreground size-3.5" />
            <h2 className="text-[12.5px] font-semibold">Badges</h2>
            <span className="text-muted-foreground text-[11px]">hover for more</span>
            <button onClick={() => setOpen(false)} aria-label="Close the legend" className="text-muted-foreground hover:bg-accent hover:text-foreground ml-auto flex size-5 items-center justify-center rounded">
              <ChevronDown className="size-3.5" />
            </button>
          </header>
          <div className="space-y-1.5">
            {GROUPS.map((g) => (
              <div key={g.title}>
                <h3 className="text-muted-foreground mb-0.5 text-[10px] font-semibold tracking-wide uppercase">{g.title}</h3>
                <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                  {g.rows.map((r) => (
                    <li key={r.b.text} className="flex min-w-0 items-center gap-1" title={r.b.hint}>
                      {r.merge ? (
                        <span className="shrink-0 rounded-full border border-violet-300 bg-violet-50 px-1.5 text-[10.5px] font-semibold whitespace-nowrap text-violet-700">{r.b.text}</span>
                      ) : (
                        <BadgeView b={r.b} className="px-1.5 py-0 text-[10.5px]" />
                      )}
                      <span className="text-muted-foreground truncate text-[10.5px]">{r.short}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div>
              <h3 className="text-muted-foreground mb-0.5 text-[10px] font-semibold tracking-wide uppercase">Outlines</h3>
              <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                <li className="flex items-center gap-1.5" title="Changed or sent: main does not have it yet">
                  <span className="h-3.5 w-6 shrink-0 rounded outline-2 outline-offset-1 outline-amber-400 outline-dashed" aria-hidden />
                  <span className="text-muted-foreground text-[10.5px]">not in main</span>
                </li>
                <li className="flex items-center gap-1.5" title="The frame shows your change, not the repo's code">
                  <span className="h-3.5 w-6 shrink-0 rounded border-2 border-fuchsia-400" aria-hidden />
                  <span className="text-muted-foreground text-[10.5px]">your change</span>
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
