/**
 * Draft fix for Counter.
 * Copied from components/aspra/ui.tsx:204. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"
import { IconButton } from "@repo/arden-house-mobile/components/aspra/ui"

export function Counter({
  label,
  hint,
  value,
  min = 0,
  max = 6,
  onChange,
}: {
  label: string
  hint?: string
  value: number
  min?: number
  max?: number
  onChange: (n: number) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <div className="text-base font-medium">{label}</div>
        {hint && <div className="text-sm text-ink-3">{hint}</div>}
      </div>
      <div className="flex items-center gap-3">
        <IconButton
          label={`Fewer ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          className="size-10 border border-ink/15 disabled:opacity-35"
        >
          <Minus className="size-4" />
        </IconButton>
        <output aria-live="polite" className="w-5 text-center text-base font-semibold tabular-nums">
          {value}
        </output>
        <IconButton
          label={`More ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          className="size-10 border border-ink/15 disabled:opacity-35"
        >
          <Plus className="size-4" />
        </IconButton>
      </div>
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Counter }
