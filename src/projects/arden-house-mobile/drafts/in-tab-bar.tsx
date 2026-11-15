/**
 * Draft fix for TabBar.
 * Copied from components/aspra/app.tsx:240. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { BookOpen, CalendarRange, MessageCircle, Sun, type LucideIcon } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"
import { AspraProvider, readSaved, useAspra } from "@repo/arden-house-mobile/components/aspra/store"
import { StaySheet } from "@repo/arden-house-mobile/components/aspra/stay-sheet"
import type { GuestKind, TabId } from "@repo/arden-house-mobile/components/aspra/data"
import { EASE, Sheet, Wordmark, Button, Segmented } from "@repo/arden-house-mobile/components/aspra/ui"
import { Splash, Gate } from "@repo/arden-house-mobile/components/aspra/entry/gate"
import { BookingFlow } from "@repo/arden-house-mobile/components/aspra/entry/booking-flow"
import { BookedEntry, ReturningEntry } from "@repo/arden-house-mobile/components/aspra/entry/guest-entry"
import { TodayTab } from "@repo/arden-house-mobile/components/aspra/tabs/today"
import { PlanTab } from "@repo/arden-house-mobile/components/aspra/tabs/plan"
import { ConciergeTab } from "@repo/arden-house-mobile/components/aspra/tabs/concierge"
import { JournalTab } from "@repo/arden-house-mobile/components/aspra/tabs/journal"
import { SuitePrefs, TripPrefs } from "@repo/arden-house-mobile/components/aspra/shared"
import { SuiteTour } from "@repo/arden-house-mobile/components/aspra/suite3d/suite-tour"

const tabs: Array<{ id: TabId; label: string; icon: LucideIcon }> = [
  { id: "today", label: "Today", icon: Sun },
  { id: "plan", label: "Plan", icon: CalendarRange },
  { id: "concierge", label: "Nefeli", icon: MessageCircle },
  { id: "journal", label: "Journal", icon: BookOpen },
]

export function TabBar({ dark }: { dark: boolean }) {
  const { tab, setTab, plan } = useAspra()
  return (
    <nav
      aria-label="Main"
      className={cn(
        "fixed bottom-0 left-1/2 z-[var(--z-nav)] w-full max-w-110 -translate-x-1/2 px-3 pb-[max(env(safe-area-inset-bottom),10px)] lg:hidden",
        dark && "on-dark",
      )}
    >
      <ul role="tablist" className={cn("grid grid-cols-4 rounded-full px-2 transition-colors duration-500", dark ? "glass-smoke" : "glass-strong shadow-[0_6px_8px_-4px_rgb(10_12_17/0.14)]")}>
        {tabs.map((t) => {
          const active = t.id === tab
          const Icon = t.icon
          return (
            <li key={t.id}>
              <button
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`${cn(
                  "relative flex h-15 w-full flex-col items-center justify-center gap-0.5 pb-1.5 text-xs font-medium transition-colors",
                  dark ? (active ? "text-white" : "text-white") : active ? "text-ink" : "text-ink-3",
                )} disabled:cursor-not-allowed disabled:text-ink-3 disabled:opacity-70`}
              >
                <span className="relative">
                  <Icon className="size-5.5" strokeWidth={active ? 2.2 : 1.7} aria-hidden />
                  {t.id === "concierge" && (
                    <span className="absolute -right-1 -top-0.5 size-2 rounded-full bg-olive ring-2 ring-white" aria-hidden />
                  )}
                  {t.id === "plan" && plan.length > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-sea px-1 text-xs font-semibold text-white">
                      {plan.length}
                    </span>
                  )}
                </span>
                {t.label}
                {active && (
                  <motion.span
                    layoutId="tab-dot"
                    className={cn("absolute bottom-1.5 size-1 rounded-full", dark ? "bg-sulphur" : "bg-sea")}
                    transition={{ duration: 0.35, ease: EASE }}
                  />
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { TabBar }
