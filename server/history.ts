/** Fix history (undo / redo) for each draft. */
import fs from "node:fs"
import path from "node:path"
import { readDraft, writeDraft } from "./drafts.ts"
import { stateDir } from "./paths.ts"

/**
 * Each fix (autofix, AI fix) records a version of the draft, starting from "Original" (no draft).
 * Undo and redo move between versions by rewriting the draft, or removing it to show the original.
 * Kept in .canvas/history/<project>/<entry>.json (git-ignored).
 */
export type History = { versions: Array<{ label: string; at: string; code: string | null }>; index: number }

export const historyFile = (id: string, entry: string) => path.join(stateDir, "history", id, `${entry}.json`)
export function readHistory(id: string, entry: string): History | null {
  try {
    return JSON.parse(fs.readFileSync(historyFile(id, entry), "utf8"))
  } catch {
    return null
  }
}
export function writeHistory(id: string, entry: string, h: History) {
  fs.mkdirSync(path.dirname(historyFile(id, entry)), { recursive: true })
  fs.writeFileSync(historyFile(id, entry), JSON.stringify(h))
}
export const draftNow = readDraft
/** Call before a fix writes the draft: starts the history with the state before it. */
export function beforeFix(id: string, entry: string) {
  if (readHistory(id, entry)) return
  const code = draftNow(id, entry)
  writeHistory(id, entry, { versions: [{ label: code === null ? "Original" : "Before", at: new Date().toISOString(), code }], index: 0 })
}
/** Call after a fix wrote the draft: records it as the newest version (dropping anything you had undone). */
export function afterFix(id: string, entry: string, label: string) {
  const h = readHistory(id, entry) ?? { versions: [{ label: "Original", at: new Date().toISOString(), code: null }], index: 0 }
  const code = draftNow(id, entry)
  if (h.versions[h.index]?.code === code) return
  h.versions = [...h.versions.slice(0, h.index + 1), { label, at: new Date().toISOString(), code }]
  h.index = h.versions.length - 1
  writeHistory(id, entry, h)
}
/** The history, or for a fix made before history existed: Original → that fix, so it can still be undone. */
export function historyOf(id: string, entry: string): History | null {
  const h = readHistory(id, entry)
  if (h) return h
  const code = draftNow(id, entry)
  return code === null ? null : { versions: [{ label: "Original", at: "", code: null }, { label: "Current fix", at: new Date().toISOString(), code }], index: 1 }
}
export function moveHistory(id: string, entry: string, to: number): History | null {
  const h = historyOf(id, entry)
  if (!h || to < 0 || to >= h.versions.length) return h
  h.index = to
  writeDraft(id, entry, h.versions[to].code)
  writeHistory(id, entry, h)
  return h
}
