/**
 * Draft fix for Notice.
 * Copied from src/components/notice.tsx:3. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import type { ReactNode } from "react"

export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg bg-primary p-4">
      <p className="text-sm font-medium text-primary-foreground">{title}</p>
      <p className="mt-1 text-sm text-primary-foreground">{children}</p>
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Notice }
