/**
 * The panel for a group of hand-written buttons: what the code says about them, and what each becomes.
 * Decide for the whole group, for every button with the same look, or one by one; the frame on the canvas
 * shows the result next to the original as you go.
 */
import { useEffect, useState } from "react"
import { motion } from "motion/react"
import { Check, ClipboardCopy, Combine, Eraser, GitBranch, LoaderCircle, Send, Sparkles, X } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { repoApi } from "./draft-api"
import { openSend, useOutbox } from "./outbox"
import { chosen } from "./policies"
import { usePolicies } from "./policies-panel"
import type { Applied } from "./review-model"
import { cn } from "@/lib/utils"
import type { Entry } from "./types"
import { CLOSE, NEAR, describeDiffs, measurable, type Closest, type Proof } from "./look-proof"
import { matchProps, buttonKey, consolidationBrief, describe, lookName, mainLook, outcome, primitiveName, suggest, type ButtonGroup, type Choice, type Consolidation, type RawButton } from "./consolidate"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ANY, toSelect, fromSelect } from "@/lib/select"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"

type Props = {
  project: Project
  entry: Entry
  group: ButtonGroup
  consolidation: Consolidation
  /** The plan is confirmed: the group counts as decided on the canvas. */
  confirmed: boolean
  /** keepAll: every button stays, so it is approved as it is and nothing goes to the repo. */
  setConfirmed: (on: boolean, note: string, keepAll?: boolean) => void
  onClose: () => void
  applied?: Applied
  onAppliedChanged: () => void
}

const h = "mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase"
const same = (a?: Choice, b?: Choice) => JSON.stringify(a) === JSON.stringify(b)

/** Everything a button could become, most likely first. */
function optionsFor(project: Project, b: RawButton, g: ButtonGroup, name: string, policy: string): Choice[] {
  const out: Choice[] = [suggest(b, g, policy)]
  const add = (c: Choice) => !out.some((x) => same(x, c)) && out.push(c)
  const size: Record<string, string> = matchProps(b).size ? { size: matchProps(b).size } : {}
  // the library component of the same shape first, then the others
  const libs = [...project.scan.libraryButtons].sort((x, y) => Number(y.name === b.match?.component) - Number(x.name === b.match?.component))
  for (const lib of libs) {
    // only the library's button primitives: ones with colour variants, icon circles, text links, or the match itself
    if (lib.name !== b.match?.component && !Object.keys(lib.props).length && !/place-items-center|underline/.test(lib.base)) continue
    const props = lib.props as Record<string, Record<string, unknown>>
    const coloured = Object.keys(props).find((p) => Object.values(props[p]).some((v) => /(^|\s)bg-/.test((v as { cls: string }).cls)))
    if (coloured) for (const v of Object.keys(props[coloured])) add({ action: "replace", component: lib.name, props: { ...(lib.name === b.match?.component ? size : {}), [coloured]: v } })
    else add({ action: "replace", component: lib.name, props: {} })
    if (lib.name === b.match?.component && coloured) add({ action: "replace", component: lib.name, props: size, addVariant: lookName(mainLook(b)) })
  }
  add({ action: "new", name, variant: lookName(mainLook(b)) })
  add({ action: "keep" })
  add({ action: "remove" })
  return out
}

function Pick({ value, options, onChange, label }: { value?: Choice; options: Choice[]; onChange: (c: Choice | null) => void; label: string }) {
  const i = options.findIndex((o) => same(o, value))
  return (
    <Select value={toSelect(value ? (i >= 0 ? i : "custom") : "")} onValueChange={(v) => onChange(fromSelect(v) === "" ? null : options[Number(fromSelect(v))])}>
      <SelectTrigger size="sm" aria-label={label} className={cn("h-8 w-full rounded-md border bg-transparent px-1.5 text-xs", value ? "border-success/60 font-medium" : "text-muted-foreground")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>Not decided</SelectItem>
        {value && i < 0 && <SelectItem value="custom">{describe(value)}</SelectItem>}
        {options.map((o, n) => (
          <SelectItem key={n} value={String(n)}>
            {n === 0 ? "Suggested: " : ""}
            {describe(o)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** The proofs the group's preview measured: each button next to what it would become (look-proof.ts). */
function useProofs(group: string) {
  const [proofs, setProofs] = useState<{ proofs: Record<string, Proof>; closest: Record<string, Closest> }>({ proofs: {}, closest: {} })
  useEffect(() => {
    const on = (e: MessageEvent) => e.origin === location.origin && e.data?.__preview && e.data.type === "proof" && e.data.group === group && setProofs({ proofs: e.data.proofs ?? {}, closest: e.data.closest ?? {} })
    window.addEventListener("message", on)
    return () => window.removeEventListener("message", on)
  }, [group])
  return proofs
}

/** What the proof says about a button and what it would become, in one line under its choice. */
function ProofLine({ proof, states }: { proof?: Proof; states: number }) {
  if (!proof) return null
  return proof.identical ? (
    <p className="mt-1 flex items-start gap-1 text-xs leading-snug text-success">
      <Check className="mt-0.5 size-3 shrink-0" />
      <span>
        Looks identical to <code className="font-mono">{proof.target}</code>.{states ? " It has states in code, so which prop each becomes needs AI." : ""}
      </span>
    </p>
  ) : (
    <p className="mt-1 text-xs leading-snug text-warning" title={proof.diffs.map((d) => `${d.prop}: ${d.before} → ${d.after}`).join("\n")}>
      Changes its {describeDiffs(proof.diffs)}.{states ? " It also has states in code, so the change needs AI." : ""}
    </p>
  )
}

export function ConsolidatePanel({ project, entry, group: g, consolidation, confirmed, setConfirmed, onClose, applied, onAppliedChanged }: Props) {
  const [applyErr, setApplyErr] = useState<string | null>(null)
  const queued = !!useOutbox(project.manifest.id)[draftKey(entry.id)]
  const policies = usePolicies(project.manifest.id)
  const { plan, choose, setRule } = consolidation
  const { proofs, closest } = useProofs(entry.id)
  /** The library component measured closest to a button, as a decision, when it is close (the same colours; drift at most). */
  const measured = (b: RawButton): Choice | null => {
    const c = closest[buttonKey(b)]
    return c && c.distance <= CLOSE ? { action: "replace", component: c.component, props: c.props } : null
  }
  // A decision the canvas can carry out by itself: a plain <button> with no states in code, replaced by a library
  // component. The edit is the same whatever the two look like; what the measurement adds is that the reviewer
  // decides knowing exactly what changes. When every decided button is such an edit, the plan needs no AI.
  const libraryFile = (name: string) => (project.scan.libraryButtons as Array<{ name: string; file: string }>).find((l) => l.name === name)?.file
  const mechanical = (b: RawButton) => {
    const c = plan.choices[buttonKey(b)]
    const proof = proofs[buttonKey(b)]
    // (measured against exactly this replacement: without that, nobody knows what the edit changes)
    return !!c && c.action === "replace" && !c.addVariant && !b.states.length && !!libraryFile(c.component) && proof?.target === describe(c)
  }
  const proven = (b: RawButton) => proofs[buttonKey(b)]?.target === describe(plan.choices[buttonKey(b)] as Choice) ? proofs[buttonKey(b)] : undefined
  /** What a button can become, the suggestion first: the library variant measured closest when one is close, else what the scan read from its classes. */
  const options = (b: RawButton) => {
    const opts = optionsFor(project, b, g, name, chosen(policies.choices, "consolidation"))
    const m = measured(b)
    return m ? [m, ...opts.filter((o) => !same(o, m))] : opts
  }
  const changing = g.buttons.filter((b) => plan.choices[buttonKey(b)] && plan.choices[buttonKey(b)].action !== "keep")
  const byHand = changing.filter((b) => !mechanical(b))
  const direct = changing.length > 0 && !byHand.length
  const [name, setName] = useState(() => (g.buttons.map((b) => plan.choices[buttonKey(b)]).find((c) => c?.action === "new") as { name: string } | undefined)?.name ?? primitiveName(g.kind))
  const [copied, setCopied] = useState(false)
  const o = outcome(g, plan)
  const all = (pick: (b: RawButton) => Choice | null, list = g.buttons) => choose(Object.fromEntries(list.map((b) => [buttonKey(b), pick(b)])))
  const libMatches = g.buttons.filter((b) => b.match).length
  const summary = o.targets.length || o.removed || o.kept
    ? [...o.targets.map((t) => `${t.name} (${t.variants.length} variant${t.variants.length > 1 ? "s" : ""})`), ...(o.kept ? [`${o.kept} kept`] : []), ...(o.removed ? [`${o.removed} removed`] : [])].join(" · ")
    : ""
  const briefText = () => consolidationBrief(project, { choices: Object.fromEntries(g.buttons.map((b) => [buttonKey(b), plan.choices[buttonKey(b)]]).filter(([, c]) => c)), rules: { [g.kind]: plan.rules[g.kind] ?? "" } }).join("\n")
  const applyPlan = () => {
    setApplyErr(null)
    const ops = direct
      ? changing.map((b) => {
          const c = plan.choices[buttonKey(b)] as Extract<Choice, { action: "replace" }>
          return { op: "replace-button" as const, file: b.file, line: b.line, component: c.component, props: c.props, from: libraryFile(c.component)! }
        })
      : undefined
    repoApi.queue(project.manifest.id, { entry: draftKey(entry.id), id: entry.id, title: `${g.kind}s · consolidation`, kind: "brief", brief: briefText(), note: summary, ops }).then(() => (onAppliedChanged(), openSend()), (e: Error) => setApplyErr(String(e.message)))
  }
  const copy = async () => {
    await navigator.clipboard.writeText(briefText())
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <motion.aside initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }} transition={{ duration: 0.2 }} className="top-canvas bg-background absolute right-3 bottom-3 z-10 flex w-panel flex-col overflow-hidden rounded-xl border shadow-lg" aria-label={`${entry.title} details`}>
      <header className="flex items-start gap-2 border-b p-4">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">Consolidate</p>
          <h2 className="text-base font-semibold">{g.kind}s</h2>
          <p className="text-muted-foreground mt-0.5 text-xs">
            {g.buttons.length} hand-written · {g.looks.length} look{g.looks.length > 1 ? "s" : ""} · {o.decided} decided
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close details" className="text-muted-foreground">
          <X className="size-4" />
        </Button>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section>
          <h3 className={h}>What the code says</h3>
          <ul className="space-y-1.5 text-ui leading-snug">
            <li>
              <span className="font-medium">{g.looks.length} different look{g.looks.length > 1 ? "s" : ""}</span> across {new Set(g.buttons.map((b) => b.file)).size} files: {g.looks.map((l) => `${l.name} ×${l.buttons.length}`).join(", ")}. These are separate buttons in separate places, so different looks here are either real variants or drift. That is the decision to make.
            </li>
            {g.stateful.length > 0 && (
              <li>
                <span className="font-medium">{g.stateful.length} change look with a condition</span> ({g.stateful.map((b) => `${b.label}: ${[...new Set(b.states.map((s) => s.when.replace(/^not \(?|\)$/g, "")))].join(", ")}`).join("; ")}). Those are states of one button and stay together.
              </li>
            )}
            {g.buttons.some((b) => b.disabled) && <li>{g.buttons.filter((b) => b.disabled).length} can be disabled, shown as an extra “disabled” look.</li>}
          </ul>
        </section>

        <section>
          <h3 className={h}>Decide for the whole group</h3>
          <div className="flex flex-wrap gap-1.5">
            <Button variant="outline" size="sm" className="gap-1.5 px-2.5 text-xs" onClick={() => all((b) => measured(b) ?? suggest(b, g, chosen(policies.choices, "consolidation")))} title="What the project's consolidation policy suggests (toolbar › Fix guide)">
              <Sparkles className="size-3.5" /> Use the suggestions{libMatches ? ` · ${libMatches} have a library match` : ""}
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 px-2.5 text-xs" onClick={() => all((b) => ({ action: "new", name, variant: lookName(mainLook(b)) }))} title="One new library component; each distinct look becomes a variant, and buttons that look the same share one">
              <Combine className="size-3.5" /> Combine into one new component
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 px-2.5 text-xs" disabled={!o.decided} onClick={() => (all(() => null), setConfirmed(false, ""))}>
              <Eraser className="size-3.5" /> Clear
            </Button>
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs">
            <span className="text-muted-foreground shrink-0">New component name</span>
            <Input value={name} onChange={(e) => setName(e.target.value.replace(/[^\w]/g, ""))} className="h-7 min-w-0 flex-1 px-2 font-mono" />
          </label>
        </section>

        <section>
          <h3 className={h}>Rule for the repo</h3>
          <Textarea
            value={plan.rules[g.kind] ?? ""}
            onChange={(e) => setRule(g.kind, e.target.value)}
            rows={2}
            placeholder="In your words, for whoever writes the next one. For example: a primary action is black, a secondary one is white; never grey."
            className="w-full resize-y p-2 text-xs leading-snug"
          />
        </section>

        {g.looks.map((l) => {
          const first = l.buttons[0]
          const opts = options(first)
          const shared = l.buttons.every((b) => same(plan.choices[buttonKey(b)], plan.choices[buttonKey(first)])) ? plan.choices[buttonKey(first)] : undefined
          return (
            <section key={l.sig}>
              <h3 className={h}>
                Look: {l.name} · {l.buttons.length}
              </h3>
              {l.buttons.length > 1 && (
                <div className="bg-muted/60 mb-2 rounded-lg p-2">
                  <p className="mb-1.5 text-xs">These {l.buttons.length} look the same. One decision for all of them removes the duplicates:</p>
                  <Pick label={`All ${l.name} buttons`} value={shared} options={opts} onChange={(c) => all(() => c, l.buttons)} />
                </div>
              )}
              <ul className="space-y-2">
                {l.buttons.map((b) => (
                  <li key={buttonKey(b)} className="rounded-lg border p-2">
                    <div className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-ui font-medium">{b.label}</span>
                      <span className="text-muted-foreground shrink-0 font-mono text-xs">{b.file.split("/").pop()}:{b.line}</span>
                    </div>
                    <div className="mt-1.5">
                      <Pick label={`${b.label} becomes`} value={plan.choices[buttonKey(b)]} options={options(b)} onChange={(c) => choose({ [buttonKey(b)]: c })} />
                    </div>
                    {/* one line of measurement: what the chosen replacement changes, or (not decided yet) the closest the library has */}
                    {(() => {
                      const key = buttonKey(b)
                      const choice = plan.choices[key]
                      if (!measurable(mainLook(b).cls)) return <p className="text-muted-foreground mt-1 text-xs leading-snug">Its look comes from a stylesheet rule around it, not from its own classes, so it cannot be measured out of place. Compare it by eye in the app.</p>
                      if (choice?.action === "replace" && !choice.addVariant) return <ProofLine proof={proofs[key]?.target === describe(choice) ? proofs[key] : undefined} states={b.states.length} />
                      const c = closest[key]
                      if (choice || !c) return null
                      return c.distance <= NEAR ? (
                        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs leading-snug">
                          <span>
                            Closest in the library: <code className="font-mono">{c.target}</code>, {c.identical ? "identical" : `which changes its ${describeDiffs(c.diffs)}`}.
                          </span>
                          <Button variant="outline" size="xs" onClick={() => choose({ [key]: { action: "replace", component: c.component, props: c.props } })}>
                            Use it
                          </Button>
                        </p>
                      ) : (
                        <p className="text-muted-foreground mt-1 text-xs leading-snug">
                          Nothing in the library is close (the nearest, <code className="font-mono">{c.target}</code>, differs in {describeDiffs(c.diffs)}). Keep it, or make it a variant.
                        </p>
                      )
                    })()}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      <footer className="space-y-2 border-t p-3">
        <p className="text-xs leading-snug">
          <span className="font-semibold">
            {o.decided} of {o.total} decided.
          </span>{" "}
          {summary ? `${g.buttons.length} hand-written buttons become: ${summary}.` : "Nothing changes in the repo until you send the plan."}
        </p>
        <div className="flex gap-1.5">
          <Button variant="ghost" size="sm"
            disabled={!o.decided}
            onClick={() => setConfirmed(!confirmed, summary, !o.targets.length && !o.removed)}
            className={cn("flex-1 gap-1.5 text-xs", confirmed ? "bg-success text-on-status" : "bg-primary text-primary-foreground")}
            title="Marks the group as decided. Then add the plan to Send to repo, or copy it here."
          >
            <Check className="size-3.5" /> {confirmed ? "Plan confirmed" : "Confirm plan"}
          </Button>
          <Button variant="outline" size="sm" disabled={!o.decided} onClick={copy} className={cn("gap-1.5 px-2.5 text-xs", "h-8")}>
            {copied ? <Check className="size-3.5" /> : <ClipboardCopy className="size-3.5" />} {copied ? "Copied" : "Copy brief"}
          </Button>
        </div>
        {confirmed && !o.targets.length && !o.removed && (
          <p className="rounded-lg border p-2.5 text-xs">Every button stays as it is, so nothing changes in the repo. Problems the live checks find in them are fixed where each button lives.</p>
        )}
        {confirmed && (!!o.targets.length || !!o.removed) && (
          <div className="rounded-lg border p-2.5 text-xs">
            {applied && !applied.retired && (applied.state === "running" || applied.state === "done") ? (
              <>
                <p className="flex items-center gap-1.5 font-medium">
                  {applied.state === "running" ? <LoaderCircle className="size-3.5 animate-spin" /> : <GitBranch className="size-3.5" />}
                  <span className="font-mono">{applied.branch}</span> {applied.sha && <span className="text-muted-foreground font-mono">@ {applied.sha}</span>}
                  <span className="ml-auto">{applied.state === "running" ? "Sending…" : applied.merged ? "In main" : "Sent · not merged"}</span>
                </p>
                {applied.summary && <p className="text-muted-foreground mt-1">{applied.summary}</p>}
                {applied.checks && <p className={cn("mt-1 font-medium", applied.checks.ok ? "text-success" : "text-danger")}>{applied.checks.ok ? "Repo checks pass" : "Repo checks fail on this branch"}</p>}
                {applied.state === "done" && !applied.merged && (
                  <>
                    <p className="text-muted-foreground mt-1">
                      {applied.pushed?.pr ? (
                        <a href={applied.pushed.pr} target="_blank" rel="noreferrer" className="text-foreground font-medium underline underline-offset-2">
                          Merge its pull request
                        </a>
                      ) : (
                        "Merge its pull request"
                      )}
                      : the canvas notices the merge by itself.
                    </p>
                  </>
                )}
              </>
            ) : queued ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">The plan waits in Send to repo, with your other changes.</span>
                <Button variant="outline" size="sm" onClick={openSend} className="gap-1.5 px-2.5 text-xs">
                  <Send className="size-3.5" /> Open Send to repo
                </Button>
                <Button variant="outline" size="sm" onClick={() => void repoApi.unqueue(project.manifest.id, draftKey(entry.id))} className="gap-1.5 px-2.5 text-xs">
                  Take it out
                </Button>
              </div>
            ) : (
              <>
                <Button size="sm" onClick={applyPlan} className="w-full gap-1.5 text-xs">
                  <Send className="size-3.5" /> Add the plan to Send to repo
                </Button>
                {direct ? (
                  <p className="text-muted-foreground mt-1">
                    <span className="mr-1 rounded bg-success/10 px-1 text-2xs font-semibold text-success">No AI</span>
                    {changing.length === 1 ? "This button is" : `These ${changing.length} buttons are`} replaced by an edit when you send: the tag, its props and the import; classes that say where it sits are kept. Then the repo&apos;s checks run.{" "}
                    {(() => {
                      const differ = changing.filter((b) => proven(b) && !proven(b)!.identical).length
                      const same = changing.filter((b) => proven(b)?.identical).length
                      return differ ? `${differ} will look different, as measured above${same ? `; ${same} will look the same` : ""}.` : same === changing.length ? "All were measured to look the same." : ""
                    })()}
                  </p>
                ) : (
                  <p className="text-muted-foreground mt-1">
                    <span className="mr-1 rounded bg-primary/10 px-1 text-2xs font-semibold text-primary">Uses AI</span>
                    When you send, Claude changes every button as planned on your branch, then the repo&apos;s checks run. {byHand.length} of {changing.length} cannot be done by an edit alone: {byHand.length === 1 ? "it has" : "they have"} states in code, could not be measured, {byHand.length === 1 ? "is" : "are"} removed, or {byHand.length === 1 ? "needs" : "need"} something new in the library.
                  </p>
                )}
                {applied?.state === "error" && <p className="mt-1 text-danger">The last send left it out: {applied.error}</p>}
              </>
            )}
            {applyErr && <p className="mt-1 text-danger">{applyErr}</p>}
          </div>
        )}
      </footer>
    </motion.aside>
  )
}
