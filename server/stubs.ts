/**
 * Stand-ins for server code in previews. A Next.js server action file ('use server') runs on the server: in a browser
 * it is only a reference (Next itself sends the client a stub). Loading it for real in a frame pulls in the database,
 * dotenv and node built-ins, and one such import breaks every component that shares the module graph. Each export
 * becomes an async function that does nothing, so forms and buttons that use it render as they do before submitting.
 */

/** A file whose first statement is the 'use server' directive (comments before it are allowed). */
export function isServerActionFile(code: string) {
  return /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(["'])use server\1/.test(code)
}

/** The names a module exports ("default" for a default export). */
export function exportNames(code: string): string[] {
  const names = new Set<string>()
  for (const m of code.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1])
  for (const m of code.matchAll(/export\s*{([^}]*)}/g))
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim()
      if (name && name !== "type" && !/^type\s/.test(part.trim())) names.add(name)
    }
  if (/export\s+default\b/.test(code)) names.add("default")
  return [...names]
}

/** The stand-in module for a server action file, or null when the file is not one. */
export function serverActionStub(code: string, file: string): string | null {
  if (!isServerActionFile(code)) return null
  const names = exportNames(code)
  const lines = [
    `// Stand-in for ${file}: a server action file, not run in a preview.`,
    `const action = (name) => async () => (console.info("[canvas] " + name + " is a server action: not run in a preview"), undefined)`,
    ...names.filter((n) => n !== "default").map((n) => `export const ${n} = action(${JSON.stringify(n)})`),
    ...(names.includes("default") ? [`export default action("default")`] : []),
  ]
  return lines.join("\n") + "\n"
}
