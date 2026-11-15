/**
 * Draft fix for OptionRow (components/aspra/ui.tsx:157).
 * - Radio rows are one Tab stop with arrow keys moving inside (roving tabindex): the checked row (or the
 *   first, when none is checked) is tabbable, the others are tabIndex=-1. The library has no OptionGroup, so
 *   the row does the roving itself and callers keep the same props.
 * - Arrow keys / Home / End move focus and select, like a native radio group. Checkbox rows stay separate stops.
 * - Checkbox corner: rounded-[5px] -> rounded-sm (on the radius scale).
 * - Text sizes snapped to the scale: text-[15px] -> text-base, text-[13.5px] -> text-sm, text-[14px] -> text-sm.
 * - Row is min-h-11 (44px touch target); padding and type kept.
 * - Visible focus ring (sea) so keyboard position is clear.
 * - Disabled: optional `disabled` prop uses the native attribute with a muted look (bg-muted, text-ink-3),
 *   not just opacity, and leaves the tab order. Existing callers are unaffected.
 * - State is not by colour alone: the check mark and aria-checked carry it as well as the sea border.
 */
import * as React from "react"
import { Check } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"

export function OptionRow({
  selected,
  onClick,
  title,
  detail,
  aside,
  role = "radio",
  disabled = false,
}: {
  selected: boolean
  onClick: () => void
  title: string
  detail?: string
  aside?: React.ReactNode
  role?: "radio" | "checkbox"
  disabled?: boolean
}) {
  const ref = React.useRef<HTMLButtonElement>(null)
  // A radio group with nothing checked still needs one Tab stop: the first enabled row.
  const [isFallback, setIsFallback] = React.useState(false)

  const radios = React.useCallback(() => {
    const group = ref.current?.closest('[role="radiogroup"]') ?? ref.current?.parentElement
    return group ? Array.from(group.querySelectorAll<HTMLButtonElement>('button[role="radio"]:not(:disabled)')) : []
  }, [])

  React.useEffect(() => {
    if (role !== "radio") return
    const all = radios()
    const none = !all.some((el) => el.getAttribute("aria-checked") === "true")
    setIsFallback(none && all[0] === ref.current)
  })

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (role !== "radio") return
    const all = radios()
    const i = all.indexOf(ref.current as HTMLButtonElement)
    if (i < 0) return
    let next = -1
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = (i + 1) % all.length
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = (i - 1 + all.length) % all.length
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = all.length - 1
    if (next < 0) return
    e.preventDefault()
    all[next].focus()
    all[next].click()
  }

  const tabIndex = role === "radio" ? (selected || isFallback ? 0 : -1) : 0

  return (
    <button
      ref={ref}
      type="button"
      role={role}
      aria-checked={selected}
      disabled={disabled}
      tabIndex={tabIndex}
      onClick={onClick}
      onKeyDown={onKeyDown}
      className={cn(
        "flex min-h-11 w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sea",
        disabled
          ? "cursor-not-allowed bg-muted text-ink-3"
          : selected
            ? "border border-sea bg-sea-wash"
            : "glass hover:bg-white/80",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-5 shrink-0 place-items-center border-2 transition-colors",
          role === "radio" ? "rounded-full" : "rounded-sm",
          selected && !disabled ? "border-sea bg-sea text-white" : "border-ink-3",
          selected && disabled && "border-ink-3 bg-ink-3 text-white",
        )}
      >
        {selected && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-base font-medium", disabled ? "text-ink-3" : "text-ink")}>{title}</span>
        {detail && <span className="mt-0.5 block text-sm leading-snug text-ink-3">{detail}</span>}
      </span>
      {aside && (
        <span className={cn("shrink-0 text-sm font-medium", disabled ? "text-ink-3" : "text-ink-2")}>{aside}</span>
      )}
    </button>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { OptionRow }

const PACE = [
  { id: "slow", title: "Unhurried", detail: "A few things a day, plenty of time between", aside: "3 / day" },
  { id: "steady", title: "Steady", detail: "A morning and an afternoon plan", aside: "5 / day" },
  { id: "full", title: "Full", detail: "Make the most of every day", aside: "7 / day" },
]

const EXTRAS = [
  { id: "spa", title: "Spa session", detail: "Add to the first evening" },
  { id: "dinner", title: "Chef's dinner" },
]

export default function Draft() {
  const [empty, setEmpty] = React.useState<string | null>(null)
  const [pace, setPace] = React.useState<string | null>("steady")
  const [extras, setExtras] = React.useState<string[]>(["spa"])
  const [submitted, setSubmitted] = React.useState(false)

  return (
    <div className="ambient min-h-full p-5">
      <div className="mx-auto flex max-w-md flex-col gap-8">
        <section>
          <h2 className="mb-3 text-base font-semibold text-ink">Empty: nothing chosen</h2>
          <div role="radiogroup" aria-label="Your pace (empty)" className="flex flex-col gap-2">
            {PACE.map((o) => (
              <OptionRow key={o.id} selected={empty === o.id} onClick={() => setEmpty(o.id)} title={o.title} detail={o.detail} />
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-base font-semibold text-ink">Filled: your pace</h2>
          <div role="radiogroup" aria-label="Your pace" className="flex flex-col gap-2">
            {PACE.map((o) => (
              <OptionRow
                key={o.id}
                selected={pace === o.id}
                onClick={() => setPace(o.id)}
                title={o.title}
                detail={o.detail}
                aside={o.aside}
              />
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-base font-semibold text-ink">Checkboxes and after submit</h2>
          <div role="group" aria-label="Extras" className="flex flex-col gap-2">
            {EXTRAS.map((o) => (
              <OptionRow
                key={o.id}
                role="checkbox"
                selected={extras.includes(o.id)}
                onClick={() => setExtras((s) => (s.includes(o.id) ? s.filter((x) => x !== o.id) : [...s, o.id]))}
                title={o.title}
                detail={o.detail}
                disabled={submitted}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setSubmitted(true)}
            disabled={submitted}
            className="mt-3 min-h-11 rounded-full bg-sea px-6 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sea disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-3"
          >
            {submitted ? "Saved" : "Save choices"}
          </button>
        </section>

        <section>
          <h2 className="mb-3 text-base font-semibold text-ink">Disabled</h2>
          <div className="flex flex-col gap-2">
            <OptionRow selected={false} onClick={() => {}} title="Late checkout" detail="Not available for these dates" disabled />
            <OptionRow selected role="checkbox" onClick={() => {}} title="Airport transfer" aside="Included" disabled />
          </div>
        </section>
      </div>
    </div>
  )
}
