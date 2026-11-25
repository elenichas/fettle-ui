/**
 * Sample content written from the code, without AI: specimens.tsx for a React library, so its components render on
 * the canvas the way they are put together, not empty.
 *
 * - a component family (Card, CardHeader, CardTitle, …) renders composed, its parts nested as their names say
 * - known Radix / shadcn compounds (Avatar, RadioGroup, Tabs, Select, Accordion, Table, menus and dialogs) use their
 *   recipe: the root they must be inside, the value an item needs, open where a trigger would open them
 * - a component with cva variants shows each variant and each size
 * - a field (input, textarea) gets a placeholder and no children; any other ui component gets its name as its text
 * Components outside a ui folder, and not part of a family, are left out: they render with no props (or get sample
 * content from the AI step, or by hand). Every specimen gets the parts through useParts, so drafts swap in.
 */
import fs from "node:fs"
import path from "node:path"
import { exportsOf } from "./setup.mjs"

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "")

/** The object literal that starts at text[open] ("{"), with nested braces and strings skipped. */
function objectAt(text, open) {
  let depth = 0
  let quote = null
  for (let i = open; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (ch === quote && text[i - 1] !== "\\") quote = null
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch
    else if (ch === "{") depth++
    else if (ch === "}" && --depth === 0) return text.slice(open + 1, i)
  }
  return ""
}
/** The keys of an object literal's body, at its top level. */
function keysOf(body) {
  const keys = []
  let depth = 0
  let quote = null
  let start = 0
  for (let i = 0; i <= body.length; i++) {
    const ch = body[i]
    if (quote) {
      if (ch === quote && body[i - 1] !== "\\") quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch
    else if (ch === "{" || ch === "[" || ch === "(") depth++
    else if (ch === "}" || ch === "]" || ch === ")") depth--
    else if ((ch === "," || i === body.length) && depth === 0) {
      const k = body.slice(start, i).match(/^\s*["']?([\w-]+)["']?\s*:/)?.[1]
      if (k) keys.push(k)
      start = i + 1
    }
  }
  return keys
}

/** cva variants in a file: { buttonVariants: { variant: ["default", …], size: ["sm", …] } }. */
export function cvaVariants(text) {
  const out = {}
  for (const m of text.matchAll(/(?:const|let)\s+(\w+)\s*=\s*cva\(/g)) {
    const from = text.indexOf("variants:", m.index)
    if (from < 0) continue
    const body = objectAt(text, text.indexOf("{", from))
    const groups = {}
    for (const key of keysOf(body)) {
      const at = body.search(new RegExp(`["']?${key}["']?\\s*:\\s*{`))
      if (at >= 0) groups[key] = keysOf(objectAt(body, body.indexOf("{", at)))
    }
    out[m[1]] = groups
  }
  return out
}

/** The source of one exported component (from its declaration to the next top-level declaration). */
function sourceOf(text, name) {
  const at = text.search(new RegExp(`(?:function|const)\\s+${name}\\b`))
  if (at < 0) return ""
  const rest = text.slice(at + name.length + 8)
  const next = rest.search(/\n(?:export\s+)?(?:function|const)\s+[A-Z]/)
  return text.slice(at, at + name.length + 8 + (next < 0 ? rest.length : next))
}

const words = (name) => name.replace(/([a-z])([A-Z])/g, "$1 $2")
/** Text for a part, by what its name says it is. */
function textFor(part, root) {
  const role = part.slice(root.length) || part
  if (/Title$/.test(role)) return `${words(root)} title`
  if (/Description$/.test(role)) return "A short description of what this is."
  if (/Content$/.test(role)) return "Content goes here."
  if (/Footer$/.test(role)) return "Footer"
  if (/Action$/.test(role)) return "Action"
  if (/Fallback$/.test(role)) return "AB"
  if (/Trigger$/.test(role)) return "Open"
  if (/Label$/.test(role)) return "Label"
  if (/Caption$/.test(role)) return "A caption"
  return words(part)
}
const SKIP_PART = /(Portal|Overlay|Provider|Primitive|Viewport|ScrollUpButton|ScrollDownButton|Indicator)$/
const IMAGE = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='%23cbd5e1'/></svg>"

/** Known compounds: the root's name → JSX (P is the parts; has(name) says whether the library has that part). */
const RECIPES = {
  Avatar: (has) => `<P.Avatar>${has("AvatarImage") ? `<P.AvatarImage src="${IMAGE}" alt="" />` : ""}${has("AvatarFallback") ? "<P.AvatarFallback>AB</P.AvatarFallback>" : ""}</P.Avatar>
          <P.Avatar>${has("AvatarFallback") ? "<P.AvatarFallback>CD</P.AvatarFallback>" : ""}</P.Avatar>`,
  RadioGroup: (has) =>
    `<P.RadioGroup defaultValue="a">${["a", "b", "c"].map((v) => `<label style={{ display: "flex", gap: 8, alignItems: "center" }}>${has("RadioGroupItem") ? `<P.RadioGroupItem value="${v}" />` : ""} Option ${v.toUpperCase()}</label>`).join("")}</P.RadioGroup>`,
  Tabs: (has) =>
    `<P.Tabs defaultValue="a">${has("TabsList") ? `<P.TabsList>${has("TabsTrigger") ? `<P.TabsTrigger value="a">First</P.TabsTrigger><P.TabsTrigger value="b">Second</P.TabsTrigger>` : ""}</P.TabsList>` : ""}${has("TabsContent") ? `<P.TabsContent value="a">The first tab's content.</P.TabsContent><P.TabsContent value="b">The second tab's content.</P.TabsContent>` : ""}</P.Tabs>`,
  Accordion: (has) =>
    `<P.Accordion type="single" collapsible defaultValue="a" style={{ width: 360 }}>${["a", "b"].map((v, i) => `<P.AccordionItem value="${v}">${has("AccordionTrigger") ? `<P.AccordionTrigger>Question ${i + 1}</P.AccordionTrigger>` : ""}${has("AccordionContent") ? `<P.AccordionContent>The answer to question ${i + 1}.</P.AccordionContent>` : ""}</P.AccordionItem>`).join("")}</P.Accordion>`,
  Select: (has) =>
    `<P.Select defaultValue="a" open>${has("SelectTrigger") ? `<P.SelectTrigger style={{ width: 200 }}>${has("SelectValue") ? `<P.SelectValue placeholder="Choose one" />` : ""}</P.SelectTrigger>` : ""}${has("SelectContent") ? `<P.SelectContent>${has("SelectItem") ? `<P.SelectItem value="a">First</P.SelectItem><P.SelectItem value="b">Second</P.SelectItem>` : ""}</P.SelectContent>` : ""}</P.Select>`,
  Table: (has) =>
    `<P.Table>${has("TableCaption") ? "<P.TableCaption>A caption</P.TableCaption>" : ""}${has("TableHeader") ? `<P.TableHeader><P.TableRow><P.TableHead>Name</P.TableHead><P.TableHead>Status</P.TableHead></P.TableRow></P.TableHeader>` : ""}${has("TableBody") ? `<P.TableBody>${["Ada", "Lin"].map((n) => `<P.TableRow><P.TableCell>${n}</P.TableCell><P.TableCell>Active</P.TableCell></P.TableRow>`).join("")}</P.TableBody>` : ""}</P.Table>`,
  ToggleGroup: (has) => `<P.ToggleGroup type="single" defaultValue="a">${has("ToggleGroupItem") ? ["a", "b", "c"].map((v) => `<P.ToggleGroupItem value="${v}">${v.toUpperCase()}</P.ToggleGroupItem>`).join("") : ""}</P.ToggleGroup>`,
}
/** Roots that open from a trigger: shown open (not modal, so the canvas can still be used). */
const OPENS = /^(Dialog|AlertDialog|Sheet|Drawer|Popover|DropdownMenu|ContextMenu|HoverCard|Tooltip|Menubar|Collapsible|NavigationMenu)$/

/** A family's composed JSX: header parts in the header, then content, footer and the rest. */
function compose(root, parts, has) {
  if (RECIPES[root]) return RECIPES[root](has)
  const inner = parts.filter((p) => p !== root && !SKIP_PART.test(p))
  const header = inner.filter((p) => /(Title|Description|Action)$/.test(p) && has(`${root}Header`))
  const order = (p) => (/Trigger$/.test(p) ? 0 : /Header$/.test(p) ? 1 : /Content$/.test(p) ? 2 : /Footer$/.test(p) ? 4 : 3)
  const leaf = (p) => {
    if (/Image$/.test(p)) return `<P.${p} src="${IMAGE}" alt="" />`
    if (/Separator$/.test(p)) return `<P.${p} />`
    if (/Item$/.test(p)) return `<P.${p} value="${p.toLowerCase()}">${textFor(p, root)}</P.${p}>`
    if (/Close$/.test(p)) return `<P.${p}>Close</P.${p}>`
    if (/Header$/.test(p) && header.length) return `<P.${p}>${header.map((h) => `<P.${h}>${textFor(h, root)}</P.${h}>`).join("")}</P.${p}>`
    if (/Footer$/.test(p) && has("Button")) return `<P.${p}><P.Button>Continue</P.Button></P.${p}>`
    return `<P.${p}>${textFor(p, root)}</P.${p}>`
  }
  const body = inner.filter((p) => !header.includes(p)).sort((a, b) => order(a) - order(b))
  // a trigger stays outside the content; everything else of an opening root goes inside its content
  const opens = OPENS.test(root)
  const content = body.find((p) => /Content$/.test(p))
  const kids = opens && content ? [...body.filter((p) => /Trigger$/.test(p)).map(leaf), `<P.${content}>${body.filter((p) => !/Trigger$/.test(p) && p !== content).map(leaf).join("")}</P.${content}>`] : body.map(leaf)
  const open = opens ? (/^(Dialog|AlertDialog|Sheet|Drawer)$/.test(root) ? " open modal={false}" : " open") : ""
  const provider = parts.find((p) => p === `${root}Provider`)
  const jsx = `<P.${root}${open}>${kids.join("")}</P.${root}>`
  return provider ? `<P.${provider}>${jsx}</P.${provider}>` : jsx
}

/** specimens.tsx source; and which entry ids it covers. */
export function codeSpecimens(config, entries, repo) {
  const out = []
  const covered = []
  const all = new Set(entries.map((e) => e.title))
  const has = (n) => all.has(n)
  const byFile = new Map()
  for (const e of entries) byFile.set(e.file, [...(byFile.get(e.file) ?? []), e])
  for (const [file, list] of byFile) {
    const text = read(path.join(repo, file))
    const names = exportsOf(text)
    const variants = cvaVariants(text)
    const inUi = /(^|\/)ui\//.test(file)
    for (const e of list) {
      const name = e.title
      // its family: the shortest export that this name starts with (Card for CardHeader), and that root's parts
      const root = names.filter((n) => name.startsWith(n) && names.some((m) => m !== n && m.startsWith(n))).sort((a, b) => a.length - b.length)[0]
      let jsx = null
      if (root) {
        const parts = names.filter((n) => n.startsWith(root))
        jsx = `<div style={{ width: 380 }}>${compose(root, parts, has)}</div>`
      } else {
        const src = sourceOf(text, name)
        const own = Object.entries(variants).find(([v]) => src.includes(v))?.[1]
        const field = inUi && /<(input|textarea)\b/.test(src) && !/children/.test(src)
        if (field) jsx = `<P.${name} placeholder="Placeholder" style={{ width: 260 }} />`
        else if (inUi && /<img\b|Primitive\.Image/.test(src)) jsx = `<P.${name} src="${IMAGE}" alt="" />`
        else if (own && Object.keys(own).length) {
          const [first, ...rest] = Object.entries(own)
          const row = (k, vals) => `<div style={row}>${vals.map((v) => `<P.${name} ${k}="${v}">${words(name)} · ${v}</P.${name}>`).join("")}</div>`
          jsx = [row(first[0], first[1]), ...rest.map(([k, vals]) => row(k, vals))].join("")
        } else if (inUi) jsx = /<(hr)\b|Separator/.test(src) ? `<div style={{ width: 240 }}><P.${name} /></div>` : `<P.${name}>${words(name)}</P.${name}>`
      }
      if (!jsx) continue
      covered.push(e.id)
      out.push(`  ${JSON.stringify(e.id)}: function ${name}Sample() {\n    const P = useParts()\n    return <div style={pad}>${jsx}</div>\n  },`)
    }
  }
  const source = `/**
 * Sample content for the ${config.name} canvas, written by onboarding from the code (no AI): component families
 * composed, known compounds by their recipe, cva variants side by side. Edit freely; the AI step, when used, rewrites
 * this file with sample content from how the app uses each component.
 */
import * as React from "react"
import { useParts } from "./parts"

const pad: React.CSSProperties = { padding: 20, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }
${out.some((l) => /style=\{row\}/.test(l)) ? `const row: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }\n` : ""}
export const specimens: Record<string, () => React.ReactNode> = {
${out.join("\n")}
}
`
  return { source, covered }
}
