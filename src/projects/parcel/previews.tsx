/**
 * Paper & Parcel previews: the app's own page, run in each frame (src/preview/repo-page.tsx). There are no React
 * components to render alone, so every component is shown in place on the page.
 */
import * as React from "react"
import config from "./config.json"
import { pagePreviews } from "@/preview/repo-page"

const scan = Object.values(import.meta.glob<Parameters<typeof pagePreviews>[2]>("./scan.json", { eager: true, import: "default" }))[0] ?? {}

export const previews = pagePreviews(config.id, config, scan)
export const parts: Record<string, React.ComponentType> = {}
export const Parts = React.createContext(parts)
export const modules = {}
export function AutoFrame({ children }: { children: React.ReactNode }) {
  return <div style={{ padding: 20 }}>{children}</div>
}
