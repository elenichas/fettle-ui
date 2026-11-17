/**
 * Draft fix for GuestFeedbackPanel.
 * Copied from components/aspra/guest-feedback-panel.tsx:6. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"

export function GuestFeedbackPanel() {
  const [rating, setRating] = React.useState(0)
  const [sent, setSent] = React.useState(false)
  return (
    <div
      style={{
        background: "var(--sulphur)",
        padding: 8,
        borderRadius: 4,
        border: "1px solid var(--input)",
        maxWidth: 360 }}
    >
      <h2 style={{ color: "var(--ink-2)", fontSize: 30, margin: 0 }}>
        !!! Rate your stay !!!
      </h2>
      <p style={{ color: "var(--ink-2)", fontSize: 12 }}>Tell us how amazing everything was please click a star thank you so much</p>
      <div style={{ display: "flex", gap: 4, margin: "6px 0" }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button className="min-h-11 min-w-11" type="button"
            key={n}
            onClick={() => setRating(n)}
            style={{ width: 18, height: 18, background: n <= rating ? "var(--input)" : "var(--input)", color: "var(--ink-2)", fontSize: 12, textAlign: "center" }}
          >
            ★
          </button>
        ))}
      </div>
      <textarea aria-label="Type here" placeholder="type here..." className="w-full bg-input p-1 text-xs text-ink-2" style={{ height: 40, border: "none" }} />
      <img alt="" src="/images/aspra/hero-cliffs.jpg" style={{ width: 60 }} />
      <button type="button" onClick={() => setSent(true)} className="mt-1 inline-block bg-input px-1 text-xs text-ink-2 min-h-11 min-w-11">
        {sent ? "SENT!!!!" : "submit"}
      </button>
      <span style={{ display: "block", fontSize: 12, color: "var(--ink-2)" }}>by submitting you agree to everything</span>
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { GuestFeedbackPanel }
