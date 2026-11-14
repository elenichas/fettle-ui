/**
 * Which files the agent export may write. The dev server writes what the browser sends, so every path is checked:
 * relative, plain names (letters, digits, _ . -) that do not start with a dot, at most four deep. Kept free of imports
 * so the dev server (vite.canvas.ts) and the tests load it as it is.
 */
export const EXPORT_LIMITS = { files: 2000, bytes: 20 * 1024 * 1024 }

export function safeExportPath(p: unknown): p is string {
  if (typeof p !== "string" || !p || p.length > 200) return false
  // each part starts with a letter, digit or _: no hidden files, no '.' or '..'
  if (!/^\w[\w.-]*(\/\w[\w.-]*){0,3}$/.test(p)) return false
  return p.split("/").every((seg) => seg !== "." && seg !== "..")
}

/** The files of an export request, or why they are refused. */
export function checkExport(files: unknown): { ok: true; files: Record<string, string> } | { ok: false; error: string } {
  if (!files || typeof files !== "object" || Array.isArray(files)) return { ok: false, error: "files must be an object of path → text" }
  const list = Object.entries(files as Record<string, unknown>)
  if (!list.length) return { ok: false, error: "nothing to write" }
  if (list.length > EXPORT_LIMITS.files) return { ok: false, error: `too many files (${list.length})` }
  let bytes = 0
  for (const [p, text] of list) {
    if (!safeExportPath(p)) return { ok: false, error: `refused path: ${String(p as unknown).slice(0, 80)}` }
    if (typeof text !== "string") return { ok: false, error: `not text: ${p}` }
    bytes += text.length
  }
  if (bytes > EXPORT_LIMITS.bytes) return { ok: false, error: "export too large" }
  return { ok: true, files: files as Record<string, string> }
}
