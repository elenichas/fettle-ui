/**
 * Draft fix for Wordmark.
 * Copied from components/aspra/ui.tsx:22. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"
import { ArchMark } from "@repo/arden-house-mobile/components/aspra/ui"

export function Wordmark({ className, tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2",
        tone === "light" ? "text-white" : "text-ink",
        className,
      )}
    >
      <ArchMark className="size-6" />
      <span className="font-display text-2xl leading-none">Aspra</span>
    </span>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Wordmark }
