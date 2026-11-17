/**
 * The few ways the chrome colours a status, so every chip, dot and badge reads the same (docs/theme.md).
 *
 * - danger: fails, broken, blocking
 * - warning: needs a look, partly done
 * - success: passes, merged, verified
 * - info: in progress, lint, autofix
 * - brand: work on the canvas (drafts, decisions, AI), and where you are
 * - incoming: new from main, not reviewed yet
 * - neutral: not checked, not known, nothing to do
 *
 * Soft is the default: a tint and coloured text. Solid is for the one thing on a screen that must be seen first.
 * Class names are written out in full so Tailwind finds them.
 */
export type Tone = "danger" | "warning" | "success" | "info" | "brand" | "incoming" | "neutral"

export const SOFT: Record<Tone, string> = {
  danger: "bg-danger/10 text-danger",
  warning: "bg-warning/12 text-warning",
  success: "bg-success/10 text-success",
  info: "bg-info/10 text-info",
  brand: "bg-primary/10 text-primary",
  incoming: "bg-incoming/10 text-incoming",
  neutral: "bg-muted text-muted-foreground",
}

export const SOLID: Record<Tone, string> = {
  danger: "bg-danger text-on-status",
  warning: "bg-warning text-on-status",
  success: "bg-success text-on-status",
  info: "bg-info text-on-status",
  brand: "bg-primary text-primary-foreground",
  incoming: "bg-incoming text-on-status",
  neutral: "bg-foreground text-background",
}

/** A status dot. */
export const DOT: Record<Tone, string> = {
  danger: "bg-danger",
  warning: "bg-warning",
  success: "bg-success",
  info: "bg-info",
  brand: "bg-primary",
  incoming: "bg-incoming",
  neutral: "bg-muted-foreground/40",
}

/** Text alone in a tone (a sentence that says something failed, or passed). */
export const TEXT: Record<Tone, string> = {
  danger: "text-danger",
  warning: "text-warning",
  success: "text-success",
  info: "text-info",
  brand: "text-primary",
  incoming: "text-incoming",
  neutral: "text-muted-foreground",
}
