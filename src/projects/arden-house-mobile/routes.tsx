/** The app's pages, read from its app/ folder by onboarding (no AI): each is a screen on the canvas. */
import type { Route } from "@/preview/next/app"

export const routes: Route[] = [
  { path: "/", server: "Page loads its data on the server (an async server component), so it is shown only in the running app." },
  { path: "/ds", page: () => import("@repo/arden-house-mobile/app/ds/page"), layouts: [] },
  { path: "/suite", page: () => import("@repo/arden-house-mobile/app/suite/page"), layouts: [] },
  { path: "/themes", page: () => import("@repo/arden-house-mobile/app/themes/page"), layouts: [] },
  { path: "/viewer", page: () => import("@repo/arden-house-mobile/app/viewer/page"), layouts: [] },
]
