/**
 * A page app's components and views, read from its own files (no AI).
 *
 * An app written as plain HTML, CSS and scripts has no component files, but it still has components: the parts its
 * stylesheet gives a box of their own (a class with its own rule that draws something: a fill, a border, a radius, a
 * shadow), together with the classes that belong to them (`.sidebar-header` and `.sidebar .brand` belong to
 * `.sidebar`). This finds them the way a person reading the stylesheet would:
 *
 * - a root is a class with a rule of its own that draws a box, and that the markup (the page or a script's
 *   template) really uses;
 * - a class named after another root (`stat-card-value` after `stat-card`), or only ever styled inside another root
 *   (`.sidebar .brand`), is a part of that root, not a component;
 * - wrappers that hold the whole app (`app-*`, `layout`, `main`) and state classes (`active`, `hidden`) are not
 *   components.
 *
 * Views are the app's own navigation: links to "#something" that mark a view (`data-view`, or inside a <nav>), each
 * reached by pressing the link's text. Onboarding then looks for every component on the running page and drops what
 * it cannot find, so a wrong guess here costs a line in the notes, not a broken canvas.
 */

const WRAPPERS = /^(app|layout|container|wrapper|main|content|root|view|views|body|page|screen|shell|surface|icon-library)$/
const WRAPPER_PREFIX = /^(app|layout|container|wrapper|root)-/
const STATES = /^(active|inactive|hidden|visible|open|closed|selected|disabled|loading|is-.*|has-.*|sr-only|visually-hidden|skip-link|dark|light|compact|narrow|tiny)$/
const DRAWS = /(?:^|[;{\s])(?:background(?:-color)?|border(?:-(?:top|bottom|left|right|color|width|style))?|box-shadow|border-radius|outline)\s*:/

const title = (cls) => {
  const words = cls.replace(/[-_]+/g, " ").trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Every rule as { selectors: [each selector, as its chain of compound parts], body }, at-rules entered. */
export function cssRules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, " ")
  const out = []
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const head = m[1].trim()
    if (!head || head.startsWith("@") || /^(from|to|\d+%)/.test(head)) continue
    const selectors = head.split(",").map((s) => s.trim()).filter(Boolean)
    out.push({ selectors, body: m[2] })
  }
  return out
}

const classesIn = (text) => [...text.matchAll(/\.(-?[a-zA-Z_][\w-]*)/g)].map((m) => m[1])
/** The compound a selector ends on (what it styles), and the classes before it (where). */
const subjectOf = (selector) => {
  const parts = selector.replace(/\s*([>+~])\s*/g, " ").split(/\s+/)
  return { subject: classesIn(parts[parts.length - 1]), ancestors: parts.slice(0, -1).flatMap(classesIn) }
}

/**
 * @param {{ css: string, markup: string, html: string }} files the stylesheets joined, every page and script joined, and the page itself
 * @returns {{ components: Array<{ name: string, selector: string, classes: string[] }>, views: Array<{ id: string, title: string, drive: string[] }> }}
 */
export function pageComponentsFromCode({ css, markup, html }, { limit = 24 } = {}) {
  const rules = cssRules(css)
  const used = (cls) => new RegExp(`(^|[\\s"'\`.])${cls.replace(/[-]/g, "\\-")}($|[\\s"'\`])`).test(markup)

  // what each class is styled as: on its own (a root's own rule), and inside which other classes
  const own = new Map() // class -> { rules, draws }
  const inside = new Map() // class -> Set of ancestor classes it is styled under
  const alone = new Set() // classes that have a rule with no ancestor class
  for (const r of rules) {
    for (const s of r.selectors) {
      const { subject, ancestors } = subjectOf(s)
      for (const c of subject) {
        const o = own.get(c) ?? { rules: 0, draws: false }
        o.rules++
        if (!ancestors.length && subject[0] === c && DRAWS.test(r.body)) o.draws = true
        own.set(c, o)
        if (ancestors.length) inside.set(c, new Set([...(inside.get(c) ?? []), ...ancestors]))
        else alone.add(c)
      }
    }
  }

  let roots = [...own.entries()]
    .filter(([c, o]) => o.draws && !WRAPPERS.test(c) && !WRAPPER_PREFIX.test(c) && !STATES.test(c) && used(c))
    .map(([c]) => c)
  // named after another root: a part of it
  roots = roots.filter((c) => !roots.some((r) => r !== c && c.startsWith(r + "-")))
  // only ever styled inside one other root: a part of that one
  roots = roots.filter((c) => alone.has(c) || ![...(inside.get(c) ?? [])].some((a) => roots.includes(a)))

  const partsOf = (root) => {
    const parts = new Set()
    for (const [c, ancestors] of inside) if (c !== root && ancestors.has(root) && !alone.has(c) && !roots.includes(c)) parts.add(c)
    return [...parts]
  }
  const weight = (root) => [...own.entries()].filter(([c]) => c === root || c.startsWith(root + "-")).reduce((n, [, o]) => n + o.rules, 0)
  const components = roots
    .map((root) => ({ root, weight: weight(root) }))
    .sort((a, b) => b.weight - a.weight || a.root.localeCompare(b.root))
    .slice(0, limit)
    .map(({ root }) => ({ name: title(root), selector: `.${root}`, classes: [`${root}*`, ...partsOf(root)] }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return { components, views: viewsFromLinks(html) }
}

/** The app's views, from the links its navigation offers: <a href="#sales" data-view="sales">Sales & profit</a>. */
export function viewsFromLinks(html) {
  const text = (inner) =>
    inner
      .replace(/<svg[\s\S]*?<\/svg>/g, "")
      .replace(/<span[^>]*class="[^"]*(?:count|badge)[^"]*"[^>]*>[\s\S]*?<\/span>/g, "")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim()
  const navs = [...html.matchAll(/<nav\b[\s\S]*?<\/nav>/g)].map((m) => m[0]).join("\n")
  const links = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .map((m) => ({ attrs: m[1], label: text(m[2]), at: m.index }))
    .filter((l) => l.label && l.label.length <= 40 && /href="#[\w-]+"/.test(l.attrs) && (/data-view=/.test(l.attrs) || navs.includes(l.attrs)))
  const seen = new Set()
  const views = []
  for (const l of links) {
    const id = /data-view="([\w-]+)"/.exec(l.attrs)?.[1] ?? /href="#([\w-]+)"/.exec(l.attrs)[1]
    if (seen.has(id)) continue
    seen.add(id)
    // the view the page starts on needs no press; a narrow window may hide the navigation behind a button first
    const first = /class="[^"]*\bactive\b/.test(l.attrs) || /aria-current=/.test(l.attrs)
    views.push({ id, title: l.label, drive: first ? [] : [l.label] })
  }
  if (views.length && !views.some((v) => !v.drive.length)) views[0].drive = []
  return views.slice(0, 12)
}
