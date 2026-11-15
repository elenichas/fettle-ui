/**
 * Draft fix for LoadingOverlay.
 * Copied from components/viewer/loading-overlay.tsx:6. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"

export function LoadingOverlay({
  visible,
  progress,
}: {
  visible: boolean
  progress: number
}) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="loading"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 0.61, 0.36, 1] }}
          className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-white"
        >
          {/* Subtle radial glow */}
          <div
            aria-hidden
            className="absolute inset-0 opacity-[0.05]"
            style={{
              background:
                "radial-gradient(ellipse 50% 40% at 50% 50%, var(--sulphur), transparent 70%)" }}
          />

          <div className="relative z-10 flex flex-col items-center gap-6">
            {/* Animated cube wireframe — a minimal 3D hint */}
            <div className="relative h-12 w-12">
              <motion.div
                animate={{ rotateY: 360, rotateX: 360 }}
                transition={{
                  duration: 6,
                  repeat: Infinity,
                  ease: "linear" }}
                className="h-full w-full border border-stone rounded-md"
                style={{ transformStyle: "preserve-3d" }}
              />
            </div>

            <div className="text-center">
              <p className="font-display text-base text-ink-2">
                Preparing your room…
              </p>
              {progress > 0 && progress < 100 && (
                <p className="mt-1 text-xs text-ink-3 tabular-nums">
                  {progress}%
                </p>
              )}
            </div>

            {/* Progress bar */}
            <div className="w-48 h-0.5 rounded-full bg-stone/50 overflow-hidden">
              <motion.div
                className="h-full bg-sulphur/50 rounded-full"
                initial={{ width: "0%" }}
                animate={{
                  width: progress > 0 ? `${progress}%` : "30%" }}
                transition={{
                  duration: progress > 0 ? 0.3 : 2,
                  ease: progress > 0 ? "easeOut" : "easeInOut",
                  ...(progress === 0 && {
                    repeat: Infinity,
                    repeatType: "reverse" as const,
                  }) }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { LoadingOverlay }
