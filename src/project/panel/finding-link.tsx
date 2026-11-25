/**
 * Pointing at a finding in Checks: a dotted red line runs from the finding to the element it is about on the canvas
 * (the one marked in red, fixes/mark-finding.ts), and the pointer becomes a red target. Only while pointing.
 */
import { createPortal } from "react-dom"

/** The pointer over a finding that has something to show on the canvas: a red target. */
export const TARGET_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="9" fill="none" stroke="white" stroke-width="4"/><circle cx="14" cy="14" r="9" fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/><circle cx="14" cy="14" r="2.5" fill="#dc2626" stroke="white" stroke-width="1"/></svg>',
)}") 14 14, crosshair`

/**
 * `fromTop`: the line leaves the top of what it starts from (a button in Wonky Watch's card, below the canvas) and
 * the spot it arrives at is outlined (a padding band, a gap, a corner: small things a dot alone would hide).
 */
export type Link = { from: DOMRect; to: DOMRect[]; fromTop?: boolean; /** several places at once: a line to each (the nearest of each group) */ toEach?: DOMRect[][] }

/** Of the places the element is shown (a frame per width), the one nearest the finding and on screen. */
function nearest(from: DOMRect, to: DOMRect[]): DOMRect | null {
  const seen = to.filter((r) => r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth)
  const d = (r: DOMRect) => Math.hypot(from.left - (r.left + r.width / 2), from.top + from.height / 2 - (r.top + r.height / 2))
  return seen.sort((a, b) => d(a) - d(b))[0] ?? null
}

export function FindingLink({ link }: { link: Link | null }) {
  if (link?.toEach) {
    const ends = link.toEach.map((g) => nearest(link.from, g)).filter((r): r is DOMRect => !!r)
    if (!ends.length) return null
    return (
      <>
        {ends.map((to, i) => (
          <FindingLink key={i} link={{ from: link.from, to: [to], fromTop: link.fromTop }} />
        ))}
      </>
    )
  }
  const to = link && nearest(link.from, link.to)
  if (!link || !to) return null
  const up = !!link.fromTop && to.top + to.height / 2 < link.from.top
  let x1: number, y1: number, x2: number, y2: number, path: string
  if (up) {
    // from the button's top, rising, to the middle of the spot it means
    x1 = link.from.left + link.from.width / 2
    y1 = link.from.top - 4
    x2 = to.left + to.width / 2
    y2 = to.top + to.height / 2
    const bend = Math.max(30, (y1 - y2) / 2)
    path = `M ${x1} ${y1} C ${x1} ${y1 - bend}, ${x2} ${y2 + bend}, ${x2} ${y2}`
  } else {
    // from the finding's left edge to the nearest side of the element, leaving the panel level and arriving level
    x1 = link.from.left - 6
    y1 = link.from.top + Math.min(link.from.height / 2, 12)
    const right = to.right < x1
    x2 = right ? to.right + 8 : to.left + to.width / 2
    y2 = right ? to.top + to.height / 2 : to.bottom + 8
    const bend = Math.max(40, Math.abs(x1 - x2) / 2)
    path = right ? `M ${x1} ${y1} C ${x1 - bend} ${y1}, ${x2 + bend} ${y2}, ${x2} ${y2}` : `M ${x1} ${y1} C ${x1 - bend} ${y1}, ${x2} ${y2 + bend}, ${x2} ${y2}`
  }
  return createPortal(
    <svg className="pointer-events-none fixed inset-0 z-50 size-full text-danger" aria-hidden="true">
      <style>{`
        @keyframes finding-link-run { to { stroke-dashoffset: -18 } }
        @keyframes finding-link-pulse { 0%, 100% { r: 4; opacity: 1 } 50% { r: 7; opacity: 0.45 } }
        .finding-link-line { animation: finding-link-run 0.6s linear infinite }
        .finding-link-end { animation: finding-link-pulse 1s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) { .finding-link-line, .finding-link-end { animation: none } }
      `}</style>
      {link.fromTop && <rect x={to.left - 1.5} y={to.top - 1.5} width={to.width + 3} height={to.height + 3} rx="2" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2" />}
      <path d={path} fill="none" stroke="var(--background)" strokeWidth="5" strokeLinecap="round" opacity="0.9" />
      <path d={path} className="finding-link-line" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="2 7" />
      <circle cx={x1} cy={y1} r="3.5" fill="currentColor" />
      <circle className="finding-link-end" cx={x2} cy={y2} r="4" fill="currentColor" />
    </svg>,
    document.body,
  )
}
