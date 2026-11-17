/**
 * A Next.js app's pages in a preview, without Next: the route table onboarding read from its app/ folder, matched
 * against the in-memory router (./router.ts), each page inside its section layouts and its root layout. Links and
 * router.push move between them, so pressing through the app works. The root layout's <html> and <body> are the
 * frame's own document: in its file they are stand-ins (server/repo-code.ts › externalRepos, ./document.tsx), so what
 * <body> holds (the app's providers) renders, their attributes go on the frame's, and <head> (scripts, analytics) not.
 * A page or layout that is an async server component (most read a cookie or a preference) is called and awaited here,
 * then shown; one that really needs the server (a database) fails in the frame, which says why.
 */
import * as React from "react"
import { startAt, useLocation } from "./router"
import { canvasAwaited } from "./server-component"

type Module = { default?: React.ComponentType<{ children?: React.ReactNode; params?: unknown; searchParams?: unknown }> }
export type Route = {
  /** "/dashboard/general"; a dynamic segment as "[id]" */
  path: string
  page?: () => Promise<Module>
  /** Section layouts, outermost first (not the root layout) */
  layouts?: Array<() => Promise<Module>>
  /** Why the page is not shown (an async server page) */
  server?: string
  /** The root layout (app/layout.tsx): the document, with the providers every page is rendered in */
  document?: () => Promise<Module>
}

type Props = { children?: React.ReactNode }
const cache = new Map<() => Promise<Module>, React.LazyExoticComponent<React.ComponentType<Props>>>()
function lazyOf(load: () => Promise<Module>) {
  let c = cache.get(load)
  if (!c) {
    c = React.lazy(() =>
      load().then((m) => {
        const C = (m.default ?? (() => null)) as React.ComponentType<Props>
        // (the canvas compiles a Next.js app's async components as awaited ones already; this is for one it did not)
        return { default: isAsync(C) ? (canvasAwaited(C as unknown as (p: object) => Promise<React.ReactNode>) as React.ComponentType<Props>) : C }
      }),
    )
    cache.set(load, c)
  }
  return c
}

const isAsync = (f: unknown) => typeof f === "function" && f.constructor?.name === "AsyncFunction"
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
  // the root layout, around the section layouts: its <html>, <head> and <body> are stand-ins in a frame (document.tsx)
  const Root = route.document && lazyOf(route.document)
  return <React.Suspense fallback={null}>{Root ? <Root>{wrapped}</Root> : wrapped}</React.Suspense>
}
