/**
 * The badges on a component, in seven colours and as few words as possible (docs/user-guide/badges.md):
 * - green  "No issues": nothing to fix;
 * - red    "2 a11y" / "Broken": accessibility issues, or it does not render; "Removed": gone from main;
 * - blue   "3 design": off the theme, library use, code hygiene;
 * - amber  "2 a11y" / "1 design": only warnings or things to check by eye in that group;
 * - purple where a change stands: Changed, Sent, Merged, To remove…;
 * - cyan   "New": arrived with a commit on main, not reviewed yet;
 * - grey   "Not checked": nothing could be measured.
 * The explanation is on hover. The groups show together, and with purple while a fix still has issues.
 */
import { cn } from "@/lib/utils"
import type { Note } from "../../model/types"
import type { Status } from "../../model/review-model"
import { SEVERITY, countGroups, type GroupCount } from "../../model/finding-groups"
import { Badge } from "@/components/ui/badge"

export type Tone = "green" | "red" | "amber" | "blue" | "purple" | "cyan" | "grey"
export type BadgeInfo = { tone: Tone; text: string; hint: string }

/** Each tone is one of the Badge's variants (components/ui/badge.tsx). */
const VARIANT = { green: "success", red: "danger", amber: "warning", blue: "info", purple: "brand", cyan: "incoming", grey: "neutral" } as const satisfies Record<Tone, string>

const purple = (text: string, hint: string): BadgeInfo => ({ tone: "purple", text, hint })
const grey = (hint: string): BadgeInfo => ({ tone: "grey", text: "Not checked", hint: `${hint} Design findings read from the code still show.` })

/** The state badge for a status (and the decision taken on it), or null when the issue badges say it all. */
export function stateBadge(status: Status, decision?: { status?: string | null; note?: string }): BadgeInfo | null {
  const d = decision?.status
  switch (status) {
    case "ok":
    case "local-ok":
      return { tone: "green", text: "No issues", hint: "Every check passes, or what was found was settled. Nothing to fix." }
    case "verified":
      return { tone: "green", text: "No issues", hint: "Fixed: the fix is merged in main, main was rescanned, and every check passes." }
    case "incoming":
      return { tone: "cyan", text: "New", hint: "Arrived with a commit on main and not reviewed yet." }
    case "changed":
      return purple("Changed", "Changed on the canvas (a fix, the Edit tab, or a decision). The repo does not have it yet: it goes with your next Send to repo.")
    case "applying":
      return purple("Sending", "Being written onto the branch you are sending.")
    case "apply-failed":
      return purple("Not sent", "The last send left it out: its panel says why. Send it again.")
    case "in-branch":
      return purple("Sent", "On a branch you sent. Merge its pull request; the canvas notices the merge.")
    case "merged":
      return purple("Merged", "Main has the fix; the canvas is rescanning main.")
    case "removal":
      return purple("To remove", "You decided it should go. The repo still has it: your next Send to repo removes it.")
    case "removed":
      return { tone: "red", text: "Removed", hint: "You decided to remove it, and main no longer has it." }
    case "checking":
      return grey("Its checks have not reported yet (the preview is loading or off screen).")
    case "not-on-canvas":
      return grey("The canvas cannot render it, so its accessibility was not checked.")
    case "kept":
      return grey("Kept as it is, but the canvas cannot render it, so its accessibility was not checked.")
    case "unseen":
      return grey("It lives inside a screen, and none of the traced flows reaches it at this width.")
    // needs-fix, regressed, merged-failing: the group badges say what is open; a decision still shows
    default:
      return d === "merge" ? purple("Merge", `To be merged${decision?.note ? ` into ${decision.note}` : ""}.`) : d === "variant" ? purple("Variant", `To be kept as a named variant${decision?.note ? `: ${decision.note}` : ""}.`) : null
  }
}

const AFTER: Partial<Record<Status, string>> = {
  regressed: " It passed before: a change merged into main broke it (Checks says which).",
  "merged-failing": " Your fix is merged, but main still fails these.",
}

/** "3 issues, 1 warning, 2 to check by eye": what a group's count is made of, for its hover. */
function split(c: GroupCount): string {
  return (["issue", "warning", "eye", "decide"] as const)
    .filter((k) => c[k])
    .map((k) => `${c[k]} ${c[k] === 1 ? SEVERITY[k].one : SEVERITY[k].many}`)
    .join(", ")
}

/**
 * One badge per group with something open: Broken, N a11y, N design. The number is everything open in the group,
 * wherever it came from (Fettle's checks, axe-core, shadcn lint), the same number the panel's group heading says; the
 * colour says whether any of it is an issue (red or blue) or only warnings and things to check by eye (amber). The
 * hover splits it.
 */
export function issueBadges(notes: Note[], status?: Status): BadgeInfo[] {
  const after = (status && AFTER[status]) ?? ""
  const out: BadgeInfo[] = []
  const groups = countGroups(notes)
  const broken = groups.some((g) => g.group === "broken")
  for (const c of groups) {
    if (c.group === "broken") out.push({ tone: "red", text: "Broken", hint: `The preview throws an error, so nothing else about it could be checked.${after}` })
    else if (c.group === "a11y" && !broken)
      out.push({ tone: c.issue ? "red" : "amber", text: `${c.n} a11y`, hint: `Accessibility (WCAG and best practice), on the rendered component and in its code: ${split(c)}.${after} See Checks.` })
    else if (c.group === "design") out.push({ tone: c.issue ? "blue" : "amber", text: `${c.n} design`, hint: `Design (the theme, library use, code hygiene): ${split(c)}.${broken || groups.some((g) => g.group === "a11y") ? "" : after} See Checks.` })
  }
  return out
}

export function BadgeView({ b, className }: { b: BadgeInfo; className?: string }) {
  return (
    <Badge variant={VARIANT[b.tone]} className={cn("shrink-0", className)} title={b.hint}>
      {b.text}
    </Badge>
  )
}

const NO_ISSUES: BadgeInfo = { tone: "green", text: "No issues", hint: "Every check passes, or what was found was settled. Nothing to fix." }

/**
 * Every badge that applies, side by side: the state (purple), then what is open (red, amber, blue), or No issues (green)
 * when it was checked and nothing is open, or Not checked (grey) when nothing could be measured.
 * checked: a check result exists for what is shown (the fix, when there is one).
 */
export function badgesFor(status: Status, decision: { status?: string | null; note?: string } | undefined, notes: Note[], checked: boolean): BadgeInfo[] {
  const state = stateBadge(status, decision)
  const issues = issueBadges(notes, status)
  // purple and grey say where it stands; they show with what is open (a component not checked can still have design findings, read from its code)
  const list: BadgeInfo[] = state && state.tone !== "green" ? [state] : []
  // a decision to merge it or keep it as a variant always shows, next to where its change stands (Changed, Sent…)
  const d = decision?.status
  const decided = d === "merge" ? purple("Merge", `To be merged${decision?.note ? `: ${decision.note}` : " into another component"}. It goes with your next Send to repo.`) : d === "variant" ? purple("Variant", `To be kept as a named variant${decision?.note ? `: ${decision.note}` : ""}. It goes with your next Send to repo.`) : null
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
