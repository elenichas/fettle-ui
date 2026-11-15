/**
 * Draft fix for Segmented (components/aspra/ui.tsx:252).
 * - Radio group is one Tab stop with arrow/Home/End keys moving inside (roving tabindex); the checked
 *   option is the stop, or the first one if nothing matches. Why: 2–3 Tab stops per group.
 * - Options are type="button", at least 44px tall (h-11) with a visible focus ring. Why: touch target + keyboard.
 * - gridTemplateColumns moved from an inline style to a class reading the --cols custom property.
 * - text-[13.5px] snapped to text-sm (14px); dark inactive text-white/75 becomes text-white (no faded text).
 * - shadow-[0_1px_3px…] replaced by the theme's shadow-sm.
 * Props are unchanged, so callers do not change.
 */
import * as React from "react"
import { motion } from "framer-motion"
import { cn } from "@repo/arden-house-mobile/lib/utils"
import { EASE } from "@repo/arden-house-mobile/components/aspra/ui"

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  tone = "light",
  disabled = false,
}: {
  value: T
  options: Array<{ id: T; label: string }>
  onChange: (v: T) => void
  label: string
  tone?: "light" | "dark"
  /** Draft-only extra for showing the disabled state; optional, so callers do not change. */
  disabled?: boolean
}) {
  const groupId = React.useId()
  const refs = React.useRef<Array<HTMLButtonElement | null>>([])
  const checkedIndex = options.findIndex((o) => o.id === value)
  const stopIndex = checkedIndex >= 0 ? checkedIndex : 0

  const move = (from: number, delta: number | "first" | "last") => {
    const n = options.length
    const next = delta === "first" ? 0 : delta === "last" ? n - 1 : (from + delta + n) % n
    onChange(options[next].id)
    refs.current[next]?.focus()
  }

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        e.preventDefault()
        move(i, 1)
        break
      case "ArrowLeft":
      case "ArrowUp":
        e.preventDefault()
        move(i, -1)
        break
      case "Home":
        e.preventDefault()
        move(i, "first")
        break
      case "End":
        e.preventDefault()
        move(i, "last")
        break
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={{ "--cols": options.length } as React.CSSProperties}
      className={cn(
        "relative grid grid-cols-[repeat(var(--cols),minmax(0,1fr))] rounded-full p-1",
        tone === "light" ? "border border-white/70 bg-white/45 backdrop-blur-md" : "bg-white/10 backdrop-blur-md",
      )}
    >
      {options.map((o, i) => {
        const active = o.id === value
        return (
          <button
            key={o.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={i === stopIndex ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "relative h-11 min-w-11 rounded-full text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-0",
              tone === "light" ? "focus-visible:ring-sea" : "focus-visible:ring-sulphur",
              disabled
                ? "cursor-not-allowed text-ink-3"
                : tone === "light"
                  ? active
                    ? "text-ink"
                    : "text-ink-3"
                  : active
                    ? "text-obsidian"
                    : "text-white",
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${groupId}`}
                transition={{ duration: 0.35, ease: EASE }}
                className={cn("absolute inset-0 rounded-full", tone === "light" ? "bg-white shadow-sm" : "bg-sulphur")}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Segmented }

export default function Draft() {
  const [section, setSection] = React.useState("stay")
  const [mornings, setMornings] = React.useState("early")
  const [pace, setPace] = React.useState<string>("")
  const [dark, setDark] = React.useState("day")

  return (
    <div className="ambient min-h-full p-5">
      <div className="flex flex-col gap-6">
        <Segmented
          label="Preference section"
          value={section}
          onChange={setSection}
          options={[
            { id: "stay", label: "Stay" },
            { id: "dining", label: "Dining" },
            { id: "extras", label: "Extras" },
          ]}
        />
        <Segmented
          label="Mornings"
          value={mornings}
          onChange={setMornings}
          options={[
            { id: "early", label: "Early" },
            { id: "late", label: "Late" },
          ]}
        />
        {/* Empty: nothing chosen yet, the first option holds the Tab stop. */}
        <Segmented
          label="Pace"
          value={pace}
          onChange={setPace}
          options={[
            { id: "slow", label: "Slow" },
            { id: "steady", label: "Steady" },
            { id: "full", label: "Full" },
          ]}
        />
        <Segmented
          label="Disabled example"
          value="early"
          disabled
          onChange={() => {}}
          options={[
            { id: "early", label: "Early" },
            { id: "late", label: "Late" },
          ]}
        />
        <div className="rounded-2xl bg-obsidian p-4">
          <Segmented
            tone="dark"
            label="Time of day"
            value={dark}
            onChange={setDark}
            options={[
              { id: "day", label: "Day" },
              { id: "dusk", label: "Dusk" },
              { id: "night", label: "Night" },
            ]}
          />
        </div>
      </div>
    </div>
  )
}
