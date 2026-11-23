/**
 * In a screen's Checks: the buttons built on that screen instead of taken from the app's shared button, and what each
 * should be. The question is asked where the button is, with what each answer does said under it. What was decided
 * moves to Decided, with a way to take it back, and waits in Send to repo as one change with the other screens'.
 */
import type React from "react"
import { Check, Sparkles, Trash2, Undo2, Wand2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { ROUTE } from "../fixes/issues"
import { buttonKey, describe, libraryFor, lookName, mainLook, primitiveName, type Choice, type Consolidation, type RawButton } from "../fixes/consolidate"
import { promptDialog } from "@/components/confirm"
import { Button } from "@/components/ui/button"

/** One thing a button can become: what it is called, and under it what choosing it does. */
function Option({ icon, title, note, tone, danger, onClick, children }: { icon: React.ReactNode; title: string; /** "No AI", "Uses AI" */ note?: string; tone?: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button onClick={onClick} className={cn("hover:bg-accent/60 flex w-full items-start gap-2.5 px-2.5 py-2 text-left", danger && "hover:bg-danger/5")}>
        <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md", tone ?? "bg-muted text-muted-foreground", danger && "text-danger")}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-ui font-medium">
            {title}
            {note && <span className="text-muted-foreground rounded border px-1 text-2xs font-normal">{note}</span>}
          </span>
          <span className="text-muted-foreground block text-xs leading-snug">{children}</span>
        </span>
      </button>
    </li>
  )
}

/**
 * Whether a decision shows on the canvas at once: a plain button replaced by a library component is written into the
 * workspace by rule (fixes/buttons-change.ts). The rest needs Claude, so it is written when it is sent.
 */
const onCanvas = (c: Choice, b: RawButton) => c.action === "replace" && !c.addVariant && !b.states.length

/** What a decision does, in a few words a person would say. */
function said(c: Choice): string {
  if (c.action === "keep") return "Kept as it is"
  if (c.action === "remove") return "To be removed"
  if (c.action === "new") return `Becomes the new ${c.name}${c.variant ? `, variant “${c.variant}”` : ""}`
  return `Becomes ${describe(c)}`
}

/**
 * A button as a person reads it: its label in quotes, or, when the label is code (one button drawn for each option:
 * {o.label}), what it is drawn from.
 */
export function buttonName(label: string, capital = false): string {
  const code = /^\{\s*([\w.]+)\s*\}$/.exec(label.trim())?.[1]
  const said = code ? `the button drawn for each ${code.split(".")[0] === code ? "item" : "option"} (${code})` : `the “${label}” button`
  return capital ? said.charAt(0).toUpperCase() + said.slice(1) : said
}

export function ScreenButtons({ project, buttons, consolidation, point }: { project: Project; /** the buttons built on this screen */ buttons: RawButton[]; consolidation: Consolidation; /** mark a button on the canvas while its row is pointed at (null: stop) */ point?: (b: RawButton | null, row?: HTMLElement) => void }) {
  const { plan, choose } = consolidation
  const open = buttons.filter((b) => !plan.choices[buttonKey(b)])
  const decided = buttons.filter((b) => plan.choices[buttonKey(b)])
  if (!buttons.length) return null
  const set = (b: RawButton, c: Choice | null) => choose({ [buttonKey(b)]: c })
  const makeNew = async (b: RawButton) => {
    const name = await promptDialog({
      title: "Name the new component",
      description: "This button becomes a component in the library, so other screens can use the same one. A name starts with a capital and has no spaces.",
      placeholder: "PrimaryButton",
      initial: primitiveName(b.kind === "Other" ? "Primary button" : b.kind),
      action: "Make it",
      required: true,
    })
    if (name && /^[A-Z]\w*$/.test(name.trim())) set(b, { action: "new", name: name.trim(), variant: lookName(mainLook(b)) })
  }
  return (
    <>
      {open.map((b) => {
        const lib = libraryFor(project, b)
        return (
          <section key={buttonKey(b)} className="overflow-hidden rounded-lg border" onMouseEnter={(e) => point?.(b, e.currentTarget)} onMouseLeave={() => point?.(null)}>
            <header className="bg-muted/40 flex items-center gap-2 border-b px-3 py-2">
              <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
              <h3 className="text-ui font-semibold">What should {buttonName(b.label)} be?</h3>
            </header>
            <div className="space-y-2 px-3 py-2.5">
              <p className="text-muted-foreground text-xs leading-snug">
                It is built here{lib ? `, not taken from the app's shared ${lib.component}` : ""}. So nothing keeps it looking like the buttons elsewhere in the app{lib ? `, and a change to ${lib.component} never reaches it` : ""}.
              </p>
              <ul className="divide-y rounded-md border">
                {lib && (
                  <Option icon={<Wand2 className="size-3.5" />} tone={ROUTE.autofix.className} title={`Use the shared ${lib.component}`} note="No AI" onClick={() => set(b, { action: "replace", ...lib })}>
                    It becomes the app's {lib.component}: it looks like every other {lib.component}, and changes when it does. The usual answer.
                  </Option>
                )}
                <Option icon={<Sparkles className="size-3.5" />} tone={ROUTE.agent.className} title="Make it a new shared component" note="Uses AI" onClick={() => void makeNew(b)}>
                  {lib ? `For when ${lib.component} is not what this is. ` : ""}You name it, and other screens can then use it too.
                </Option>
                <Option icon={<Check className="size-3.5" />} title="Keep it as it is" onClick={() => set(b, { action: "keep" })}>
                  It is meant to be different. Nothing changes, and it stops being asked about.
                </Option>
                <Option icon={<Trash2 className="size-3.5" />} title="Remove it" danger onClick={() => set(b, { action: "remove" })}>
                  The button is not needed. It is taken out of the code when you send.
                </Option>
              </ul>
            </div>
          </section>
        )
      })}
      {decided.length > 0 && (
        <section className="overflow-hidden rounded-lg border">
          <header className="bg-muted/40 flex items-center gap-2 border-b px-3 py-2" title="What was decided for the buttons built here. It waits in Send to repo; the repo has them as they were until you send.">
            <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden="true" />
            <h3 className="text-ui font-semibold">Decided</h3>
            <span className="text-muted-foreground text-xs tabular-nums">{decided.length}</span>
          </header>
          <ul className="space-y-1.5 px-3 py-2.5">
            {decided.map((b) => (
              <li key={buttonKey(b)} className="flex items-start gap-2 text-ui leading-snug">
                <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                <span className="min-w-0 flex-1">
                  {buttonName(b.label, true)}
                  <span className="text-muted-foreground block text-xs">
                    {said(plan.choices[buttonKey(b)])}
                    {plan.choices[buttonKey(b)].action !== "keep" && (onCanvas(plan.choices[buttonKey(b)], b) ? " · on the canvas now; the repo changes when you send" : " · Claude writes it into the code when you send")}
                  </span>
                </span>
                <Button variant="quiet" size="xs" onClick={() => set(b, null)} className="hover:bg-accent text-muted-foreground hover:text-foreground flex h-6 items-center rounded-md border px-2 text-xs font-medium" title="Take this decision back: the button is as the repo has it again.">
                  <Undo2 className="size-3" /> Revert
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
