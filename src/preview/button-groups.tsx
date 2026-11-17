/**
 * The specimen for one group of hand-written buttons: one row per button, with every look it has in code
 * (its states) on the left, and what the reviewer's decision turns it into on the right.
 * Buttons are rebuilt from their class lists with their real labels; the "after" is the real library component.
 */
import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react"
import type { Project } from "@/projects"
import { buttonGroups, buttonKey, describe, groupId, lookName, mainLook, type Choice, type Plan, type RawButton } from "@/project/fixes/consolidate"
import { LOOK_PROPS, closestOf, combos, measurable, proofOf, type Closest, type Look, type Proof } from "@/project/fixes/look-proof"
import { Component } from "react"

// Positioning and outer spacing belong to where the button sits, not to what it looks like.
const tidy = (cls: string) =>
  cls
    .split(/\s+/)
    .filter((c) => !/^(absolute|fixed|sticky|relative|inset-|top-|bottom-|left-|right-|z-|m[trblxy]?-|-m[trblxy]?-|pointer-events-|md:|lg:|sm:|w-\[|h-full|w-full|min-h-full|max-w-|flex-1|shrink-0|mx-auto)/.test(c))
    .join(" ")

/** Light text, or a see-through fill: the button was made for a dark surface. */
const onDark = (l: { fill: string; text: string }) => /text-(white|sulphur)/.test(l.text) ? !/^bg-(obsidian|ink|sea)(?![-/\w])|^bg-(obsidian|ink|sea)$/.test(l.fill) : /^(bg-white\/(1|2)\d?$|glass-smoke|glass-dark)/.test(l.fill)

const mono: CSSProperties = { font: "12px/1.35 ui-monospace, SFMono-Regular, monospace", color: "#6b7280" }
const cell: CSSProperties = { padding: "12px 14px", verticalAlign: "top", borderTop: "1px solid #e5e7eb" }

/** The words on the button. A label that is an expression in code ({p.title}) gets a stand-in. */
const words = (b: RawButton) => (/^\{.*\}$/.test(b.label) ? "Label" : / icon$/.test(b.label) ? (b.kind === "Icon button" ? b.label[0] : "Label") : b.kind === "Icon button" ? b.label[0] : b.label === "(no text)" ? "14" : b.label.length > 26 ? b.label.slice(0, 25) + "…" : b.label)

function Swatch({ dark, children }: { dark: boolean; children: ReactNode }) {
  return <div style={{ display: "inline-flex", alignItems: "center", minHeight: 56, maxWidth: 300, padding: 8, borderRadius: 12, background: dark ? "#14161c" : "transparent", color: dark ? "#fff" : undefined }}>{children}</div>
}

function Before({ b }: { b: RawButton }) {
  const stateful = b.states.length > 0
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
      {b.looks.map((l, i) => (
        <div key={i}>
          <Swatch dark={onDark(l)}>
            <button type="button" tabIndex={-1} className={tidy(l.cls)}>{words(b)}</button>
          </Swatch>
          <div style={{ ...mono, marginTop: 4, maxWidth: 220 }}>{stateful ? (l.when ? `when ${l.when}` : "default") : lookName(l)}</div>
        </div>
      ))}
      {b.disabled && (
        <div>
          <Swatch dark={onDark(mainLook(b))}>
            <button type="button" tabIndex={-1} disabled className={tidy(mainLook(b).cls)}>{words(b)}</button>
          </Swatch>
          <div style={{ ...mono, marginTop: 4 }}>disabled</div>
        </div>
      )}
    </div>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function After({ b, choice, parts }: { b: RawButton; choice?: Choice; parts: Record<string, ComponentType<any>> }) {
  const note = (text: string, color = "#6b7280") => <div style={{ ...mono, color, marginTop: 4, maxWidth: 260 }}>{text}</div>
  if (!choice) return <div style={{ ...mono, paddingTop: 18 }}>Not decided</div>
  if (choice.action === "keep") return <div style={{ ...mono, paddingTop: 18, color: "#111827" }}>Kept as it is</div>
  if (choice.action === "remove") return <div style={{ ...mono, paddingTop: 18, color: "#b91c1c", textDecoration: "line-through" }}>{words(b)} · removed</div>
  const look = mainLook(b)
  if (choice.action === "new")
    return (
      <div>
        <Swatch dark={onDark(look)}>
          <button type="button" tabIndex={-1} className={tidy(look.cls)}>{words(b)}</button>
        </Swatch>
        {note(`<${choice.name} variant="${choice.variant}"> · new library component`, "#7c3aed")}
      </div>
    )
  const C = parts[choice.component]
  if (!C) return <div style={{ ...mono, paddingTop: 18 }}>{describe(choice)}</div>
  // A variant the library does not have yet is shown with this button's own colours passed in.
  const colours = choice.addVariant ? look.cls.split(/\s+/).filter((c) => /^(?:hover:)?(bg-|text-(?!\[)|glass|border|ring|backdrop)/.test(c)).join(" ") : undefined
  return (
    <div>
      <Swatch dark={onDark(look) && (!!choice.addVariant || !choice.props.variant)}>
        <C {...choice.props} label={b.label} onClick={() => {}} className={colours} tabIndex={-1}>{words(b)}</C>
      </Swatch>
      {note(describe(choice), choice.addVariant ? "#7c3aed" : "#047857")}
    </div>
  )
}

/**
 * What the reviewer chose to replace each button with, drawn next to the button as the repo has it and measured: the proof that they look the same, or what differs (look-proof.ts). The pairs are
 * laid out but not shown, with the same words on both, in the frame's own theme.
 */
/** A candidate that cannot render with only its variant props (it needs data) is left out, not an error. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Proofs({ group, buttons, plan, parts, library }: { group: string; buttons: RawButton[]; plan: Plan; parts: Record<string, ComponentType<any>>; library: Array<{ name: string; props: Record<string, Record<string, unknown>> }> }) {
  const host = useRef<HTMLDivElement>(null)
  // every library button in every variant: what each hand-written button is measured against to find its closest
  const candidates = library.filter((l) => parts[l.name]).flatMap((l) => combos(Object.fromEntries(Object.entries(l.props).map(([p, v]) => [p, Object.keys(v)]))).map((props) => ({ component: l.name, props })))
  const targets = buttons.flatMap((b) => {
    const c = plan.choices[buttonKey(b)]
    // (only what was chosen: for a button not decided yet, the closest library variant is measured below)
    const t = c?.action === "replace" && !c.addVariant ? { component: c.component, props: c.props } : null
    return t && parts[t.component] && measurable(mainLook(b).cls) ? [{ b, ...t }] : []
  })
  const signature = targets.map((t) => `${buttonKey(t.b)}>${t.component}${JSON.stringify(t.props)}`).join("|")
  useEffect(() => {
    let alive = true
    const read = (el: Element | null | undefined): Look | null => {
      if (!el) return null
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return { ...Object.fromEntries(LOOK_PROPS.map((p) => [p, cs.getPropertyValue(p)])), width: `${r.width}px`, height: `${r.height}px` }
    }
    const measure = () => {
      if (!alive || !host.current) return
      const proofs: Record<string, Proof> = {}
      for (const row of host.current.querySelectorAll<HTMLElement>("[data-proof]")) {
        const before = read(row.querySelector("[data-before] > *"))
        const after = read(row.querySelector("[data-after] button, [data-after] a, [data-after] [role=button]") ?? row.querySelector("[data-after] > *"))
        if (before && after) proofs[row.dataset.proof!] = proofOf(row.dataset.target!, before, after)
      }
      const closest: Record<string, Closest> = {}
      for (const row of host.current.querySelectorAll<HTMLElement>("[data-closest]")) {
        const before = read(row.querySelector("[data-before] > *"))
        const measured = [...row.querySelectorAll<HTMLElement>("[data-candidate]")].flatMap((c) => {
          const look = read(c.querySelector("button, a, [role=button]") ?? c.firstElementChild)
          return look ? [{ component: c.dataset.component!, props: JSON.parse(c.dataset.props!) as Record<string, string>, target: c.dataset.candidate!, look }] : []
        })
        const best = before ? closestOf(before, measured) : null
        if (best) closest[row.dataset.closest!] = best
      }
      parent !== window && parent.postMessage({ __preview: true, type: "proof", group, proofs, closest }, location.origin)
    }
    // once fonts are in (they change every width), and again shortly after for styles that arrive late
    void document.fonts?.ready.then(() => requestAnimationFrame(measure))
    const t = setTimeout(measure, 900)
    return () => ((alive = false), clearTimeout(t))
  }, [group, signature])
  return (
    <div ref={host} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, visibility: "hidden", pointerEvents: "none" }}>
      {targets.map(({ b, component, props }) => {
        const C = parts[component]
        return (
          <div key={buttonKey(b)} data-proof={buttonKey(b)} data-target={describe({ action: "replace", component, props })} style={{ display: "flex", gap: 24, padding: 8 }}>
            <span data-before style={{ display: "inline-flex" }}>
              <button type="button" tabIndex={-1} className={tidy(mainLook(b).cls)}>{words(b)}</button>
            </span>
            <span data-after style={{ display: "inline-flex" }}>
              <C {...props} label={b.label} onClick={() => {}} tabIndex={-1}>{words(b)}</C>
            </span>
          </div>
        )
      })}
      {buttons.filter((b) => measurable(mainLook(b).cls)).map((b) => (
        <div key={buttonKey(b)} data-closest={buttonKey(b)} style={{ display: "flex", flexWrap: "wrap", gap: 24, padding: 8 }}>
          <span data-before style={{ display: "inline-flex" }}>
            <button type="button" tabIndex={-1} className={tidy(mainLook(b).cls)}>{words(b)}</button>
          </span>
          {candidates.map((c, i) => {
            const C = parts[c.component]
            return (
              <span key={i} data-candidate={describe({ action: "replace", component: c.component, props: c.props })} data-component={c.component} data-props={JSON.stringify(c.props)} style={{ display: "inline-flex" }}>
                <Quiet>
                  <C {...c.props} label={b.label} onClick={() => {}} tabIndex={-1}>{words(b)}</C>
                </Quiet>
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ButtonGroupSpecimen({ project, id, parts }: { project: Project; id: string; parts: Record<string, ComponentType<any>> }) {
  // The reviewer's plan is posted by the canvas (frames have their own storage).
  const [plan, setPlan] = useState<Plan>({ choices: {}, rules: {} })
  useEffect(() => {
    const on = (e: MessageEvent) => e.origin === location.origin && e.data?.type === "consolidate" && setPlan(e.data.plan)
    window.addEventListener("message", on)
    return () => window.removeEventListener("message", on)
  }, [])
  const g = buttonGroups(project).find((x) => groupId(x.kind) === id)
  if (!g) return <p style={{ padding: 16 }}>No button group “{id}”.</p>
  const th: CSSProperties = { ...mono, textAlign: "left", padding: "10px 14px", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 600 }
  return (
    <div style={{ background: "#f6f7f9", padding: 20, position: "relative" }}>
      <Proofs group={id} buttons={g.buttons} plan={plan} parts={parts} library={project.scan.libraryButtons as never} />
      {g.looks.map((l) => (
        <div key={l.sig} style={{ background: "#fff", borderRadius: 14, border: "1px solid #e5e7eb", marginBottom: 16, overflow: "hidden" }}>
          <div style={{ padding: "10px 14px", font: "600 13px/1.3 ui-sans-serif, system-ui, sans-serif", color: "#111827", display: "flex", gap: 8, alignItems: "baseline" }}>
            Look: {l.name}
            <span style={{ fontWeight: 400, color: "#6b7280" }}>
              {l.buttons.length} button{l.buttons.length > 1 ? "s" : ""}
              {l.buttons.length > 1 ? " that look the same: one component would do" : ""}
            </span>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...th, width: 210 }}>Where</th>
                <th style={th}>In the repo now</th>
                <th style={{ ...th, width: 300 }}>After your decision</th>
              </tr>
            </thead>
            <tbody>
              {l.buttons.map((b) => (
                <tr key={buttonKey(b)} data-button={buttonKey(b)}>
                  <td style={cell}>
                    <div style={{ font: "500 13px/1.3 ui-sans-serif, system-ui, sans-serif", color: "#111827" }}>{b.label}</div>
                    <div style={{ ...mono, marginTop: 2 }}>{b.file.split("/").slice(-2).join("/")}:{b.line}</div>
                    {b.states.length > 0 && <div style={{ ...mono, marginTop: 6, color: "#0369a1" }}>{b.looks.length} states of one button</div>}
                  </td>
                  <td style={cell}><Before b={b} /></td>
                  <td style={{ ...cell, background: "#fafafa" }}><After b={b} choice={plan.choices[buttonKey(b)]} parts={parts} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
