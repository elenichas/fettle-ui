/**
 * Draft fix for TextLink.
 * Copied from components/aspra/ui.tsx:455. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"

export function TextLink({
  children,
  onClick,
  className,
}: {
  children: React.ReactNode
  onClick: () => void
  className?: string
}) {
  return (
    <button
      onClick={onClick}
      className={`${cn(
        "min-h-11 shrink-0 text-sm font-medium text-sea underline-offset-4 hover:underline",
        className,
      )} disabled:cursor-not-allowed disabled:text-ink-3 disabled:opacity-70`}
    >
      {children}
    </button>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { TextLink }
