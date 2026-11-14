/**
 * Where you are, in the address: the canvas (?c=), the Components page (#page), the selected component (?e=) or
 * screen (?s=), the Audit's open issue (?i=) and its filters. A link opens the same view; Back goes to the canvas you
 * came from. Selections replace the address (Back is not a list of every click); switching canvas adds to it.
 */
export const urlParam = (key: string) => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get(key))

export function setUrlParams(values: Record<string, string | null | undefined>, push = false) {
  const q = new URLSearchParams(location.search)
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined || v === "") q.delete(k)
    else q.set(k, v)
  }
  const s = q.toString()
  const url = `${location.pathname}${s ? `?${s}` : ""}${location.hash}`
  if (url === `${location.pathname}${location.search}${location.hash}`) return
  if (push) history.pushState(null, "", url)
  else history.replaceState(null, "", url)
}
