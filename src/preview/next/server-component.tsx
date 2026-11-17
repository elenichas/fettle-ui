/**
 * An async server component, rendered on the client. A Next.js app's server components (pages, layouts, and any
 * component they render) may be async; React renders those only on a server. The canvas compiles each
 * `export async function X` of a Next.js app's server files as `canvasAwaited(X)` (server/repo-code.ts › externalRepos):
 * called once when it appears (server components have no hooks), with its props, its children as a slot (they change
 * with the route; it is awaited once) and Next's promised params, then what it returned is shown. Its server calls
 * are the canvas's stand-ins (next/headers, server actions), so one that reads a cookie or a preference renders with
 * their defaults; one that really needs the server (a database) throws, and the frame says why it does not render.
 */
import * as React from "react"

type Props = { children?: React.ReactNode } & Record<string, unknown>
const Slot = React.createContext<React.ReactNode>(null)
function Children() {
  return <>{React.useContext(Slot)}</>
}

export function canvasAwaited<P extends object>(fn: (p: P) => Promise<React.ReactNode> | React.ReactNode) {
  function Awaited({ children, ...props }: Props) {
    const [state, set] = React.useState<{ el?: React.ReactNode; error?: unknown }>({})
    React.useEffect(() => {
      let live = true
      Promise.resolve()
        .then(() => fn({ params: Promise.resolve({}), searchParams: Promise.resolve({}), ...props, children: <Children /> } as unknown as P))
        .then((el) => live && set({ el }), (error) => live && set({ error }))
      return () => void (live = false)
      // eslint-disable-next-line react-hooks/exhaustive-deps -- awaited once, like a server render
    }, [])
    if (state.error) throw state.error
    return <Slot.Provider value={children}>{state.el ?? null}</Slot.Provider>
  }
  Awaited.displayName = fn.name || "AsyncServerComponent"
  return Awaited
}
