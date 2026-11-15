/**
 * Draft fix for ViewerHeader.
 * Copied from components/viewer/viewer-header.tsx:13. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { motion } from "framer-motion"
import { ArrowLeft, RotateCcw, Box } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"

type Props = {
  fileName?: string
  onReset?: () => void
}

export function ViewerHeader({ fileName, onReset }: Props) {
  return (
    <header
      className={cn(
        "fixed top-0 left-0 right-0 z-40",
        "flex items-center justify-between px-5 py-4",
        "pointer-events-none",
      )}
    >
      {/* Left — back / brand */}
      <motion.a
        href="/"
        initial={{ opacity: 0, x: -8 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 0.61, 0.36, 1] }}
        className={cn(
          "pointer-events-auto flex items-center gap-2.5",
          "rounded-full px-3 py-2",
          "bg-white/90 ring-1 ring-border backdrop-blur-md",
          "text-ink-2 hover:text-ink transition-colors duration-300",
        )}
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
        <span className="font-display text-sm tracking-wide">Aspra</span>
      </motion.a>

      {/* Centre — file name */}
      {fileName && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className={cn(
            "pointer-events-auto flex items-center gap-2",
            "rounded-full px-4 py-2",
            "bg-white/90 ring-1 ring-border backdrop-blur-md",
          )}
        >
          <Box className="h-3.5 w-3.5 text-sulphur-deep" strokeWidth={1.5} />
          <span className="font-display text-xs text-ink-3 truncate max-w-45">
            {fileName}
          </span>
        </motion.div>
      )}

      {/* Right — reset */}
      {onReset && (
        <motion.button
          type="button"
          onClick={onReset}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className={cn(
            "pointer-events-auto flex items-center gap-2",
            "rounded-full px-3 py-2",
            "bg-white/90 ring-1 ring-border backdrop-blur-md",
            "text-ink-3 hover:text-ink-2 transition-colors duration-300",
          )}
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span className="font-display text-xs tracking-wide">New model</span>
        </motion.button>
      )}
    </header>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { ViewerHeader }
