/**
 * Pointing at a finding in Checks: a dotted red line runs from the finding to the element it is about on the canvas
 * (the one marked in red, fixes/mark-finding.ts), and the pointer becomes a red target. Only while pointing.
 */
import { createPortal } from "react-dom"

/** The pointer over a finding that has something to show on the canvas: a red target. */
export const TARGET_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="9" fill="none" stroke="white" stroke-width="4"/><circle cx="14" cy="14" r="9" fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/><circle cx="14" cy="14" r="2.5" fill="#dc2626" stroke="white" stroke-width="1"/></svg>',
)}") 14 14, crosshair`

export type Link = { from: DOMRect; to: DOMRect[] }

/** Of the places the element is shown (a frame per width), the one nearest the finding and on screen. */
function nearest(from: DOMRect, to: DOMRect[]): DOMRect | null {
  const seen = to.filter((r) => r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth)
  const d = (r: DOMRect) => Math.hypot(from.left - (r.left + r.width / 2), from.top + from.height / 2 - (r.top + r.height / 2))
  return seen.sort((a, b) => d(a) - d(b))[0] ?? null
}

export function FindingLink({ link }: { link: Link | null }) {
  const to = link && nearest(link.from, link.to)
  if (!link || !to) return null
  // from the finding's left edge to the nearest side of the element, leaving the panel level and arriving level
  const x1 = link.from.left - 6
  const y1 = link.from.top + Math.min(link.from.height / 2, 12)
  const right = to.right < x1
  const x2 = right ? to.right + 8 : to.left + to.width / 2
  const y2 = right ? to.top + to.height / 2 : to.bottom + 8
  const bend = Math.max(40, Math.abs(x1 - x2) / 2)
  const path = right ? `M ${x1} ${y1} C ${x1 - bend} ${y1}, ${x2 + bend} ${y2}, ${x2} ${y2}` : `M ${x1} ${y1} C ${x1 - bend} ${y1}, ${x2} ${y2 + bend}, ${x2} ${y2}`
  return createPortal(
    <svg className="pointer-events-none fixed inset-0 z-50 size-full text-danger" aria-hidden="true">
      <style>{`
        @keyframes finding-link-run { to { stroke-dashoffset: -18 } }
        @keyframes finding-link-pulse { 0%, 100% { r: 4; opacity: 1 } 50% { r: 7; opacity: 0.45 } }
        .finding-link-line { animation: finding-link-run 0.6s linear infinite }
        .finding-link-end { animation: finding-link-pulse 1s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) { .finding-link-line, .finding-link-end { animation: none } }
      `}</style>
      <path d={path} fill="none" stroke="var(--background)" strokeWidth="5" strokeLinecap="round" opacity="0.9" />
      <path d={path} className="finding-link-line" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="2 7" />
      <circle cx={x1} cy={y1} r="3.5" fill="currentColor" />
      <circle className="finding-link-end" cx={x2} cy={y2} r="4" fill="currentColor" />
    </svg>,
    document.body,
  )
}
