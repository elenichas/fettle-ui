/** What axe-core found on an entry, from its saved live findings, for the Autofix of its mechanical rules. */
import fs from "node:fs"
import path from "node:path"
import { stateDir } from "./paths.ts"
import type { AxeAttr } from "./autofix/axe-attrs.ts"

export function axeAttrsFor(project: string, entries: Array<string | undefined>): AxeAttr[] {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(stateDir, "results", `${project}.json`), "utf8")) as { results?: Record<string, { findings?: Array<{ rule?: string; value?: string }> }> }
    return entries
      .filter((e): e is string => !!e)
      .flatMap((e) => saved.results?.[e]?.findings ?? [])
      .filter((f) => f.rule?.startsWith("axe/"))
      .map((f) => ({ rule: f.rule!.slice(4), attr: /^<[\w-]+> (.+)$/.exec(f.value ?? "")?.[1] ?? "" }))
      .filter((f) => f.attr)
  } catch {
    return []
  }
}
