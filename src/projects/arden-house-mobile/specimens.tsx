// @ts-nocheck: the parts are written by AI (see each)
/** Sample content, written by onboarding's AI step in 2 parts at once (specimens-1.tsx … specimens-2.tsx). */
import type * as React from "react"

const loaded = await Promise.allSettled([import("./specimens-1"), import("./specimens-2")])
for (const [i, r] of loaded.entries()) if (r.status === "rejected") console.error(`[canvas] specimens-${i + 1}.tsx could not be loaded; its components render with no props.`, r.reason)
export const specimens: Record<string, () => React.ReactNode> = Object.assign({}, ...loaded.map((r) => (r.status === "fulfilled" ? r.value.specimens : {})))
