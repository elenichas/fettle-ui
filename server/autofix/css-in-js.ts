import { Change } from "./types.ts"

/**
 * The one rule that is safe in a CSS-in-JS codebase: a hard-coded colour that is exactly a theme constant's value
 * becomes that constant (imported from the theme module). Anything that needs a different colour is a design
 * choice: AI fix, following the same policies.
 */
export function autofixCssInJs(code: string, tokens: Array<{ name: string; value: string; export?: string; module?: string }>, projectId: string): { code: string; changes: Change[] } {
  const changes: Change[] = []
  // when two constants share a value, the first declared wins, and the change says which others it could have been
  const byValue = new Map<string, (typeof tokens)[number]>()
  const twins = new Map<string, string[]>()
  for (const t of tokens.filter((t) => t.export && t.module && /^#[0-9a-f]{3,8}$/i.test(t.value))) {
    const k = t.value.toLowerCase()
    if (byValue.has(k)) twins.set(k, [...(twins.get(k) ?? []), t.export!])
    else byValue.set(k, t)
  }
  const used = new Map<string, Set<string>>()
  // only inside style objects: `prop: "#hex"`, never in JSX text or other strings
  const out = code.replace(/(\b[a-zA-Z]+\s*:\s*)(["'`])(#[0-9a-fA-F]{3,8})\2/g, (m, pre: string, _q: string, hex: string) => {
    const t = byValue.get(hex.toLowerCase())
    if (!t) return m
    used.set(t.module!, (used.get(t.module!) ?? new Set()).add(t.export!))
    const also = twins.get(hex.toLowerCase())
    changes.push({ rule: "Tokens and brand", detail: `${hex} → ${t.export} (the theme's constant with that value${also ? `; ${also.join(", ")} has it too` : ""})`, policy: "colour-tokens" })
    return `${pre}${t.export}`
  })
  let result = out
  for (const [module, names] of used) {
    const spec = `@repo/${projectId}/${module}`
    const existing = result.match(new RegExp(`import \\{([^}]*)\\} from ["']${spec.replace(/[/.]/g, "\\$&")}["']`))
    if (existing) {
      const have = new Set(existing[1].split(",").map((x) => x.trim()).filter(Boolean))
      names.forEach((n) => have.add(n))
      result = result.replace(existing[0], `import { ${[...have].join(", ")} } from "${spec}"`)
    } else {
      const lastImport = [...result.matchAll(/^import [^\n]*$/gm)].pop()
      const line = `import { ${[...names].join(", ")} } from "${spec}"`
      result = lastImport ? result.slice(0, lastImport.index! + lastImport[0].length) + "\n" + line + result.slice(lastImport.index! + lastImport[0].length) : line + "\n" + result
    }
  }
  return { code: result, changes }
}
