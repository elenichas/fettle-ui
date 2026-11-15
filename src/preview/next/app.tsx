/**
 * A Next.js app's pages in a preview, without Next: the route table onboarding read from its app/ folder, matched
 * against the in-memory router (./router.ts), each page inside its section layouts. Links and router.push move between
 * them, so pressing through the app works. The root layout (<html>, <body>) is left out: the frame is the document.
 * A page that loads its data on the server (an async server component) is said, not shown: it needs the server.
 */
import * as React from "react"
import { startAt, useLocation } from "./router"

type Module = { default?: React.ComponentType<{ children?: React.ReactNode; params?: unknown; searchParams?: unknown }> }
export type Route = {
  /** "/dashboard/general"; a dynamic segment as "[id]" */
  path: string
  page?: () => Promise<Module>
  /** Section layouts, outermost first (not the root layout) */
  layouts?: Array<() => Promise<Module>>
  /** Why the page is not shown (an async server page) */
  server?: string
}

const cache = new Map<() => Promise<Module>, React.LazyExoticComponent<React.ComponentType<{ children?: React.ReactNode }>>>()
function lazyOf(load: () => Promise<Module>) {
  let c = cache.get(load)
  if (!c) {
    c = React.lazy(() => load().then((m) => ({ default: (m.default ?? (() => null)) as React.ComponentType<{ children?: React.ReactNode }> })))
    cache.set(load, c)
  }
  return c
}
const match = (pattern: string, path: string) => {
  const a = pattern.split("/").filter(Boolean)
  const b = path.split("/").filter(Boolean)
  return a.length === b.length && a.every((s, i) => /^\[.+\]$/.test(s) || s === b[i])
}

function Missing({ path, why }: { path: string; why: string }) {
  return (
    <div style={{ padding: 24, font: "14px system-ui, sans-serif", color: "#475569" }}>
      <strong style={{ color: "#0f172a" }}>{path}</strong>
      <p style={{ marginTop: 6 }}>{why}</p>
    </div>
  )
}

export function NextApp({ routes, start }: { routes: Route[]; start?: string }) {
  React.useState(() => start && startAt(start))
  const { pathname } = useLocation()
  const route = routes.find((r) => match(r.path, pathname))
  if (!route) return <Missing path={pathname} why="This app has no page at this address (or it is one the canvas could not read)." />
  if (route.server || !route.page) return <Missing path={pathname} why={route.server ?? "No page."} />
  const Page = lazyOf(route.page)
  const page = <Page />
  const wrapped = (route.layouts ?? []).reduceRight<React.ReactNode>((inner, load) => {
    const Layout = lazyOf(load)
    return <Layout>{inner}</Layout>
  }, page)
  return <React.Suspense fallback={null}>{wrapped}</React.Suspense>
}
