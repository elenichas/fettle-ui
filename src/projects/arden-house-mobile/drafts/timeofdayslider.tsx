/**
 * Draft fix for TimeOfDaySlider.
 * Copied from components/viewer/time-of-day.tsx:18. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { motion } from "framer-motion"
import { Sun, Moon } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"

export function TimeOfDaySlider({
  value,
  onChange,
}: {
  value: number
  onChange: (v: number) => void
}) {
  const label =
    value < 0.15
      ? "Morning"
      : value < 0.4
        ? "Midday"
        : value < 0.65
          ? "Golden hour"
          : value < 0.85
            ? "Dusk"
            : "Night"

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.4, ease: [0.22, 0.61, 0.36, 1] }}
      className={cn(
        "fixed bottom-6 left-1/2 -translate-x-1/2 z-40",
        "flex items-center gap-3 px-5 py-3",
        "rounded-full",
        "bg-white/90 ring-1 ring-border backdrop-blur-md",
        "shadow-[0_8px_32px_-8px_rgba(0,0,0,0.12)]",
      )}
    >
      <Sun className="h-4 w-4 text-sulphur-deep shrink-0" strokeWidth={1.5} />

      <div className="flex flex-col items-center gap-1.5">
        <input
          type="range"
          min={0}
          max={1}
          step={0.005}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="w-36 sm:w-48 accent-sulphur-deep h-1 cursor-pointer appearance-none rounded-full bg-stone/40 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-sulphur-deep [&::-webkit-slider-thumb]:shadow-[0_0_8px_rgba(180,140,60,0.4)] [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white"
          aria-label="Time of day"
        />
        <span className="text-xs font-display tracking-wider text-ink-3">
          {label}
        </span>
      </div>

      <Moon className="h-4 w-4 text-ink-3 shrink-0" strokeWidth={1.5} />
    </motion.div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { TimeOfDaySlider }
