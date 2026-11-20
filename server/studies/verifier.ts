/**
 * The verifier: after an agent stops, a check with no AI looks at the live page it stopped on and says whether the
 * scenario's done-when holds. The agent never sees this.
 */
import type { DoneWhen } from "../../src/project/canvases/studies/scenario.ts"
import type { Probe } from "./screen.ts"

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase()
const trimSlash = (s: string) => (s.length > 1 ? s.replace(/\/+$/, "") : s)

/** "/stays/*" matches "/stays/12"; a trailing slash does not matter; the query is ignored. */
export function pathMatches(pattern: string, path: string): boolean {
  const p = trimSlash(pattern.split(/[?#]/)[0])
  const re = new RegExp(`^${p.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")}$`)
  return re.test(trimSlash(path))
}
export const textShows = (text: string, page: string) => norm(page).includes(norm(text))

export async function verify(d: DoneWhen, probe: Probe): Promise<{ ok: boolean; detail: string }> {
  try {
    if (d.kind === "path") {
      const at = probe.path()
      return pathMatches(d.value, at) ? { ok: true, detail: `The page is ${at}.` } : { ok: false, detail: `The page is ${at}, not ${d.value}.` }
    }
    if (d.kind === "text") {
      const text = await probe.text()
      return textShows(d.value, text) ? { ok: true, detail: `“${d.value}” shows on the page.` } : { ok: false, detail: `“${d.value}” does not show on the page (${probe.path()}).` }
    }
    return (await probe.visible(d.value)) ? { ok: true, detail: `The page has ${d.value}.` } : { ok: false, detail: `The page (${probe.path()}) has nothing visible matching ${d.value}.` }
  } catch (e) {
    return { ok: false, detail: `The check could not run: ${(e as Error).message}` }
  }
}
