/**
 * The badges on a component, in five colours and as few words as possible (docs/user-guide/badges.md):
 * - green  "No issues": nothing to fix;
 * - red    "2 a11y" / "Broken": the rendered component fails accessibility checks, or does not render;
 * - blue   "3 lint": its code breaks design-system rules;
 * - purple the state of a fix or decision: Draft, Approved, In branch, Merged, New, Proposal, To remove…;
 * - grey   "Not checked": nothing could be measured.
 * The explanation is on hover. Red and blue can show together, and with purple while a fix still has issues.
 */
import { cn } from "@/lib/utils"
import type { Note } from "./types"
import type { Status } from "./review-model"
import { kindOf } from "./finding-kinds"

export type Tone = "green" | "red" | "blue" | "purple" | "grey"
export type Badge = { tone: Tone; text: string; hint: string }

const TONE: Record<Tone, string> = {
  green: "bg-emerald-500/15 text-emerald-700",
  red: "bg-red-500/15 text-red-700",
  blue: "bg-sky-500/15 text-sky-700",
  purple: "bg-violet-500/15 text-violet-700",
  grey: "bg-zinc-500/15 text-zinc-600",
}

const purple = (text: string, hint: string): Badge => ({ tone: "purple", text, hint })
const grey = (hint: string): Badge => ({ tone: "grey", text: "Not checked", hint: `${hint} Lint (read from the code) still shows.` })

/** The state badge for a status (and the decision taken on it), or null when the issue badges say it all. */
export function stateBadge(status: Status, decision?: { status?: string | null; note?: string }): Badge | null {
  const d = decision?.status
  switch (status) {
    case "ok":
    case "local-ok":
      return { tone: "green", text: "No issues", hint: "Every check passes, or what was found was settled. Nothing to fix." }
    case "verified":
      return { tone: "green", text: "No issues", hint: "Fixed: the fix is merged in main, main was rescanned, and every check passes." }
    case "incoming":
      return purple("New", "Arrived with a commit on main and not reviewed yet.")
    case "proposal":
      return purple("Proposal", "Drawn on the canvas from existing parts; there is no code in the repo yet.")
    case "dropped":
      return purple("Dropped", "A proposal you decided not to build.")
    case "fix-drafted":
      return purple("Draft", "A fix is drafted on the canvas and not approved. The repo is unchanged.")
    case "sketch":
      return purple("Draft", "Visual edits made in the Edit tab: they go out with the decisions, not into the code.")
    case "approved":
      return purple("Approved", "You approved the fix. The repo does not have it yet: apply it (Actions, step 2).")
    case "needs-code":
      return purple("Approved", "Approved, but there is no code yet: draft it with AI fix, then apply it.")
    case "applying":
      return purple("Applying", "Claude is writing the fix on a branch of the repo.")
    case "apply-failed":
      return purple("Apply failed", "The last attempt to change the repo did not finish: see Actions, then apply again.")
    case "in-branch":
      return purple("In branch", "Committed on a local branch. Push it and merge it; the canvas notices the merge.")
    case "merged":
      return purple("Merged", "Main has the fix; the canvas is rescanning main.")
    case "removal":
      return purple("To remove", "You decided it should go. The repo still has it: apply the removal (Actions).")
    case "removed":
      return purple("Removed", "You decided to remove it, and main no longer has it.")
    case "flagged":
      return purple("Flagged", "Sent back to its author; not fixed on the canvas.")
    case "checking":
      return grey("Its checks have not reported yet (the preview is loading or off screen).")
    case "not-on-canvas":
      return grey("The canvas cannot render it, so its accessibility was not checked.")
    case "kept":
      return grey("Approved as it is, but the canvas cannot render it, so its accessibility was not checked.")
    case "unseen":
      return grey("It lives inside a screen, and none of the traced flows reaches it at this width.")
    // needs-fix, regressed, merged-failing: the red and blue badges say what is open; a decision still shows
    default:
      return d === "merge" ? purple("Merge", `To be merged${decision?.note ? ` into ${decision.note}` : ""}.`) : d === "variant" ? purple("Variant", `To be kept as a named variant${decision?.note ? `: ${decision.note}` : ""}.`) : null
  }
}

const AFTER: Partial<Record<Status, string>> = {
  regressed: " It passed before: a change merged into main broke it (Checks says which).",
  "merged-failing": " Your fix is merged, but main still fails these.",
}

/** The red and blue badges for what is open. */
export function issueBadges(notes: Note[], status?: Status): Badge[] {
  const n = { render: 0, fail: 0, eye: 0, lint: 0, theme: 0 }
  for (const x of notes) {
    const k = kindOf(x)
    if (k === "render") n.render++
    else if (k === "a11y") n.fail++
    else if (k === "eye") n.eye++
    // what breaks the theme counts the places in the code, not its kinds
    else if (k === "theme") n.theme += x.items?.reduce((c, i) => c + i.count, 0) || 1
    else if (k === "code" || k === "review") n.lint++
  }
  const after = (status && AFTER[status]) ?? ""
  const out: Badge[] = []
  if (n.render) out.push({ tone: "red", text: "Broken", hint: `The preview throws an error, so nothing else about it could be checked.${after}` })
  else if (n.fail + n.eye)
    out.push({
      tone: "red",
      text: `${n.fail + n.eye} a11y`,
      hint: `Accessibility, checked on the rendered component: ${[n.fail && `${n.fail} failing`, n.eye && `${n.eye} to check by eye`].filter(Boolean).join(", ")}.${after} See Checks.`,
    })
  if (n.theme) out.push({ tone: "red", text: `${n.theme} off the theme`, hint: `${n.theme} places in the code use values the theme does not have (sizes, radii, colours typed by hand, buttons shaped unlike the library's). Checks shows which parts of the theme, and who.` })
  if (n.lint) out.push({ tone: "blue", text: `${n.lint} lint`, hint: `Design-system rules its code breaks (values off the theme, raw colours, inconsistent with its family).${n.fail + n.eye + n.render ? "" : after} See Checks.` })
  return out
}

export function BadgeView({ b, className }: { b: Badge; className?: string }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap", TONE[b.tone], className)} title={b.hint}>
      {b.text}
    </span>
  )
}

const NO_ISSUES: Badge = { tone: "green", text: "No issues", hint: "Every check passes, or what was found was settled. Nothing to fix." }

/**
 * Every badge that applies, side by side: the state (purple), then what is open (red, blue), or No issues (green)
 * when it was checked and nothing is open, or Not checked (grey) when nothing could be measured.
 * checked: a check result exists for what is shown (the fix, when there is one).
 */
export function badgesFor(status: Status, decision: { status?: string | null; note?: string } | undefined, notes: Note[], checked: boolean): Badge[] {
  const state = stateBadge(status, decision)
  const issues = issueBadges(notes, status)
  // purple and grey say where it stands; they show with what is open (a component not checked can still have lint)
  const list: Badge[] = state && state.tone !== "green" ? [state] : []
  // a decision to merge it or keep it as a variant always shows, next to where its fix stands (Draft, Approved…)
  const d = decision?.status
  const decided = d === "merge" ? purple("Merge", `To be merged${decision?.note ? `: ${decision.note}` : " into another component"}. Apply it in Actions.`) : d === "variant" ? purple("Variant", `To be kept as a named variant${decision?.note ? `: ${decision.note}` : ""}. Apply it in Actions.`) : null
  if (decided && !list.some((b) => b.text === decided.text)) list.push(decided)
  if (issues.length) list.push(...issues)
  else if (state?.tone === "grey") return list
  else if (state?.tone === "green") list.push(state)
  else if (checked) list.push(NO_ISSUES)
  else list.push(grey("Its checks have not reported here yet."))
  return list
}

/** A component's badges (badgesFor), as chips. */
export function Badges({ status, decision, notes, checked }: { status: Status; decision?: { status?: string | null; note?: string }; notes: Note[]; checked: boolean }) {
  return (
    <>
      {badgesFor(status, decision, notes, checked).map((b) => (
        <BadgeView key={`${b.tone}-${b.text}`} b={b} />
      ))}
    </>
  )
}
