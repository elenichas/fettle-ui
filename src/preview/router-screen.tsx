/**
 * A React Router app's screen in a preview: the app's own entry (router-app.tsx, copied by onboarding with a memory
 * router in place of the browser's), started at one route. The route is set before the module loads, because an app
 * may create its router when its module is read.
 */
import * as React from "react"

type AppModule = { default: React.ComponentType; CanvasProviders?: React.ComponentType<{ children: React.ReactNode }> }
const start = (route: string) => void ((globalThis as { __canvasStart?: string }).__canvasStart = route)

export function RouterScreen({ load, route }: { load: () => Promise<AppModule>; route: string }) {
  const App = React.useMemo(() => (start(route), React.lazy(load)), [load, route])
  return (
    <React.Suspense fallback={null}>
      <App />
    </React.Suspense>
  )
}

/** The app's providers around a component shown on its own (a router, a store): what it expects to find above it. */
export function InApp({ load, children }: { load: () => Promise<AppModule>; children: React.ReactNode }) {
  const Providers = React.useMemo(
    () => (start("/"), React.lazy(() => load().then((m) => ({ default: m.CanvasProviders ?? (({ children: c }: { children: React.ReactNode }) => <>{c}</>) })))),
    [load],
  )
  return (
    <React.Suspense fallback={null}>
      <Providers>{children}</Providers>
    </React.Suspense>
  )
}
