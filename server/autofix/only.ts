/**
 * Autofix for some findings only: the fixed code's lines, kept only where the line had every class of one of the
 * findings; the rest stays as it was. Null when the rules added or removed lines, so lines can no longer be told apart.
 */
export function onlyLinesWith(before: string, after: string, findings: string[][]): string | null {
  const a = before.split("\n")
  const b = after.split("\n")
  if (a.length !== b.length) return null
  const has = (line: string) => {
    const words = new Set(line.split(/[\s"'`{}()]+/))
    return findings.some((classes) => classes.every((c) => words.has(c)))
  }
  return a.map((line, i) => (has(line) ? b[i] : line)).join("\n")
}

/**
 * Taking one fix back: in the fixed code, the original's lines where the original had every class of one of the
 * findings. Null when the fix added or removed lines.
 */
export function restoreLinesWith(original: string, fixed: string, findings: string[][]): string | null {
  const a = original.split("\n")
  const b = fixed.split("\n")
  if (a.length !== b.length) return null
  const has = (line: string) => {
    const words = new Set(line.split(/[\s"'`{}()]+/))
    return findings.some((classes) => classes.every((c) => words.has(c)))
  }
  return b.map((line, i) => (has(a[i]) ? a[i] : line)).join("\n")
}
