/**
 * Draft fix for FullScreen.
 * Copied from components/aspra/ui.tsx:479. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"
import { EASE } from "@repo/arden-house-mobile/components/aspra/ui"

export function FullScreen({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const dark = !!className?.includes("bg-obsidian")
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: EASE }}
      className={cn(
        "fixed inset-0 z-[var(--z-overlay)] md:grid md:place-items-center md:p-6",
        dark ? "ambient-dark" : "ambient",
      )}
    >
      {/* Phone: the flow fills the screen. Tablet and desktop: it sits in a centred window.
          No backdrop blur or transform here, so fixed children such as the 3D tour can still cover the viewport. */}
      <div
        className={cn(
          "h-full w-full overflow-y-auto md:h-[min(900px,calc(100svh-48px))] md:w-160 md:rounded-4xl md:shadow-[0_8px_8px_-4px_rgb(10_12_17/0.18)]",
          dark ? "" : "md:border md:border-white/80 md:bg-white/60",
          className,
        )}
      >
        {children}
      </div>
    </motion.div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { FullScreen }
