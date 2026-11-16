/**
 * A Next.js app's pages in a preview, without Next: the route table onboarding read from its app/ folder, matched
 * against the in-memory router (./router.ts), each page inside its section layouts. Links and router.push move between
 * them, so pressing through the app works. The root layout (<html>, <body>) is left out: the frame is the document.
 * A page or layout that is an async server component (most read a cookie or a preference) is called and awaited here,
 * then shown; one that really needs the server (a database) fails in the frame, which says why.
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

type Props = { children?: React.ReactNode }
const cache = new Map<() => Promise<Module>, React.LazyExoticComponent<React.ComponentType<Props>>>()
function lazyOf(load: () => Promise<Module>) {
  let c = cache.get(load)
  if (!c) {
    c = React.lazy(() =>
      load().then((m) => {
        const C = (m.default ?? (() => null)) as React.ComponentType<Props>
        return { default: isAsync(C) ? awaited(C as unknown as (p: object) => Promise<React.ReactNode>) : C }
      }),
    )
    cache.set(load, c)
  }
  return c
}

const isAsync = (f: unknown) => typeof f === "function" && f.constructor?.name === "AsyncFunction"
/** Where an awaited layout puts its children: they change with the route, the layout is awaited once. */
const Slot = React.createContext<React.ReactNode>(null)
function Children() {
  return <>{React.useContext(Slot)}</>
}
/**
 * An async server component, rendered on the client: called once (server components have no hooks) with its children
 * as a slot and Next's promised params, then what it returned is shown. Its server calls are the canvas's stand-ins
 * (next/headers, server actions), so a layout that reads a cookie or a preference renders with their defaults. An
 * error goes to the frame's boundary, which says why it does not render.
 */
function awaited(fn: (p: object) => Promise<React.ReactNode>) {
  return function Awaited({ children }: Props) {
    const [state, set] = React.useState<{ el?: React.ReactNode; error?: unknown }>({})
    React.useEffect(() => {
      let live = true
      Promise.resolve()
        .then(() => fn({ children: <Children />, params: Promise.resolve({}), searchParams: Promise.resolve({}) }))
        .then((el) => live && set({ el }), (error) => live && set({ error }))
      return () => void (live = false)
    }, [])
    if (state.error) throw state.error
    return <Slot.Provider value={children}>{state.el ?? null}</Slot.Provider>
  }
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
