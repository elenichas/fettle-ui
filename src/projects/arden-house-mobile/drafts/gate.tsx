/**
 * Draft fix for Gate.
 * Copied from components/aspra/entry/gate.tsx:72. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { motion } from "framer-motion"
import { ArrowRight } from "lucide-react"
import { IMG, hotel, type GuestKind } from "@repo/arden-house-mobile/components/aspra/data"
import { ArchMark, EASE, Photo, Wordmark } from "@repo/arden-house-mobile/components/aspra/ui"

const paths: Array<{ kind: GuestKind; title: string; detail: string }> = [
  { kind: "new", title: "Plan a stay", detail: "See the suites, pick dates and shape the trip" },
  { kind: "booked", title: "I have a booking", detail: "Prepare your suite and arrival" },
  { kind: "returning", title: "I have stayed before", detail: "Your preferences and last trip are saved" },
]

export function Gate({ onChoose }: { onChoose: (k: GuestKind) => void }) {
  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="on-dark fixed inset-0 z-[var(--z-overlay)] flex w-full flex-col overflow-y-auto bg-obsidian text-white"
    >
      <Photo src={IMG.hero} alt="Aspra's white suites cut into the cliffs above a turquoise cove at sunset" className="absolute inset-0 size-full" priority />
      <div className="absolute inset-0 bg-gradient-to-b from-obsidian/35 via-transparent to-obsidian/85 lg:bg-gradient-to-r lg:from-obsidian/80 lg:via-obsidian/35 lg:to-transparent" />

      <div className="relative mx-auto flex min-h-full w-full max-w-300 flex-1 flex-col px-4 pb-[max(env(safe-area-inset-bottom),18px)] pt-[max(env(safe-area-inset-top),20px)] md:px-10 md:pb-12 md:pt-8">
        <Wordmark tone="light" className="px-2" />
        <div className="flex-1" />
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.15, ease: EASE }}
          className="max-w-140 px-2 font-display text-4xl leading-[0.98] md:text-6xl lg:text-6xl"
        >
          Seven suites in the white rock of Milos.
        </motion.h1>
        <p className="mt-3 max-w-[32ch] px-2 text-base leading-relaxed text-white/90 md:max-w-[40ch] md:text-lg">
          This app looks after you from the day you book to long after you fly home.
        </p>

        <nav aria-label="How would you like to start?" className="mt-6 md:max-w-120">
          <ul className="glass-dark divide-y divide-white/15 overflow-hidden rounded-3xl">
            {paths.map((p, i) => (
              <motion.li
                key={p.kind}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.3 + i * 0.08, ease: EASE }}
              >
                <button
                  onClick={() => onChoose(p.kind)}
                  className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-ink/35 disabled:cursor-not-allowed disabled:text-ink-3 disabled:opacity-70"
                >
                  <span className="flex-1">
                    <span className="block text-lg font-semibold">{p.title}</span>
                    <span className="mt-0.5 block text-sm text-white">{p.detail}</span>
                  </span>
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-obsidian">
                    <ArrowRight className="size-4" aria-hidden />
                  </span>
                </button>
              </motion.li>
            ))}
          </ul>
          <p className="mt-4 flex items-center justify-center gap-2 text-center md:justify-start md:px-2 text-xs text-white">
            <ArchMark className="size-4" /> {hotel.season}. Sample guests, no real bookings.
          </p>
        </nav>
      </div>
    </motion.section>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Gate }
