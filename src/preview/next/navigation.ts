/** next/navigation in a preview: the in-memory router (./router.ts). */
import { useMemo } from "react"
import { getLocation, goBack, goForward, navigate, useLocation } from "./router"

export function useRouter() {
  return useMemo(
    () => ({
      push: (href: string) => navigate(href),
      replace: (href: string) => navigate(href, "replace"),
      back: goBack,
      forward: goForward,
      refresh: () => {},
      prefetch: () => {},
    }),
    [],
  )
}
export const usePathname = () => useLocation().pathname
export function useSearchParams() {
  const { search } = useLocation()
  return useMemo(() => new URLSearchParams(search), [search]) as URLSearchParams
}
/** Route params ([slug]) the frame was opened with (?params={"slug":"x"}). */
export const useParams = () => JSON.parse(new URLSearchParams(location.search).get("params") ?? "{}") as Record<string, string>
export const useSelectedLayoutSegment = () => getLocation().pathname.split("/").filter(Boolean)[0] ?? null
export const useSelectedLayoutSegments = () => getLocation().pathname.split("/").filter(Boolean)
export const RedirectType = { push: "push", replace: "replace" } as const
/** In the app these stop rendering and move on; here they move the in-memory router after the render. */
export function redirect(href: string): never {
  queueMicrotask(() => navigate(href, "replace"))
  return undefined as never
}
export const permanentRedirect = redirect
export function notFound(): never {
  return undefined as never
}
export const ReadonlyURLSearchParams = URLSearchParams
