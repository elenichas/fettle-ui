/**
 * Play a flow: press through its steps on a live copy of the app, one at a time, and say at each step what was
 * pressed and what changed. When a step breaks (its control is not there, pressing it changes nothing, the app throws)
 * play stops there and says so, with the code line the flow cites.
 *
 * Pure: the frame is anything that can open the app at a preview and press a control by its name (PlayFrame). On the
 * canvas it is an iframe running src/preview/play.ts; a headless runner (Playwright on a PR) can be another one, with
 * the same plan and the same verdicts. Nothing here knows about the DOM.
 */
import type { Flow, FlowScreen, Via } from "../flows/flows"

/** What a frame shows at a moment: enough to tell what a press changed. */
export type Snapshot = {
  /** Which screen the app is on: its own address where it has one, else its main heading (a memory router). */
  url: string
  /** A dialog is open, and whether it asks to confirm (role="alertdialog"). */
  dialog: boolean
  alert: boolean
  /** A toast or status message is showing (role="status", "alert", aria-live). */
  toast: boolean
  /** A short signature of what is on screen (its text, and what the fields hold): any change shows. */
  sig: string
  /** The page's main heading, or its title: for plain words ("Profile"). */
  heading?: string
}

/** The control a press found, and where it was in the frame (to highlight it). */
type Pressed = { name: string; rect?: { x: number; y: number; w: number; h: number } }

type PressResult = { found: boolean; control?: Pressed; error?: string; /** the app asked the browser's confirm() (answered yes) */ asked?: string; after: Snapshot }

export type PlayFrame = {
  /** Open the app fresh at a preview, pressing these controls first. */
  open(base: string, drive: string[]): Promise<{ ok: boolean; wanted?: string; error?: string; snapshot: Snapshot }>
  /** Press one control by its visible name (a flow's drive step), once the app has settled after it. */
  press(step: string): Promise<PressResult>
  /** A confirmation is open: press its confirming button (not Cancel). */
  confirm(): Promise<PressResult>
}

/** One step of a flow, as play presses it: from the screen before, these presses. */
export type PlanStep = {
  index: number
  screen: FlowScreen
  presses: string[]
  /** Start the app again at the screen's own start: it begins somewhere else than the step before ended. */
  reopen: boolean
}

const common = (a: string[], b: string[]) => {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}

/**
 * The presses between steps. A step whose presses extend the step before's is those extra presses; one that goes its
 * own way (a tab bar: Explore › Book, then Explore › Profile) presses what is new from where the user is; a step that
 * starts from another preview opens the app there.
 */
export function planFlow(flow: Flow): PlanStep[] {
  return flow.screens.map((s, i) => {
    if (i === 0) return { index: 0, screen: s, presses: s.drive, reopen: true }
    const prev = flow.screens[i - 1]
    if (prev.base !== s.base) return { index: i, screen: s, presses: s.drive, reopen: true }
    return { index: i, screen: s, presses: s.drive.slice(common(prev.drive, s.drive)), reopen: false }
  })
}

export type Change =
  | { kind: "navigated"; detail: string }
  | { kind: "dialog-opened" | "dialog-closed" | "confirm-asked" | "toast" | "content" | "none"; detail: string }

/** What a press changed, in plain words. */
export function changeOf(before: Snapshot, after: Snapshot): Change {
  if (before.url !== after.url) return { kind: "navigated", detail: `Now on ${after.heading ? `“${after.heading}”` : after.url}` }
  if (!before.alert && after.alert) return { kind: "confirm-asked", detail: "Asked to confirm" }
  if (!before.dialog && after.dialog) return { kind: "dialog-opened", detail: "Opened a dialog" }
  if (before.dialog && !after.dialog) return { kind: "dialog-closed", detail: "Closed the dialog" }
  if (!before.toast && after.toast) return { kind: "toast", detail: "Showed a message" }
  if (before.sig !== after.sig) return { kind: "content", detail: "Changed what is on screen" }
  return { kind: "none", detail: "Nothing changed" }
}

/** A control the step pressed: what it was, and what it changed. */
type PressRecord = { step: string; control?: Pressed; change: Change; confirmed?: boolean; /** what the confirmation asked */ asked?: string }

type Broken = {
  why: "not-found" | "no-change" | "error" | "cannot-open"
  message: string
  /** The press that broke. */
  step?: string
  /** The code the flow cites for this step: where to look. */
  code?: string
}

export type StepResult = { index: number; title: string; ok: boolean; presses: PressRecord[]; broken?: Broken; snapshot?: Snapshot }

/** The flow's code for a step, as a place to look: "src/screens/booking.tsx:31 · navigate("/profile")". */
export function codeOf(via: Via | undefined, lineOf?: (via: Via) => number | undefined): string | undefined {
  if (!via) return undefined
  const line = lineOf?.(via)
  return `${via.file.replace(/:\d+$/, "")}${line ? `:${line}` : ""} · ${via.call}`
}

/**
 * Play one step: open the app if the step starts somewhere new, then press its controls in order. Stops at the first
 * press that breaks. A press that asks to confirm (a destructive action behind a confirmation) is confirmed, and said.
 * `last` is what the frame showed when the step before ended.
 */
export async function runStep(plan: PlanStep, frame: PlayFrame, last: Snapshot | null, o: { lineOf?: (via: Via) => number | undefined } = {}): Promise<StepResult> {
  const { screen, index } = plan
  const code = codeOf(screen.via, o.lineOf)
  const out: StepResult = { index, title: screen.title, ok: true, presses: [] }
  const fail = (b: Broken) => ({ ...out, ok: false, broken: { ...b, code: b.code ?? code } })
  let now = last
  if (plan.reopen || !now) {
    const opened = await frame.open(screen.base, plan.reopen ? plan.presses : [])
    if (opened.error) return fail({ why: "error", message: `The app threw while starting: ${opened.error}` })
    if (!opened.ok) return fail({ why: "cannot-open", message: `Could not reach the start of this step: no “${opened.wanted}” to press.`, step: opened.wanted })
    now = opened.snapshot
    if (plan.reopen) return { ...out, presses: plan.presses.map((step) => ({ step, change: { kind: "content", detail: "Pressed on the way to the start" } })), snapshot: now }
  }
  for (const step of plan.presses) {
    if (/^(see|maybe):/.test(step)) {
      const r = await frame.press(step)
      if (!r.found && step.startsWith("see:")) return fail({ why: "not-found", message: `Waited for “${step.slice(4)}”, and it did not appear.`, step })
      now = r.after
      continue
    }
    const r = await frame.press(step)
    if (r.error) return fail({ why: "error", message: `Pressing “${step}” made the app throw: ${r.error}`, step })
    if (!r.found) return fail({ why: "not-found", message: `There is no “${step.replace(/^tab:/, "")}” to press on this screen. The app changed, or the flow names it differently.`, step })
    const change = changeOf(now!, r.after)
    const rec: PressRecord = { step, control: r.control, change, ...(r.asked !== undefined ? { confirmed: true, asked: r.asked } : {}) }
    now = r.after
    if (change.kind === "confirm-asked") {
      const c = await frame.confirm()
      if (c.error) return fail({ why: "error", message: `Confirming made the app throw: ${c.error}`, step })
      rec.confirmed = c.found
      now = c.after
    }
    out.presses.push(rec)
  }
  // a step must do something the user can see: its last press changing nothing is a broken step
  const lastPress = out.presses[out.presses.length - 1]
  if (lastPress && lastPress.change.kind === "none") return fail({ why: "no-change", message: `Pressed “${lastPress.step}”, and nothing changed: no new screen, no dialog, no message.`, step: lastPress.step })
  return { ...out, snapshot: now ?? undefined }
}

/** Play a whole flow, stopping at the first broken step: the headless way (a PR replay), and the tests'. */
export async function playFlow(flow: Flow, frame: PlayFrame, o: { lineOf?: (via: Via) => number | undefined; onStep?: (r: StepResult) => void } = {}): Promise<StepResult[]> {
  const out: StepResult[] = []
  let last: Snapshot | null = null
  for (const plan of planFlow(flow)) {
    const r = await runStep(plan, frame, last, o)
    out.push(r)
    o.onStep?.(r)
    if (!r.ok) break
    last = r.snapshot ?? last
  }
  return out
}

/** A replay passed: every step played. */
export const passed = (flow: Flow, results: StepResult[]) => results.length === flow.screens.length && results.every((r) => r.ok)
