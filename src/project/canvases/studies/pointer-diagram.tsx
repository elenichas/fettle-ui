/**
 * Journey studies' drawings. Both are drawn from what was measured, with no screenshots: a wireframe of each screen
 * (its text, pictures and controls as boxes) with the control pressed and the pointer's move to it, and the trail of
 * every click over the whole journey (on a phone, over the thumb's reach).
 */
import { cn } from "@/lib/utils"
import { type StepMetric, type ScreenMeasure, type Zone, thumbZone } from "./journey-metrics"

const ZONE_FILL: Record<Zone, string> = { easy: "fill-success/10", stretch: "fill-warning/10", hard: "fill-danger/10" }

/** The thumb's reach as shaded cells, from the same function the numbers use. */
function ThumbZones({ w, h }: { w: number; h: number }) {
  const cols = 12
  const rows = 24
  const cells = []
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * (w / cols)
      const y = (r + 0.5) * (h / rows)
      cells.push(<rect key={`${r}-${c}`} x={c * (w / cols)} y={r * (h / rows)} width={w / cols + 0.5} height={h / rows + 0.5} className={ZONE_FILL[thumbZone({ x, y }, { w, h })]} />)
    }
  return <g aria-hidden>{cells}</g>
}

/** One screen as boxes, the control pressed on it, and the pointer's move from the last click. */
export function StepWireframe({ screen, step, prev, className }: { screen: ScreenMeasure; step: StepMetric; prev?: { x: number; y: number }; className?: string }) {
  const { w, h } = screen.viewport
  const t = screen.target?.rect
  const below = t && t.y >= h
  const above = t && t.y + t.h <= 0
  const stroke = Math.max(1.5, w / 260)
  return (
    <svg role="img" aria-label={`${step.on || "Screen"}: press “${step.name}”${step.scrolled ? " after scrolling" : ""}`} viewBox={`0 0 ${w} ${h}`} className={cn("bg-card block h-auto w-full rounded-md border", className)}>
      {screen.blocks.map((b, i) => (
        <rect key={i} x={b.x} y={b.y + (b.kind === "image" ? 0 : b.h * 0.2)} width={Math.max(4, b.w)} height={Math.max(3, b.kind === "image" ? b.h : b.h * 0.6)} rx={b.kind === "image" ? 6 : 3} className={b.kind === "heading" ? "fill-foreground/30" : b.kind === "image" ? "fill-muted" : "fill-foreground/12"} />
      ))}
      {screen.controls.map((c, i) => (
        <rect key={i} x={c.rect.x} y={c.rect.y} width={c.rect.w} height={c.rect.h} rx={6} fill="none" className={c.back ? "stroke-info/70" : "stroke-foreground/30"} strokeWidth={stroke * 0.7} />
      ))}
      {t && !below && !above && <rect x={t.x - 3} y={t.y - 3} width={t.w + 6} height={t.h + 6} rx={8} className="fill-primary/20 stroke-primary" strokeWidth={stroke * 1.4} />}
      {(below || above) && (
        <g>
          <rect x={0} y={below ? h - h * 0.06 : 0} width={w} height={h * 0.06} className="fill-primary/15" />
          <text x={w / 2} y={below ? h - h * 0.02 : h * 0.042} textAnchor="middle" className="fill-primary font-semibold" style={{ fontSize: w / 22 }}>
            {below ? "↓ scroll to “" : "↑ scroll to “"}
            {step.name.slice(0, 24)}”
          </text>
        </g>
      )}
      {prev && <line x1={prev.x} y1={prev.y} x2={step.click.x} y2={step.click.y} className="stroke-primary" strokeWidth={stroke} strokeDasharray={`${stroke * 4} ${stroke * 3}`} />}
      {prev && <circle cx={prev.x} cy={prev.y} r={stroke * 3} className="fill-muted-foreground/60" />}
      <circle cx={step.click.x} cy={step.click.y} r={w / 20} className="fill-primary" />
      <text x={step.click.x} y={step.click.y} dy="0.35em" textAnchor="middle" className="fill-primary-foreground font-bold" style={{ fontSize: w / 16 }}>
        {step.n}
      </text>
    </svg>
  )
}

/** Every click of the journey on one screen-sized frame, in order: where the pointer (or the thumb) goes. */
export function PointerTrail({ steps, viewport, phone, label, className }: { steps: StepMetric[]; viewport: { w: number; h: number }; phone: boolean; label: string; className?: string }) {
  const { w, h } = viewport
  const pts = steps.filter((s) => s.found)
  const stroke = Math.max(1.5, w / 240)
  const start = { x: w / 2, y: h / 2 }
  const d = [phone ? null : `M${start.x},${start.y}`, ...pts.map((s, i) => `${i === 0 && phone ? "M" : "L"}${s.click.x},${s.click.y}`)].filter(Boolean).join(" ")
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${w} ${h}`} className={cn("bg-card block h-auto w-full rounded-md border", className)}>
      <defs>
        <marker id={`trail-arrow-${phone ? "p" : "d"}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="fill-primary" />
        </marker>
      </defs>
      {phone && <ThumbZones w={w} h={h} />}
      {!phone && <circle cx={start.x} cy={start.y} r={stroke * 3} className="fill-muted-foreground/50" />}
      {pts.length > 0 && <path d={d} fill="none" className="stroke-primary" strokeOpacity={0.7} strokeWidth={stroke} strokeLinejoin="round" markerMid={`url(#trail-arrow-${phone ? "p" : "d"})`} markerEnd={`url(#trail-arrow-${phone ? "p" : "d"})`} />}
      {pts.map((s) => (
        <g key={s.n}>
          <title>{`${s.n}. ${s.name}${s.scrolled ? " (after scrolling)" : ""}`}</title>
          <circle cx={s.click.x} cy={s.click.y} r={stroke * 6} className={cn(s.small === "under-min" ? "fill-danger" : "fill-primary")} fillOpacity={0.9} />
          <text x={s.click.x} y={s.click.y} dy="0.35em" textAnchor="middle" className="fill-primary-foreground font-bold" style={{ fontSize: stroke * 7 }}>
            {s.n}
          </text>
        </g>
      ))}
    </svg>
  )
}
