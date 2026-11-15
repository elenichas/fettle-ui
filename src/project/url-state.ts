/**
 * What is selected, in the address's query: the component (?e=) or screen (?s=), the Audit's open issue (?i=) and
 * its filters. The project, canvas and Components page are in the path (routes.ts). A link opens the same view.
 * Selections replace the address (Back is not a list of every click).
 */
export const urlParam = (key: string) => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get(key))

export function setUrlParams(values: Record<string, string | null | undefined>) {
  const q = new URLSearchParams(location.search)
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined || v === "") q.delete(k)
    else q.set(k, v)
  }
  const s = q.toString()
  const url = `${location.pathname}${s ? `?${s}` : ""}${location.hash}`
  if (url === `${location.pathname}${location.search}${location.hash}`) return
  // the router keeps its own record in history.state (which entry this is): keep it
  history.replaceState(history.state, "", url)
}
