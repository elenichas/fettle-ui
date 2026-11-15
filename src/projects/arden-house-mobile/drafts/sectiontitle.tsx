/**
 * Draft fix for SectionTitle.
 * Copied from components/aspra/ui.tsx:438. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"

export function SectionTitle({
  children,
  action,
  className,
}: {
  children: React.ReactNode
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-4", className)}>
      <h2 className="font-display text-2xl text-ink">{children}</h2>
      {action}
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { SectionTitle }
