/**
 * Draft fix for Splash.
 * Copied from components/aspra/entry/gate.tsx:9. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { motion } from "framer-motion"
import { ArrowRight } from "lucide-react"
import { IMG, hotel, type GuestKind } from "@repo/arden-house-mobile/components/aspra/data"
import { ArchMark, EASE, Photo, Wordmark } from "@repo/arden-house-mobile/components/aspra/ui"

export function Splash({ onDone }: { onDone: () => void }) {
  React.useEffect(() => {
    const t = setTimeout(onDone, 1900)
    return () => clearTimeout(t)
  }, [onDone])

  return (
    <motion.button
      aria-label="Skip intro"
      onClick={onDone}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6, ease: EASE }}
      className="on-dark fixed inset-0 z-[var(--z-toast)] grid place-items-center bg-obsidian text-white"
    >
      <div className="flex flex-col items-center gap-5">
        <motion.svg viewBox="0 0 40 40" className="size-16" aria-hidden>
          <motion.path
            d="M10 33V18a10 10 0 0 1 20 0v15"
            fill="none"
            stroke="white"
            strokeWidth="1.6"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, ease: EASE }}
          />
          <motion.path
            d="M5 33h30"
            stroke="var(--sulphur)"
            strokeWidth="1.6"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, delay: 0.6, ease: EASE }}
          />
        </motion.svg>
        <motion.span
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.5, ease: EASE }}
          className="font-display text-4xl"
        >
          Aspra
        </motion.span>
        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.9 }}
          className="text-sm text-white"
        >
          Milos, Greece
        </motion.span>
      </div>
    </motion.button>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Splash }
