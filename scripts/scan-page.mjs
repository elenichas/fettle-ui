/**
 * Scans a page project (an app written as plain HTML, CSS and scripts, no component framework) and writes
 * src/projects/<id>/scan.json in the same shape as scripts/scan-project.mjs does for React repos.
 *
 * A component is a part of the page named in config.components: a root selector (what the canvas outlines and
 * checks) and the classes its rules use. A theme is a set of CSS variables defined on a scope (":root" for the
 * whole app, ".developer-panel" for one part of it), with one or more appearances (light and dark are two rule
 * blocks for the same theme). Every component belongs to one or more themes.
 *
 *   node scripts/scan-project.mjs parcel                                       (dispatches here)
 *   node scripts/scan-project.mjs parcel --check-page <draft dir> --component <name>
 */
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"

export function scanPage({ id, root, projectDir, config, repo }) {
  const read = (f, dir = repo) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), "utf8") : "")
  const styles = config.page.files.filter((f) => f.endsWith(".css"))
  const markup = config.page.files.filter((f) => /\.(html|js)$/.test(f))
  const lineOf = (text, i) => text.slice(0, i).split("\n").length

  /* ---------- CSS ---------- */

  const rulesOf = (css) => {
    const out = []
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, (c) => " ".repeat(c.length))
    for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = m[1].trim().replace(/\s+/g, " ")
      if (selector.startsWith("@")) continue
      const start = m.index + m[1].length - m[1].trimStart().length
      out.push({ selector, body: m[2], line: lineOf(css, start) })
    }
    return out
  }
  const norm = (s) => s.replace(/\s+/g, " ").replace(/'/g, '"').trim()
  const colourKey = (v) => {
    const s = v.trim().toLowerCase()
    let m = s.match(/^#([0-9a-f]{3,8})$/)
    if (m) {
      let h = m[1]
      if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("")
      if (h.length !== 6 && h.length !== 8) return null
      const n = (i) => parseInt(h.slice(i, i + 2), 16)
      return `${n(0)},${n(2)},${n(4)},${h.length === 8 ? Math.round((n(6) / 255) * 100) / 100 : 1}`
    }
    m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/)
    if (m) {
      const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4])
      return `${Math.round(+m[1])},${Math.round(+m[2])},${Math.round(+m[3])},${Math.round(a * 100) / 100}`
    }
    return null
  }

  /** Rules per stylesheet, from a folder of files (a draft) falling back to the repo. */
  const allRules = (dir) => styles.flatMap((f) => rulesOf(read(f, fs.existsSync(path.join(dir, f)) ? dir : repo)).map((r) => ({ ...r, file: f })))

  /* ---------- themes ---------- */

  const themesOf = (rules) =>
    (config.themes ?? [{ id: "app", name: config.name, scope: ":root" }]).map((t) => {
      const appearances = t.appearances?.length ? t.appearances : [{ id: "default", name: t.name, selector: t.scope }]
      let base = null
      // where the theme's variables are defined, as the code has it now: a fix may have widened the scope
      // (".developer-panel, .developer-peek"); the config only names where it started
      const defining = rules.find((r) => r.selector.split(",").some((x) => norm(x) === norm(t.scope)) && /--[\w-]+\s*:/.test(r.body))
      return {
        id: t.id,
        name: t.name,
        scope: defining && !/^:root\b|^html\b/.test(t.scope) ? defining.selector.split(",").map((x) => x.trim()).join(", ") : t.scope,
        appearances: appearances.map((a) => {
          const own = new Map()
          for (const r of rules) if (r.selector.split(",").some((s) => norm(s) === norm(a.selector))) for (const d of r.body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) own.set(d[1].slice(2), d[2].trim())
          // a later appearance inherits what it does not override (dark keeps the light theme's radius)
          const merged = new Map([...(base ?? new Map()), ...own])
          base ??= own
          return { id: a.id, name: a.name, selector: a.selector, attrs: a.attrs, tokens: [...merged].map(([name, value]) => ({ name, value })), defined: [...own.keys()] }
        }),
      }
    })

  /* ---------- components ---------- */

  const classMatcher = (cls) => (cls.endsWith("*") ? new RegExp(`\\.${cls.slice(0, -1).replace(/-/g, "\\-")}[\\w-]*`) : new RegExp(`\\.${cls.replace(/-/g, "\\-")}(?![\\w-])`))
  const componentRules = (c, rules) => {
    const ms = (c.classes ?? [...c.selector.matchAll(/\.([\w-]+)/g)].map((m) => m[1])).map(classMatcher)
    // a component in a scoped theme only owns the rules written for that scope (shared classes have one rule set per theme)
    return rules.filter((r) => ms.some((m) => m.test(r.selector)) && (!c.within || r.selector.includes(c.within)) && !(c.without ?? []).some((w) => r.selector.includes(w)))
  }

  /** What shows the component was not built with its theme. */
  function findingsFor(c, rules, themes) {
    const theme = themes.find((t) => t.id === c.theme) ?? themes[0]
    const others = themes.filter((t) => t !== theme)
    const own = componentRules(c, rules).filter((r) => !theme.appearances.some((a) => norm(a.selector) === norm(r.selector)))
    const tokenOf = (t, key) => t.appearances.flatMap((a) => a.tokens).find((x) => colourKey(x.value) === key)
    const findings = []
    // (whether the theme's variables reach the component is a question about the page, not the stylesheet: rules
    // like ".developer-header" are inside the panel on the page. The preview checks it where the page is running.)
    const literal = { own: new Map(), other: new Map(), loose: new Map() }
    let usesVars = false
    for (const r of own) {
      for (const d of r.body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) {
        if (d[1].startsWith("--")) continue
        if (/var\(--/.test(d[2])) usesVars = true
        for (const lit of d[2].replace(/var\([^)]*\)/g, "").matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g)) {
          const key = colourKey(lit[0])
          if (!key || /,0$/.test(key)) continue
          // shadows and overlays in black or white with alpha are depth, not colour
          if (/^(0,0,0|255,255,255),(0?\.\d+)$/.test(key) && /shadow|background-image/.test(d[1])) continue
          const mine = tokenOf(theme, key)
          const theirs = others.map((t) => [t, tokenOf(t, key)]).find(([, x]) => x)
          const at = `${r.file}:${r.line}`
          if (mine) literal.own.set(lit[0], { name: mine.name, at })
          else if (theirs) literal.other.set(lit[0], { theme: theirs[0].name, name: theirs[1].name, at })
          else literal.loose.set(lit[0], at)
        }
      }
    }
    if (literal.own.size) {
      const all = [...literal.own]
      findings.push({ level: "issue", text: `${all.length} hard-coded colour${all.length > 1 ? "s" : ""} that ${all.length > 1 ? "are" : "is"} the ${theme.name} theme's own variable${all.length > 1 ? "s" : ""} (${all.slice(0, 4).map(([k, v]) => `${k} = --${v.name}`).join(", ")}): ${all.length > 1 ? "they do" : "it does"} not follow a theme change.`, where: all[0][1].at, rule: "fettle/hard-coded-colours" })
    }
    if (literal.other.size)
      findings.push({ level: "issue", text: `Uses another theme's colours: ${[...literal.other].slice(0, 3).map(([k, v]) => `${k} (--${v.name} of ${v.theme})`).join(", ")}.`, where: [...literal.other][0][1].at, rule: "fettle/other-theme-colours" })
    if (literal.loose.size) findings.push({ level: "warn", text: `${literal.loose.size} colour${literal.loose.size > 1 ? "s" : ""} not in the ${theme.name} theme (${[...literal.loose.keys()].slice(0, 4).join(", ")}).`, where: [...literal.loose.values()][0], rule: "fettle/off-theme-colours" })
    if (own.length && !usesVars) findings.push({ level: "issue", text: `Uses none of the ${theme.name} theme's variables, so a theme change does not reach it.`, rule: "fettle/no-tokens" })
    if (config.rules) {
      const tiny = own.flatMap((r) => [...r.body.matchAll(/font(?:-size)?\s*:[^;]*?([\d.]+)(px|rem)\b/g)].map((m) => +m[1] * (m[2] === "rem" ? 16 : 1))).filter((s) => s < (config.autofix?.minText ?? 12))
      if (tiny.length) findings.push({ level: "issue", text: `Text at ${[...new Set(tiny)].join(", ")}px, under the ${config.autofix?.minText ?? 12}px minimum.`, rule: "fettle/small-text" })
    }
    return findings
  }

  const markupText = Object.fromEntries(markup.map((f) => [f, read(f)]))
  /** Where the component's markup is written: its root class in the page or in the scripts' template strings. */
  const usageOf = (c) => {
    const cls = [...c.selector.matchAll(/\.([\w-]+)/g)].map((m) => m[1]).pop()
    if (!cls) return []
    const re = new RegExp(`class(?:Name)?=["'\`][^"'\`]*(?<![\\w-])${cls}(?![\\w-])|classList\\.(?:add|toggle)\\(["']${cls}["']`, "g")
    return Object.entries(markupText).flatMap(([f, text]) => [...text.matchAll(re)].map((m) => ({ name: c.name, file: f, line: lineOf(text, m.index), inside: null })))
  }

  function build(dir = repo) {
    const rules = allRules(dir)
    const themes = themesOf(rules)
    // a component whose markup and own rules are both gone was removed (its config line can go too)
    const rootOf = (c) => c.selector.match(/\.[\w-]+/g)?.pop() ?? c.selector
    const gone = (c) => !usageOf(c).length && !componentRules(c, rules).some((r) => r.selector.includes(rootOf(c)))
    const components = (config.components ?? []).filter((c) => !gone(c)).map((c) => {
      const own = componentRules(c, rules)
      // where it is: the first rule for its own root class (two components can share a first rule)
      const rootCls = c.selector.match(/\.[\w-]+/g)?.pop()
      const first = own.find((r) => rootCls && new RegExp(`\\${rootCls}(?![\\w-])`).test(r.selector)) ?? own[0] ?? { file: styles[0], line: 1 }
      return {
        name: c.name,
        selector: c.selector,
        theme: c.theme ?? themes[0].id,
        file: first.file,
        line: first.line,
        library: true,
        exported: true,
        props: "",
        rules: own.map((r) => ({ file: r.file, line: r.line, selector: r.selector })),
        findings: [
          ...findingsFor(c, rules, themes),
          // nothing writes its root any more: the rules are left over from an earlier version of the page
          ...(() => {
            if (usageOf(c).length) return []
            const root = c.selector.match(/\.[\w-]+/g)?.pop() ?? c.selector
            const left = own.filter((r) => r.selector.includes(root))
            return [{ level: "warn", text: `No markup in the page or its scripts has ${root}: its ${left.length} CSS rule${left.length === 1 ? " is" : "s are"} probably left over (${[...new Set(left.map((r) => `${r.file}:${r.line}`))].slice(0, 4).join(", ")}). Remove them, or say where it is used.`, where: left[0] ? `${left[0].file}:${left[0].line}` : undefined }]
          })(),
        ],
      }
    })
    return { rules, themes, components }
  }

  /* ---------- check mode: re-check a draft fix with the same rules ---------- */

  const at = process.argv.indexOf("--check-page")
  if (at > 0) {
    const dir = path.resolve(process.argv[at + 1])
    const name = process.argv[process.argv.indexOf("--component") + 1]
    const now = build(dir).components.find((c) => c.name === name)?.findings ?? []
    const was = build(repo).components.find((c) => c.name === name)?.findings ?? []
    const kind = (t) => t.replace(/\([^)]*\)/g, "").replace(/[\d.]+(px)?/g, "N").trim()
    const count = (t) => Number(t.match(/^(\d+)/)?.[1] ?? 1)
    const before = new Map(was.map((f) => [kind(f.text), f]))
    console.log(JSON.stringify(now.map((f) => (before.get(kind(f.text)) && count(f.text) <= count(before.get(kind(f.text)).text) ? { ...f, level: "info", text: `${f.text} (already in the original)` } : f))))
    process.exit(0)
  }

  const { rules, themes, components } = build()
  let commit = ""
  try {
    commit = execSync("git rev-parse --short HEAD", { cwd: repo }).toString().trim()
  } catch {
    /* not a git checkout */
  }
  // the type and radius scales, per theme (a developer panel often has its own, denser one)
  const tally = (prop) => {
    const map = new Map()
    for (const r of rules)
      for (const m of r.body.matchAll(new RegExp(`${prop}\\s*:\\s*([^;]+)`, "g"))) {
        const v = m[1].match(/([\d.]+)(px|rem)\b/)
        if (!v) continue
        const px = +v[1] * (v[2] === "rem" ? 16 : 1)
        const key = `${Math.round(px * 100) / 100}px`
        const e = map.get(key) ?? { value: key, px, count: 0, at: [] }
        e.count++
        if (e.at.length < 8) e.at.push(`${r.file}:${r.line}`)
        map.set(key, e)
      }
    return [...map.values()].sort((a, b) => b.count - a.count)
  }
  // how the user moves around: links to views (#sales) and the controls the scripts listen to.
  // An SVG <use href="#icon"> points at a sprite, not a place: it is not navigation.
  const navigation = []
  for (const [f, text] of Object.entries(markupText))
    for (const m of text.matchAll(/(?<!<use\b[^>]*)href="#([\w-]+)"|location\.hash\s*=\s*["']([\w-]+)["']|data-view="([\w-]+)"/g))
      navigation.push({ call: `#${m[1] ?? m[2] ?? m[3]}`, file: f, line: lineOf(text, m.index), inside: null })

  const out = {
    project: config.id,
    repo: config.repo,
    kind: "page",
    commit,
    scannedAt: new Date().toISOString(),
    files: config.page.files.length,
    tokens: themes[0].appearances[0].tokens,
    themes,
    utilities: [],
    typeSizes: tally("font-size"),
    radii: tally("border-radius"),
    surfaces: [],
    rawButtons: [],
    libraryButtons: [],
    components,
    duplicates: [],
    usage: components.flatMap((c) => usageOf(c)),
    navigation,
    unusedKit: null,
  }

  /* ---------- what changed since the last scan, and where components moved ---------- */

  const scanPath = path.join(projectDir, "scan.json")
  const changesPath = path.join(projectDir, "changes.json")
  const prev = fs.existsSync(scanPath) ? JSON.parse(fs.readFileSync(scanPath, "utf8")) : null
  const git = (...args) => {
    try {
      return execSync(`git ${args.join(" ")}`, { cwd: repo }).toString().trim()
    } catch {
      return ""
    }
  }
  let changes = fs.existsSync(changesPath) ? JSON.parse(fs.readFileSync(changesPath, "utf8")) : null
  if (!prev || !changes) changes = { from: null, to: commit, at: out.scannedAt, commits: [], changedFiles: [], added: [], removed: [] }
  else if (prev.commit !== commit) {
    const commits = git("log", "--format=%h%x09%an%x09%aI%x09%s", `${prev.commit}..${commit}`)
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const [sha, author, date, ...subject] = l.split("\t")
        return { sha, author, date, subject: subject.join("\t") }
      })
    // components are named in config.components, so main cannot add one by itself: nothing arrives in the inbox
    const now = new Set(components.map((c) => c.name))
    changes = { from: prev.commit, to: commit, at: out.scannedAt, commits, changedFiles: git("diff", "--name-only", prev.commit, commit).split("\n").filter(Boolean), added: [], removed: (prev.components ?? []).filter((c) => !now.has(c.name)).map((c) => ({ name: c.name, file: c.file })) }
  }
  const moved = {}
  const nowAt = new Map(components.map((c) => [`${c.file}~${c.name}`, c.line]))
  for (const [from, line] of Object.entries(prev?.moved ?? {})) {
    const name = (prev?.components ?? []).find((c) => `${c.file}:${c.line}` === `${from.split(":")[0]}:${line}`)?.name
    const to = name ? nowAt.get(`${from.split(":")[0]}~${name}`) : undefined
    if (to !== undefined && `${from.split(":")[0]}:${to}` !== from) moved[from] = to
  }
  for (const c of prev?.components ?? []) {
    const to = nowAt.get(`${c.file}~${c.name}`)
    if (to !== undefined && to !== c.line) moved[`${c.file}:${c.line}`] = to
  }
  out.moved = moved
  fs.writeFileSync(changesPath, JSON.stringify(changes, null, 2) + "\n")
  fs.writeFileSync(scanPath, JSON.stringify(out, null, 2) + "\n")
  console.log(
    `${config.name} @ ${commit}: ${config.page.files.length} files, ${themes.length} themes (${themes.map((t) => `${t.name}: ${t.appearances.map((a) => `${a.name} ${a.tokens.length}`).join(", ")}`).join("; ")}), ` +
      `${components.length} components, ${components.reduce((n, c) => n + c.findings.length, 0)} findings`,
  )
}
