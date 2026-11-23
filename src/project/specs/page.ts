/**
 * The readable spec page (docs/specs/fixes.md) as HTML, served by the app at /__canvas/specs/page: the same document a
 * person reads in the repo and an agent reads as JSON. A small converter for the Markdown the page generator writes
 * (headings, paragraphs, lists, tables, bold, code, links, its own anchors), not for Markdown in general.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** Inline Markdown: `code`, **bold**, [text](url), *emphasis*. */
export function inline(md: string): string {
  const codes: string[] = []
  let s = md.replace(/`([^`]+)`/g, (_, c: string) => `\u0000${codes.push(c) - 1}\u0000`)
  s = esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t: string, u: string) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noreferrer"' : ""}>${t}</a>`)
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:]|$)/g, "$1<em>$2</em>")
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => `<code>${esc(codes[Number(i)])}</code>`)
}

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"))

export function specPageHtml(md: string): string {
  const out: string[] = []
  const lines = md.split("\n")
  let para: string[] = []
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`)
    para = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^<!--.*-->$/.test(line.trim())) continue
    const anchor = /^<a id="([\w-]+)"><\/a>$/.exec(line.trim())
    if (anchor) {
      flush()
      out.push(`<a id="${anchor[1]}"></a>`)
      continue
    }
    const h = /^(#{1,3}) (.*)$/.exec(line)
    if (h) {
      flush()
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`)
      continue
    }
    if (line.startsWith("|")) {
      flush()
      const rows: string[] = []
      while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++])
      i--
      const [head, , ...body] = rows
      out.push(`<div class="table"><table><thead><tr>${cells(head).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`)
      continue
    }
    if (line.startsWith("- ")) {
      flush()
      const items: string[] = []
      while (i < lines.length && lines[i].startsWith("- ")) items.push(lines[i++].slice(2))
      i--
      out.push(`<ul>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`)
      continue
    }
    if (!line.trim()) flush()
    else para.push(line.trim())
  }
  flush()
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fix spec · Fettle UI</title>
<style>
:root { color-scheme: light dark; --fg: #1c1917; --muted: #57534e; --line: #e7e5e4; --bg: #fff; --code: #f5f5f4; --link: #1d4ed8; --mark: #fef9c3; }
@media (prefers-color-scheme: dark) { :root { --fg: #e7e5e4; --muted: #a8a29e; --line: #44403c; --bg: #1c1917; --code: #292524; --link: #93c5fd; --mark: #422006; } }
body { margin: 0; background: var(--bg); color: var(--fg); font: 14px/1.55 system-ui, sans-serif; }
main { max-width: 64rem; margin: 0 auto; padding: 24px 16px 96px; }
h1 { font-size: 24px; } h2 { font-size: 19px; margin-top: 40px; border-bottom: 1px solid var(--line); padding-bottom: 4px; } h3 { font-size: 16px; margin-top: 28px; }
a { color: var(--link); } code { background: var(--code); padding: 1px 4px; border-radius: 4px; font-size: 12.5px; }
.table { overflow-x: auto; } table { border-collapse: collapse; margin: 8px 0; font-size: 13px; } th, td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; vertical-align: top; }
a[id]:target + h3 { background: var(--mark); border-radius: 4px; padding: 2px 4px; margin-left: -4px; }
.note { color: var(--muted); font-size: 13px; }
</style></head>
<body><main>
<p class="note">The fix spec as people read it: made from <code>specs/fixes.json</code>, which agents read (<a href="/__canvas/specs">GET /__canvas/specs</a>). The same page is <code>docs/specs/fixes.md</code> in the repo.</p>
${out.join("\n")}
</main></body></html>
`
}
