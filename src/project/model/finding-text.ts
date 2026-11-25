/**
 * Every finding in two rows, one format for all checks: what is wrong (bold, one line) and, under it, where it is.
 *
 * Accessibility findings read "Accessibility: <check> <value> on <what>" (screen-frame.tsx, audit.ts): the check is
 * the problem, a measured value (a ratio: "2.9:1") stays with it, and an element tag ("<img>") is left out: where it
 * is already names the element ("on image “Aspra…” (Phone)").
 * Lint and consistency findings know their place in the code (`where`, "file.tsx:12").
 */
export type FindingRows = { what: string; where?: string }

const PREFIX = /^(Accessibility|Lint|Consistency): /

export function findingRows(note: { text: string; where?: string }, what: (text: string) => string = (t) => t.replace(PREFIX, "")): FindingRows {
  const a11y = /^Accessibility: (.+?)(?: (<[\w-]+>|[\d.]+:1|[\d.]+px))? on (.+)$/.exec(note.text)
  if (a11y) {
    const [, check, value, place] = a11y
    return { what: !value || value.startsWith("<") ? check : `${check} ${value}`, where: `On ${place}` }
  }
  return { what: what(note.text), where: note.where ? `In ${note.where}` : undefined }
}
