/**
 * Journey Autofix: three fixes to the way through an app that follow a rule, with no AI. Each takes a file's text and
 * gives it back changed, or says why the rule cannot make the change (then it is AI's, with the whole flow as context).
 *
 * - No way back: a page gets a Back control (the app's own Button, going back with its router, or the browser's
 *   history); a library Dialog, Sheet or Drawer gets its own Close (DialogClose, SheetClose, DrawerClose) with the
 *   app's Button in it. An overlay the app drew by hand has no rule for where its close goes: AI.
 * - No confirmation: the destructive control's handler runs only once the user confirms: inside the library's
 *   AlertDialog when it has one, or behind the browser's confirm() (a guard in the capture phase, the handler
 *   untouched). A control with no onClick (a link): AI.
 * - Inconsistent labels: the same action gets the same words on every step (renameLabel, to the majority label).
 *
 * The change goes into the canvas workspace as an edit-text op (server/ops.ts): the find text is the changed lines
 * of the file as they are now, so it replays the same way on the canvas and in Send to repo.
 */
import { tagEnd } from "./jsx.ts"
import { withImport } from "../ops.ts"

type Done = { text: string; detail: string }
type ToAi = { ai: string }
export type JourneyFixResult = Done | ToAi

/** A component of the app's library to write in: its name and the file it is exported from. */
export type LibraryPart = { name: string; from: string }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1
const indentAt = (text: string, at: number) => /^[ \t]*/.exec(text.slice(lineStart(text, at)))![0]

/** Where a component's function body starts (just past its "{"), or -1. */
function bodyOf(text: string, component: string): number {
  const fn = new RegExp(`(?:function\\s+${esc(component)}\\s*\\(|(?:const|let)\\s+${esc(component)}\\s*(?::[^=]+)?=\\s*(?:\\([^)]*\\)|\\w+)\\s*(?::[^=]+)?=>\\s*)`).exec(text)
  if (!fn) return -1
  // past the parameters (balanced), to the body's brace
  let i = fn.index + fn[0].length
  if (fn[0].endsWith("(")) {
    let depth = 1
    for (; i < text.length && depth; i++) depth += text[i] === "(" ? 1 : text[i] === ")" ? -1 : 0
  }
  const brace = text.indexOf("{", i)
  const paren = text.indexOf("(", i)
  // an arrow that returns JSX straight away has no body to put a hook in
  if (brace < 0 || (paren >= 0 && paren < brace && fn[0].includes("=>"))) return -1
  return brace + 1
}

/** The first JSX element the component returns: where its opening tag ends. */
function firstElementEnd(text: string, body: number): { at: number; tag: string } | null {
  const ret = /return\s*\(?\s*</g
  ret.lastIndex = body
  const m = ret.exec(text)
  if (!m) return null
  const start = m.index + m[0].length - 1
  const tag = /^<([A-Za-z][\w.]*)/.exec(text.slice(start))?.[1]
  if (!tag) return null
  const { end, selfClosing } = tagEnd(text, start)
  return selfClosing ? null : { at: end, tag }
}

/** A name added to a package's import ("react-router"), or a new import of it. */
function withPackageImport(text: string, name: string, pkg: string): string {
  const m = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*(["'])${esc(pkg)}\\2`).exec(text)
  if (m) {
    if (new RegExp(`\\b${name}\\b`).test(m[1])) return text
    return text.slice(0, m.index) + text.slice(m.index, m.index + m[0].length).replace(/\{([^}]*)\}/, (_s, inner: string) => `{${inner.replace(/\s*$/, "")}, ${name} }`) + text.slice(m.index + m[0].length)
  }
  return `import { ${name} } from "${pkg}"\n` + text
}

/** The props a Back or Close button takes in this file: the variant the file's other quiet buttons use, if any. */
function quietVariant(text: string, button: string): string {
  const v = new RegExp(`<${esc(button)}\\b[^>]*\\bvariant=["'](secondary|outline|ghost|quiet|link)["']`).exec(text)?.[1]
  return v ? ` variant="${v}"` : ""
}

const OVERLAY = /<((?:Alert)?Dialog|Sheet|Drawer)Content\b/

/** No way back: a Back control on a page, or the library's Close in a Dialog, Sheet or Drawer. */
/** `router`: the router package the app depends on, for a file that does not import it yet. */
export function addWayBack(text: string, file: string, o: { component: string; overlay: boolean; button?: LibraryPart; aliasRoot?: string; router?: "react-router" | "react-router-dom" }): JourneyFixResult {
  const btn = o.button?.name
  if (o.overlay) {
    const m = OVERLAY.exec(text)
    if (!m) return { ai: `${o.component} is not the library's Dialog, Sheet or Drawer, so where its Close goes is a judgment: an AI fix, with the flow as context.` }
    const part = m[1]
    const close = `${part}Close`
    const imp = new RegExp(`import\\s*\\{[^}]*\\b${part}Content\\b[^}]*\\}\\s*from\\s*(["'])([^"']+)\\1`).exec(text)
    if (!imp) return { ai: `${part}Content is not imported by name in ${file}, so its Close cannot be added by rule.` }
    const { end } = tagEnd(text, m.index)
    const pad = `${indentAt(text, m.index)}  `
    const control = btn ? `<${close} asChild>\n${pad}  <${btn}${quietVariant(text, btn)}>Close</${btn}>\n${pad}</${close}>` : `<${close}>Close</${close}>`
    let out = text.slice(0, end) + `\n${pad}${control}` + text.slice(end)
    out = out.replace(imp[0], imp[0].replace(/\{([^}]*)\}/, (_s, inner: string) => (new RegExp(`\\b${close}\\b`).test(inner) ? `{${inner}}` : `{${inner.replace(/\s*$/, "")}, ${close} }`)))
    if (o.button) out = withImport(out, file, o.button.name, o.button.from, o.aliasRoot)
    return { text: out, detail: `Added the library's ${close} (“Close”) to ${o.component}` }
  }
  const body = bodyOf(text, o.component)
  if (body < 0) return { ai: `${o.component} is not a function component the rule can read in ${file}: an AI fix.` }
  const first = firstElementEnd(text, body)
  if (!first) return { ai: `${o.component} does not return one element the rule can put a Back control in: an AI fix.` }
  const imported = /from\s*["']react-router(-dom)?["']/.exec(text)
  const router = imported ? (imported[1] ? "react-router-dom" : "react-router") : o.router
  const returnAt = text.lastIndexOf("return", first.at)
  let out = text
  let at = first.at
  let go = "history.back()"
  if (router) {
    const pkg = router
    const named = /const\s+(\w+)\s*=\s*useNavigate\(\)/.exec(text.slice(body))
    if (named) go = `${named[1]}(-1)`
    else {
      // the hook goes first in the body; the element's place moves with it
      const hook = `\n${indentAt(text, returnAt)}const navigate = useNavigate()`
      out = out.slice(0, body) + hook + out.slice(body)
      at += hook.length
      go = "navigate(-1)"
    }
    const before = out.length
    out = withPackageImport(out, "useNavigate", pkg)
    at += out.length - before
  }
  const inner = `${indentAt(out, lineStart(out, at - 1))}  `
  const control = btn ? `<${btn}${quietVariant(text, btn)} onClick={() => ${go}}>Back</${btn}>` : `<button type="button" onClick={() => ${go}}>Back</button>`
  out = out.slice(0, at) + `\n${inner}${control}` + out.slice(at)
  if (o.button) out = withImport(out, file, o.button.name, o.button.from, o.aliasRoot)
  return { text: out, detail: `Added a Back control to ${o.component}${router ? " (back with the app's router)" : " (back in the browser's history)"}` }
}

/** The element whose text is exactly `label`: its opening tag's start and end, and its closing tag's end. */
function elementNamed(text: string, label: string): { start: number; openEnd: number; close: number; tag: string } | "many" | null {
  const re = new RegExp(`>\\s*${esc(label)}\\s*</([A-Za-z][\\w.]*)>`, "g")
  const hits = [...text.matchAll(re)]
  if (hits.length !== 1) return hits.length ? "many" : null
  const m = hits[0]
  const tag = m[1]
  const start = text.lastIndexOf(`<${tag}`, m.index)
  if (start < 0) return null
  const { end } = tagEnd(text, start)
  if (end !== m.index! + 1) return null
  return { start, openEnd: end, close: m.index! + m[0].length, tag }
}

/** An onClick attribute's range and its expression. */
function onClickOf(attrs: string): { from: number; to: number; expr: string } | null {
  const m = /\sonClick=\{/.exec(attrs)
  if (!m) return null
  let depth = 0
  for (let i = m.index + m[0].length - 1; i < attrs.length; i++) {
    if (attrs[i] === "{") depth++
    else if (attrs[i] === "}" && --depth === 0) return { from: m.index, to: i + 1, expr: attrs.slice(m.index + m[0].length, i).trim() }
  }
  return null
}

/** No confirmation: the control's handler runs only once the user says yes. */
export function addConfirm(text: string, file: string, o: { label: string; question: string; alertDialog?: { from: string }; button?: LibraryPart; aliasRoot?: string }): JourneyFixResult {
  const el = elementNamed(text, o.label)
  if (el === "many") return { ai: `“${o.label}” is written more than once in ${file}: which one needs the confirmation is a judgment.` }
  if (!el) return { ai: `“${o.label}” is not a control written in ${file} (it may come from a prop or a list), so the rule cannot find it.` }
  const attrs = text.slice(el.start + el.tag.length + 1, el.openEnd - 1)
  const click = onClickOf(attrs)
  if (!click) return { ai: `“${o.label}” has no onClick (it may be a link), so where to ask first is a judgment.` }
  const q = JSON.stringify(o.question)
  if (!o.alertDialog) {
    // a guard before the handler, in the capture phase: saying no stops the click there, and the handler itself (its
    // arguments, its types) is left exactly as written
    const guard = ` onClickCapture={(event) => {\n${indentAt(text, el.start)}  if (!window.confirm(${q})) event.stopPropagation()\n${indentAt(text, el.start)}}}`
    const next = attrs.slice(0, click.from) + guard + attrs.slice(click.from)
    return { text: text.slice(0, el.start + el.tag.length + 1) + next + text.slice(el.openEnd - 1), detail: `“${o.label}” asks first, with the browser's confirm()` }
  }
  // the library's AlertDialog around the control: it opens the question, the action runs the handler
  const pad = indentAt(text, el.start)
  const trigger = text.slice(el.start, el.start + el.tag.length + 1) + attrs.slice(0, click.from) + attrs.slice(click.to) + text.slice(el.openEnd - 1, el.close)
  const action = `<AlertDialogAction onClick={${click.expr}}>${o.label}</AlertDialogAction>`
  const block = [
    `<AlertDialog>`,
    `${pad}  <AlertDialogTrigger asChild>`,
    `${pad}    ${trigger}`,
    `${pad}  </AlertDialogTrigger>`,
    `${pad}  <AlertDialogContent>`,
    `${pad}    <AlertDialogHeader>`,
    `${pad}      <AlertDialogTitle>${o.question}</AlertDialogTitle>`,
    `${pad}    </AlertDialogHeader>`,
    `${pad}    <AlertDialogFooter>`,
    `${pad}      <AlertDialogCancel>Cancel</AlertDialogCancel>`,
    `${pad}      ${action}`,
    `${pad}    </AlertDialogFooter>`,
    `${pad}  </AlertDialogContent>`,
    `${pad}</AlertDialog>`,
  ].join("\n")
  let out = text.slice(0, el.start) + block + text.slice(el.close)
  for (const name of ["AlertDialog", "AlertDialogTrigger", "AlertDialogContent", "AlertDialogHeader", "AlertDialogTitle", "AlertDialogFooter", "AlertDialogCancel", "AlertDialogAction"]) out = withImport(out, file, name, o.alertDialog.from, o.aliasRoot)
  return { text: out, detail: `“${o.label}” opens the library's AlertDialog first` }
}

/** Inconsistent labels: every control written `from` says `to` (its text, and an aria-label that says the same). */
export function renameLabel(text: string, from: string, to: string): { text: string; count: number } {
  let count = 0
  const out = text
    .replace(new RegExp(`>(\\s*)${esc(from)}(\\s*)<`, "g"), (_s, a: string, b: string) => (count++, `>${a}${to}${b}<`))
    .replace(new RegExp(`aria-label=(["'])${esc(from)}\\1`, "g"), (_s, q: string) => (count++, `aria-label=${q}${to}${q}`))
  return { text: out, count }
}

/** The label most steps use; a tie goes to the plainest (the first of PLAIN), then the shortest. */
const PLAIN = ["Back", "Close", "Cancel", "Continue", "Next", "Done", "Save"]
export function majorityLabel(labels: string[]): string {
  const n = new Map<string, number>()
  for (const l of labels) n.set(l, (n.get(l) ?? 0) + 1)
  const rank = (l: string) => (PLAIN.indexOf(l) < 0 ? PLAIN.length : PLAIN.indexOf(l))
  return [...n.entries()].sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0]) || a[0].length - b[0].length)[0]?.[0] ?? ""
}

/**
 * One file's change as an edit-text op: the changed lines as they are now, and as they will be. Whole lines, so the
 * find text is the same wherever it is replayed; widened until it is found once.
 */
export function textEdit(file: string, before: string, after: string): { op: "edit-text"; file: string; find: string; replace: string } | null {
  if (before === after) return null
  let a = 0
  while (a < before.length && a < after.length && before[a] === after[a]) a++
  let z = 0
  while (z < before.length - a && z < after.length - a && before[before.length - 1 - z] === after[after.length - 1 - z]) z++
  let from = lineStart(before, a)
  let to = before.indexOf("\n", before.length - z)
  if (to < 0) to = before.length
  // widen by a line each side until the text is found once in the file
  for (;;) {
    const find = before.slice(from, to)
    if (find && before.indexOf(find) === before.lastIndexOf(find)) break
    if (from === 0 && to === before.length) break
    from = from > 0 ? lineStart(before, from - 1) : 0
    const nl = before.indexOf("\n", to + 1)
    to = to < before.length ? (nl < 0 ? before.length : nl) : to
  }
  const tail = before.length - to
  return { op: "edit-text", file, find: before.slice(from, to), replace: after.slice(from, after.length - tail) }
}

/** An edit-text op applied: its find text must be in the file once. */
export function applyTextEdit(text: string, op: { file: string; find: string; replace: string }): string {
  const at = text.indexOf(op.find)
  if (at < 0 || text.indexOf(op.find, at + 1) >= 0) throw new Error(`${op.file} changed since the fix was made: the lines it changes are ${at < 0 ? "not there" : "there more than once"} any more.`)
  return text.slice(0, at) + op.replace + text.slice(at + op.find.length)
}
