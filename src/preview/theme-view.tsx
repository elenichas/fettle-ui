/**
 * The app's theme, everything the scan can tell about it (scripts/theme.mjs): its colours and the roles that use
 * them, type and radius scales, fonts, the shapes its library settles (a button's corners), motion, layers and its
 * own utilities. Only what the theme defines: where the code departs from it is a finding on the Theme entry (the
 * Checks), never shown here, so this card reads as the theme and nothing else.
 */
import * as React from "react"

type Step = { name: string; px: number | null; value?: string; from: "app" | "tailwind" }
type Scale = { from: "app" | "tailwind" | "both"; steps: Step[]; base?: { value: string; px: number | null } }
type Pair = { name: string; value: string }
export type ScanTheme = {
  colours: { palette: Array<{ name: string; value: string; class?: boolean }>; roles: Array<{ name: string; value: string; resolved: string; ref?: string; class?: boolean }> }
  typeScale: Scale
  radii: Scale
  fonts: Pair[]
  shadows: Pair[]
  easing: Pair[]
  layers: Pair[]
  spacing: Pair[]
  breakpoints: Pair[]
  other: Pair[]
  utilities: Array<{ name: string; note?: string }>
  appearances: Array<{ selector: string; vars: number; colours: Pair[] }>
  darkVariant?: boolean
  shapes?: Array<{ component: string; where: string; corners: string; sizes: Array<{ name: string; height: number | null; text: string | null }>; variants: string[] }>
}

/**
 * While a person looks at what breaks the theme (the Theme entry's Checks), the canvas marks the theme's parts and
 * tokens it is about, by attribute (project-canvas.tsx): the rest fades, the tokens turn red, each with its count.
 */
const HIGHLIGHT = `
[data-theme-focus] [data-theme-section]:not([data-hl-section]) { opacity: .28; transition: opacity .2s }
[data-hl-section] > div { border-color: #fca5a5 !important }
[data-hl] { position: relative; outline: 2px solid #dc2626; outline-offset: 3px; border-radius: 6px; background: #fef2f2 }
[data-hl][data-hl-note]::after { content: attr(data-hl-note); position: absolute; top: -9px; right: -9px; padding: 1px 6px; border-radius: 999px; background: #dc2626; color: #fff; font: 600 11px/16px -apple-system, system-ui, sans-serif; white-space: nowrap; z-index: 1 }
[data-hl="fixed"] { outline-color: #059669; background: #ecfdf5 }
[data-hl="fixed"][data-hl-note]::after { background: #059669 }
[data-hl-section]:not(:has([data-hl=""])) > div { border-color: #6ee7b7 !important }
`
const mono = "ui-monospace, SFMono-Regular, Menlo, monospace"
const muted = "#5b5f66"
const line = "1px solid #e3e5e8"

function Section({ id, title, hint, children }: { id?: string; title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section data-theme-section={id}>
      <h2 style={{ margin: "0 0 2px", fontSize: 15, fontWeight: 600 }}>{title}</h2>
      {hint && <p style={{ margin: "0 0 10px", color: muted, fontSize: 12 }}>{hint}</p>}
      <div style={{ border: line, borderRadius: 10, padding: 12 }}>{children}</div>
    </section>
  )
}

const Tag = ({ from }: { from: string }) => (
  <span style={{ fontSize: 10, fontWeight: 600, padding: "1px 5px", borderRadius: 4, background: from === "app" ? "#e8efff" : "#f1f2f4", color: from === "app" ? "#1d4ed8" : muted }}>{from === "app" ? "the app's" : "Tailwind default"}</span>
)

const scaleHint = (s: Scale, what: string) =>
  s.from === "tailwind" ? `Tailwind's default ${what}: the app sets none of its own steps.` : s.from === "app" ? `The app's own ${what}.` : `The app sets some steps of the ${what}; the rest are Tailwind's defaults.`

function Swatch({ colour, name, sub, token }: { colour: string; name: string; sub: React.ReactNode; token?: string }) {
  return (
    <div data-token={token} style={{ display: "flex", gap: 8, alignItems: "center", minWidth: 0 }}>
      <span style={{ width: 26, height: 26, borderRadius: 6, background: colour, border: "1px solid #0002", flexShrink: 0 }} />
      <span style={{ minWidth: 0, fontFamily: mono, fontSize: 11, lineHeight: 1.35, overflowWrap: "anywhere" }}>
        {name}
        <br />
        <span style={{ color: muted }}>{sub}</span>
      </span>
    </div>
  )
}

function Pairs({ items }: { items: Pair[] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, max-content) 1fr", gap: "4px 16px", fontFamily: mono, fontSize: 11 }}>
      {items.map((x) => (
        <React.Fragment key={x.name}>
          <span>--{x.name}</span>
          <span style={{ color: muted, overflowWrap: "anywhere" }}>{x.value}</span>
        </React.Fragment>
      ))}
    </div>
  )
}

/** Colours added to the theme on the canvas, not in the repo yet (server/workspace.ts): shown in the palette, marked. */
function useAdded(): Array<{ name: string; value: string }> {
  const [added, setAdded] = React.useState<Array<{ name: string; value: string }>>([])
  React.useEffect(() => {
    const project = new URLSearchParams(location.search).get("p")
    if (!project) return
    const read = () =>
      fetch(`/__canvas/workspace?project=${encodeURIComponent(project)}`)
        .then((r) => r.json())
        .then((w: { changes?: Array<{ ops: Array<{ op: string; name?: string; value?: string }> }> }) =>
          setAdded((w.changes ?? []).flatMap((c) => c.ops).filter((o) => o.op === "add-token").map((o) => ({ name: o.name!, value: o.value! }))),
        )
        .catch(() => {})
    read()
    // the Theme frame does not load again when the workspace changes (main.tsx): it reads it again, in place
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === project && read()
    hot?.on("canvas:workspace", on)
    return () => hot?.off("canvas:workspace", on)
  }, [])
  return added
}

export function ThemeView({ name, source, theme }: { name: string; source?: string; theme: ScanTheme }) {
  const added = useAdded()
  const palette = [...theme.colours.palette, ...added.map((a) => ({ ...a, class: true, added: true }))] as Array<ScanTheme["colours"]["palette"][number] & { added?: boolean }>
  const { roles } = theme.colours
  const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 } as const
  const looks = theme.appearances.length
    ? `${theme.appearances.length + 1} appearances: :root and ${theme.appearances.map((a) => a.selector).join(", ")}`
    : `One appearance (:root).${theme.darkVariant ? " A dark variant is declared (@custom-variant dark), but no variables change for it." : ""}`
  const motion = [...theme.easing, ...theme.shadows]
  return (
    // the canvas's own view of the theme, not the app's UI: the accessibility checks leave it out (a11y.ts)
    <div data-canvas-label style={{ padding: 20, font: "13px -apple-system, system-ui, sans-serif", color: "#1d1d1f", background: "#fff", display: "grid", gap: 22 }}>
      <style>{HIGHLIGHT}</style>
      <header>
        <h1 style={{ margin: 0, fontSize: 18 }}>{name}</h1>
        <p style={{ margin: "2px 0 0", color: muted, fontSize: 12 }}>
          {source ? <code style={{ fontFamily: mono }}>{source}</code> : "The app's stylesheet"} · {looks}
        </p>
      </header>

      {palette.length > 0 && (
        <Section id="palette" title={`Palette · ${palette.length}`} hint="The colours the theme writes out. Each one the code can use as a class (bg-sea, text-ink) unless marked.">
          <div style={grid}>
            {palette.map((c) => (
              <Swatch key={c.name} token={c.name} colour={c.value} name={`--${c.name}`} sub={<>{c.value}{c.class === false ? " · no class" : ""}{c.added ? <span style={{ color: "#047857", fontWeight: 600 }}> · added on the canvas</span> : null}</>} />
            ))}
          </div>
        </Section>
      )}

      {roles.length > 0 && (
        <Section id="roles" title={`Colour roles · ${roles.length}`} hint="What components ask for (bg-primary, text-muted-foreground), and the palette colour each one is.">
          <div style={grid}>
            {roles.map((r) => (
              <Swatch key={r.name} token={r.name} colour={r.resolved} name={`--${r.name}`} sub={<>{r.ref ? `→ ${r.ref}` : r.value}{r.ref && r.resolved !== r.value ? ` · ${r.resolved}` : ""}</>} />
            ))}
          </div>
        </Section>
      )}

      {theme.appearances.map((a) => (
        <Section key={a.selector} title={`Appearance · ${a.selector}`} hint={`${a.vars} variables change here.`}>
          <div style={grid}>
            {a.colours.map((c) => (
              <Swatch key={c.name} colour={c.value} name={`--${c.name}`} sub={c.value} />
            ))}
          </div>
        </Section>
      ))}

      <Section id="type" title="Type scale" hint={scaleHint(theme.typeScale, "type scale")}>
        <div style={{ display: "grid", gap: 6 }}>
          {theme.typeScale.steps.map((s) => (
            <div key={s.name} data-token={s.name} style={{ display: "grid", gridTemplateColumns: "92px 44px 1fr auto", gap: 10, alignItems: "baseline" }}>
              <code style={{ fontFamily: mono, fontSize: 11 }}>{s.name}</code>
              <span style={{ fontSize: 11, color: muted, fontVariantNumeric: "tabular-nums" }}>{s.px ?? "?"}px</span>
              <span style={{ fontSize: Math.min(s.px ?? 14, 48), lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                The quick brown fox{(s.px ?? 0) > 48 && <span style={{ fontSize: 11, color: muted }}> shown at 48px</span>}
              </span>
              <Tag from={s.from} />
            </div>
          ))}
        </div>
      </Section>

      <Section id="radii" title="Corner radii" hint={<>{scaleHint(theme.radii, "radius scale")}{theme.radii.base ? <> Base <code style={{ fontFamily: mono }}>--radius: {theme.radii.base.value}</code>{theme.radii.base.px != null ? ` (${theme.radii.base.px}px)` : ""}.</> : null}</>}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 12 }}>
          {theme.radii.steps.map((s) => (
            <div key={s.name} data-token={s.name} style={{ display: "grid", gap: 4, justifyItems: "start" }}>
              <span style={{ width: 64, height: 44, background: "#eef1f6", border: "1px solid #c9ced8", borderRadius: s.px == null ? 0 : Math.min(s.px, 22) }} />
              <code style={{ fontFamily: mono, fontSize: 11 }}>{s.name}</code>
              <span style={{ fontSize: 11, color: muted }}>
                {s.px === 9999 ? "full" : `${s.px ?? "?"}px`} <Tag from={s.from} />
              </span>
            </div>
          ))}
        </div>
      </Section>

      {theme.fonts.length > 0 && (
        <Section id="fonts" title="Fonts">
          <div style={{ display: "grid", gap: 10 }}>
            {theme.fonts.map((f) => (
              <div key={f.name} style={{ display: "grid", gap: 2 }}>
                <span style={{ fontFamily: f.value, fontSize: 20 }}>The quick brown fox</span>
                <code style={{ fontFamily: mono, fontSize: 11, color: muted, overflowWrap: "anywhere" }}>
                  {f.name}: {f.value}
                </code>
              </div>
            ))}
          </div>
        </Section>
      )}

      {theme.shapes?.map((s) => (
        <Section key={s.component} id="shapes" title={`Component shapes · ${s.component}`} hint={<>What the library settles that the stylesheet does not, from <code style={{ fontFamily: mono }}>{s.where}</code>. Buttons written by hand should take this shape.</>}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "end" }}>
            {s.sizes.map((z) => (
              <div key={z.name} style={{ display: "grid", gap: 4, justifyItems: "start" }}>
                <span style={{ display: "inline-flex", alignItems: "center", height: z.height ?? 40, padding: "0 18px", background: "#1d1d1f", color: "#fff", borderRadius: s.corners === "rounded-full" ? 999 : s.corners === "rounded-none" ? 0 : 10, fontSize: Number(z.text?.match(/[\d.]+/)?.[0] ?? 14) }}>{s.component}</span>
                <code style={{ fontFamily: mono, fontSize: 11, color: muted }}>
                  {z.name} · {z.height ?? "?"}px · {z.text ?? "inherited size"}
                </code>
              </div>
            ))}
          </div>
          <p data-token={s.corners} style={{ margin: "10px 0 0", fontSize: 12, color: muted }}>
            Corners <code style={{ fontFamily: mono, color: "#1d1d1f" }}>{s.corners}</code>
            {s.variants.length ? <> · variants {s.variants.join(", ")}</> : null}
          </p>
        </Section>
      ))}

      {motion.length > 0 && (
        <Section title="Motion and depth">
          <Pairs items={motion} />
        </Section>
      )}
      {theme.layers.length > 0 && (
        <Section title="Layers" hint="Stacking order, lowest first.">
          <Pairs items={[...theme.layers].sort((a, b) => Number(a.value) - Number(b.value))} />
        </Section>
      )}
      {[...theme.spacing, ...theme.breakpoints, ...theme.other].length > 0 && (
        <Section title="Other variables">
          <Pairs items={[...theme.spacing, ...theme.breakpoints, ...theme.other]} />
        </Section>
      )}
      {theme.utilities.length > 0 && (
        <Section title={`The app's own utilities · ${theme.utilities.length}`} hint="Classes the stylesheet defines (@utility), used like Tailwind's.">
          <div style={{ display: "grid", gap: 5 }}>
            {theme.utilities.map((u) => (
              <div key={u.name} style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 10 }}>
                <code style={{ fontFamily: mono, fontSize: 11 }}>{u.name}</code>
                <span style={{ fontSize: 12, color: muted }}>{u.note ?? ""}</span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}
