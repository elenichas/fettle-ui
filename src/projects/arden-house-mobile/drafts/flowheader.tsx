/**
 * Draft fix for FlowHeader.
 * Copied from components/aspra/ui.tsx:309. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"
import { IconButton, Step } from "@repo/arden-house-mobile/components/aspra/ui"

export function FlowHeader({
  onBack,
  step,
  steps,
  title,
  onClose,
  tone = "light",
}: {
  onBack?: () => void
  step?: number
  steps?: number
  title?: string
  onClose?: () => void
  tone?: "light" | "dark"
}) {
  return (
    <div
      className={cn(
        "sticky top-0 z-[var(--z-nav)] px-2 pt-[max(env(safe-area-inset-top),8px)]",
        tone === "light" ? "bg-white/40 backdrop-blur-xl" : "",
      )}
    >
      <div className="flex h-14 items-center gap-1">
        {onBack ? (
          <IconButton label="Back" onClick={onBack} className={tone === "light" ? "hover:bg-ink/5" : "text-white hover:bg-white/10"}>
            <ArrowLeft className="size-5" />
          </IconButton>
        ) : (
          <span className="size-11" />
        )}
        <div className={cn("flex-1 text-center text-sm font-medium", tone === "light" ? "text-ink-2" : "text-white")}>
          {title}
        </div>
        {onClose ? (
          <IconButton label="Close" onClick={onClose} className={tone === "light" ? "hover:bg-ink/5" : "text-white hover:bg-white/10"}>
            <X className="size-5" />
          </IconButton>
        ) : (
          <span className="size-11" />
        )}
      </div>
      {steps && step !== undefined && (
        <div className="flex gap-1 px-3 pb-2" aria-label={`Step ${step + 1} of ${steps}`} role="progressbar" aria-valuemin={1} aria-valuemax={steps} aria-valuenow={step + 1}>
          {Array.from({ length: steps }).map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-0.75 flex-1 rounded-full transition-colors duration-500",
                i <= step ? (tone === "light" ? "bg-sea" : "bg-sulphur") : tone === "light" ? "bg-ink/10" : "bg-white/15",
              )}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { FlowHeader }
