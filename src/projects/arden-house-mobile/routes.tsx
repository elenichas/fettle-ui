/** The app's pages, read from its app/ folder by onboarding (no AI): each is a screen on the canvas. */
import type { Route } from "@/preview/next/app"

export const routes: Route[] = [
  { path: "/", page: () => import("@repo/arden-house-mobile/app/page"), layouts: [], document: () => import("@repo/arden-house-mobile/app/layout") },
  { path: "/ds", page: () => import("@repo/arden-house-mobile/app/ds/page"), layouts: [], document: () => import("@repo/arden-house-mobile/app/layout") },
  { path: "/suite", page: () => import("@repo/arden-house-mobile/app/suite/page"), layouts: [], document: () => import("@repo/arden-house-mobile/app/layout") },
  { path: "/themes", page: () => import("@repo/arden-house-mobile/app/themes/page"), layouts: [], document: () => import("@repo/arden-house-mobile/app/layout") },
  { path: "/viewer", page: () => import("@repo/arden-house-mobile/app/viewer/page"), layouts: [], document: () => import("@repo/arden-house-mobile/app/layout") },
]
