/**
 * Which files the agent export may write. The dev server writes what the browser sends, so every path is checked:
 * relative, plain names (letters, digits, _ . -) that do not start with a dot, at most four deep. Kept free of imports
 * so the dev server (server/canvas-api.ts) and the tests load it as it is.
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

/** An export's version name: when it was made, safe as a folder name ("2026-11-14T19-02-11-123Z"). */
export const versionName = (d: Date) => d.toISOString().replace(/[:.]/g, "-")
export const isVersionName = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(v)

/**
 * Files as a tar archive (ustar), so an export downloads as one file. Paths are the checked export paths (plain
 * names, under 260 characters with the folder they go in).
 */
export function tarOf(files: Array<[string, Uint8Array]>, mtime = Math.floor(Date.now() / 1000)): Uint8Array {
  const enc = new TextEncoder()
  const blocks: Uint8Array[] = []
  const field = (h: Uint8Array, at: number, len: number, value: string) => h.set(enc.encode(value).slice(0, len), at)
  const octal = (n: number, len: number) => n.toString(8).padStart(len - 1, "0") + "\0"
  for (const [name, data] of files) {
    const h = new Uint8Array(512)
    // a long path is split at a "/" into ustar's prefix (155) and name (100)
    let prefix = ""
    let rest = name
    if (enc.encode(name).length > 100) {
      const cut = name.lastIndexOf("/", 155)
      if (cut > 0 && enc.encode(name.slice(cut + 1)).length <= 100) ((prefix = name.slice(0, cut)), (rest = name.slice(cut + 1)))
    }
    field(h, 0, 100, rest)
    field(h, 345, 155, prefix)
    field(h, 100, 8, octal(0o644, 8))
    field(h, 108, 8, octal(0, 8))
    field(h, 116, 8, octal(0, 8))
    field(h, 124, 12, octal(data.length, 12))
    field(h, 136, 12, octal(mtime, 12))
    field(h, 148, 8, "        ")
    field(h, 156, 1, "0")
    field(h, 257, 6, "ustar\0")
    field(h, 263, 2, "00")
    const sum = h.reduce((a, b) => a + b, 0)
    field(h, 148, 8, sum.toString(8).padStart(6, "0") + "\0 ")
    blocks.push(h, data, new Uint8Array((512 - (data.length % 512)) % 512))
  }
  blocks.push(new Uint8Array(1024))
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0))
  let at = 0
  for (const b of blocks) (out.set(b, at), (at += b.length))
  return out
}
