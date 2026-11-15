/**
 * The consistency check (no AI): things that should look the same, and the ones that do not.
 *
 * Two kinds of family:
 * - surfaces: card-like class lists (a fill and a corner radius), grouped by fill and radius; within a family the
 *   border, shadow and ring should agree (padding is left alone: compact and roomy cards are both right)
 * - uses of a library component: <Card className="…"> across the app; most uses keep its look, a few change its
 *   border or shadow
 * A family needs 3 members and a clear majority (60%) before the ones that differ are reported, each with what the
 * majority does, so it can be aligned (or kept, and the difference made a variant).
 */

const base = (cls) => cls.split(/\s+/).filter((t) => t && !t.includes(":"))
const FILL = /^bg-(?!transparent$|clip-|gradient-|no-repeat$|cover$|contain$|center$|fixed$|none$|repeat|origin-|blend-|local$|scroll$|bottom|top|left|right)/
const RADIUS = /^rounded(-(?!full$)[\w[\].-]+)?$/
const BORDER = /^border(-(?:[trblxy]|[0-9]+|\[[^\]]+\]|[trblxy]-[0-9]+|0|none|solid|dashed|dotted))?$/
const BORDER_COLOUR = /^border-(?![trblxy]$|[0-9]+$|\[\d|[trblxy]-|0$|none$|solid$|dashed$|dotted$|collapse$|separate$|spacing)[\w-]+(\/\d+)?$/
const SHADOW = /^shadow(-[\w[\]./-]+)?$/
const RING = /^ring(-[\w[\]./-]+)?$/

/** How a class list draws its outline and depth: border (width and colour), shadow, ring. */
function look(tokens) {
  const width = tokens.filter((t) => BORDER.test(t))
  const colour = tokens.filter((t) => BORDER_COLOUR.test(t))
  const none = width.some((t) => t === "border-0" || t === "border-none")
  return {
    border: none || !width.length ? "no border" : [...width, ...colour].sort().join(" "),
    shadow: tokens.filter((t) => SHADOW.test(t) && t !== "shadow-none").sort().join(" ") || "no shadow",
    ring: tokens.filter((t) => RING.test(t) && !/^ring-offset/.test(t) && t !== "ring-0").sort().join(" ") || "no ring",
  }
}

/** For each property, the majority value and the members that differ from it (when the majority is clear). */
function deviations(members, family, label) {
  const out = []
  if (members.length < 3) return out
  for (const prop of ["border", "shadow", "ring"]) {
    const count = new Map()
    for (const m of members) count.set(m.look[prop], (count.get(m.look[prop]) ?? 0) + 1)
    if (count.size < 2) continue
    const [majority, n] = [...count].sort((a, b) => b[1] - a[1])[0]
    if (n / members.length < 0.6) continue
    for (const m of members)
      if (m.look[prop] !== majority) out.push({ family, label, prop, value: m.look[prop], majority, agree: n, of: members.length, file: m.file, line: m.line, cls: m.cls })
  }
  return out
}

/** classStrings: [{ file, line, cls }] (every class list in the code); uses: [{ file, line, component, cls|null }]. */
export function consistency(classStrings, uses) {
  const families = []
  const found = []
  // surfaces
  const surfaces = new Map()
  for (const c of classStrings) {
    const t = base(c.cls)
    const fill = t.find((x) => FILL.test(x))
    const radius = t.find((x) => RADIUS.test(x))
    if (!fill || !radius) continue
    const key = `${fill} ${radius}`
    surfaces.set(key, [...(surfaces.get(key) ?? []), { file: c.file, line: c.line, cls: c.cls, look: look(t) }])
  }
  for (const [key, members] of surfaces) {
    if (members.length < 3) continue
    const id = `surface-${key.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "")}`
    const label = `Surface ${key.replace(" ", ", ")}`
    families.push({ id, label, kind: "surface", size: members.length })
    found.push(...deviations(members, id, label))
  }
  // uses of a component (its own look is the default: a use without border or shadow classes keeps it)
  const byComponent = new Map()
  for (const u of uses) byComponent.set(u.component, [...(byComponent.get(u.component) ?? []), u])
  for (const [component, list] of byComponent) {
    if (list.length < 3) continue
    const members = list.map((u) => {
      const t = base(u.cls ?? "")
      const l = look(t)
      // only what the use changes counts: no classes of a kind means the component's own
      return { file: u.file, line: u.line, cls: u.cls ?? "", look: { border: t.some((x) => BORDER.test(x) || BORDER_COLOUR.test(x)) ? l.border : "its own border", shadow: t.some((x) => SHADOW.test(x)) ? (l.shadow === "no shadow" ? "shadow-none" : l.shadow) : "its own shadow", ring: t.some((x) => RING.test(x)) ? l.ring : "its own ring" } }
    })
    const id = `component-${component}`
    const label = `${component} uses`
    families.push({ id, label, kind: "component", size: members.length })
    found.push(...deviations(members, id, label))
  }
  return { families, deviations: found }
}
