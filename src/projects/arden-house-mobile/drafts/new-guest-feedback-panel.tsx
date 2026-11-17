/**
 * Fixed GuestFeedbackPanel (from components/aspra/guest-feedback-panel.tsx:6).
 * - Removed every inline style, hex colour, gradient, Comic Sans, hard shadow, dotted border and hue filter:
 *   the panel is now a `glass` card with `rounded-2xl`, token colours and the display font for the heading.
 * - Heading is sentence case in text-ink at font-display scale; the "!!!" and shouting are gone.
 * - Text sizes snapped to the scale (12px minimum): body text-sm, caption text-xs.
 * - Stars are real buttons in a radiogroup (one Tab stop, arrow keys move), 44px targets, named "N of 5 stars",
 *   with visible focus; selected state shows by filled star icon, not colour alone.
 * - Textarea has a real label, token field styling and a visible focus ring.
 * - Submit uses the library Button, 44px+ tall, native disabled with a muted token look until a rating is chosen
 *   and after sending; the confirmation is announced via role=status.
 * - Fake "div button" replaced by <button>; the photo keeps alt="" (decorative) and loses the colour filter.
 * - The "agree to everything" line was an invented policy; replaced with neutral copy (see ASSUMPTION).
 * - Optional initial* props are only for the preview states; callers pass nothing and nothing changes.
 */
import * as React from "react"
import { Star } from "lucide-react"
import { Button, Photo } from "@repo/arden-house-mobile/components/aspra/ui"
import { cn } from "@repo/arden-house-mobile/lib/utils"

export function GuestFeedbackPanel({
  initialRating = 0,
  initialComment = "",
  initialSent = false,
}: {
  initialRating?: number
  initialComment?: string
  initialSent?: boolean
} = {}) {
  const [rating, setRating] = React.useState(initialRating)
  const [comment, setComment] = React.useState(initialComment)
  const [sent, setSent] = React.useState(initialSent)
  const id = React.useId()
  const refs = React.useRef<Array<HTMLButtonElement | null>>([])

  const move = (e: React.KeyboardEvent, n: number) => {
    let next = n
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = n === 5 ? 1 : n + 1
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = n === 1 ? 5 : n - 1
    else return
    e.preventDefault()
    setRating(next)
    refs.current[next - 1]?.focus()
  }

  return (
    <section aria-labelledby={`${id}-title`} className="glass w-full max-w-[360px] rounded-2xl p-5 text-ink">
      <h2 id={`${id}-title`} className="font-display text-[26px] leading-tight text-ink">
        Rate your stay
      </h2>
      <p className="mt-1 text-sm text-ink-2">Tell us how it went. Choose a star rating, then add a note if you like.</p>

      <div role="radiogroup" aria-label="Rating" className="my-4 flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            ref={(el) => {
              refs.current[n - 1] = el
            }}
            type="button"
            role="radio"
            aria-checked={n === rating}
            aria-label={`${n} of 5 stars`}
            tabIndex={n === rating || (rating === 0 && n === 1) ? 0 : -1}
            disabled={sent}
            onClick={() => setRating(n)}
            onKeyDown={(e) => move(e, n)}
            className="grid size-11 place-items-center rounded-full text-sea transition-colors hover:bg-sea-wash focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:text-ink-3 disabled:hover:bg-transparent"
          >
            <Star className={cn("size-6", n <= rating && "fill-current")} strokeWidth={2} aria-hidden />
          </button>
        ))}
      </div>

      <label htmlFor={`${id}-note`} className="text-sm font-medium text-ink">
        Your comments
      </label>
      <textarea
        id={`${id}-note`}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        disabled={sent}
        placeholder="Write here…"
        className="mt-1 h-24 w-full resize-none rounded-xl border border-input bg-white p-3 text-sm text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:bg-chalk-2 disabled:text-ink-3"
      />

      <Photo src="/images/aspra/hero-cliffs.jpg" alt="" className="mt-3 h-16 w-full rounded-xl" />

      <Button
        variant="sulphur"
        block
        disabled={rating === 0 || sent}
        onClick={() => setSent(true)}
        className="mt-4 min-h-11 disabled:bg-chalk-2 disabled:text-ink-3 disabled:opacity-100"
      >
        {sent ? "Feedback sent" : "Send feedback"}
      </Button>
      <p role="status" className="mt-3 text-xs text-ink-3">
        {sent
          ? "Thank you for your feedback."
          : /* ASSUMPTION: neutral caption; no policy or response-time promise is made. */ "Your rating and note are shared with the team."}
      </p>
    </section>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { GuestFeedbackPanel }

export default function Draft() {
  return (
    <div className="ambient min-h-full p-5">
      <div className="flex flex-wrap items-start gap-6">
        <GuestFeedbackPanel />
        <GuestFeedbackPanel initialRating={4} initialComment="Lovely quiet room and the terrace at sunset was the highlight." />
        <GuestFeedbackPanel initialRating={5} initialComment="Lovely quiet room and the terrace at sunset was the highlight." initialSent />
      </div>
    </div>
  )
}
