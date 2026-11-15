/**
 * Draft fix for Chip.
 * Copied from components/aspra/ui.tsx:118. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"

export function Chip({
  selected,
  onClick,
  children,
  tone = "light",
  className,
}: {
  selected: boolean
  onClick: () => void
  children: React.ReactNode
  tone?: "light" | "dark"
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`${cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors",
        tone === "light" &&
          (selected
            ? "border-sea bg-sea text-white"
            : "border-white/80 bg-white/60 text-ink backdrop-blur-md hover:bg-white/90"),
        tone === "dark" &&
          (selected
            ? "border-sulphur bg-sulphur text-obsidian"
            : "border-white/20 bg-transparent text-white hover:border-white/50"),
        className,
      )} disabled:cursor-not-allowed disabled:text-ink-3 disabled:opacity-70`}
    >
      {selected && <Check className="size-3.5" strokeWidth={2.6} aria-hidden />}
      {children}
    </button>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Chip }
