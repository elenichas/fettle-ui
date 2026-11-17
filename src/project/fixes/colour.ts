/**
 * Colours as a person sees them, in the browser: any CSS colour to RGB (the browser's own reading of it, so oklch()
 * and named colours work too), how far apart two colours look (OKLab), and a plain name for a colour's hue.
 */

export type RGB = [number, number, number]

let ctx: CanvasRenderingContext2D | null = null
/** The colour a CSS value paints, or null when it is not one. */
export function rgbOf(value: string): RGB | null {
  if (typeof document === "undefined") return null
  ctx ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })
  if (!ctx) return null
  if (!CSS.supports("color", value)) return null
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = "#000"
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}

const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
function oklab([r, g, b]: RGB): [number, number, number] {
  const [R, G, B] = [lin(r), lin(g), lin(b)]
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
/** How far apart two colours look: OKLab distance × 100 (about 2 is barely noticeable, over 10 clearly different). */
export function apart(a: RGB, b: RGB): number {
  const [p, q] = [oklab(a), oklab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * 100
}

/** The closest of some named colours to one, and how far apart they look. */
export function closest(rgb: RGB, palette: Array<{ name: string; value: string }>): { name: string; value: string; distance: number } | null {
  let best: { name: string; value: string; distance: number } | null = null
  for (const p of palette) {
    const q = rgbOf(p.value)
    if (!q) continue
    const d = apart(rgb, q)
    if (!best || d < best.distance) best = { name: p.name, value: p.value, distance: d }
  }
  return best
}

/** A plain name for a colour's hue (red, blue, grey…), for a token name to start from. */
export function hueName([r, g, b]: RGB): string {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max - min < 24) return max > 200 ? "white" : max < 50 ? "black" : "grey"
  const d = max - min
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  const names: Array<[number, string]> = [[15, "red"], [40, "orange"], [65, "yellow"], [150, "green"], [195, "cyan"], [250, "blue"], [290, "violet"], [335, "pink"], [360, "red"]]
  return names.find(([to]) => h < to)![1]
}

/** The colour inside a class typed by hand (bg-[#ff0000], bg-[oklch(0.75_0.15_150)]), as CSS. */
export const colourIn = (cls: string) => cls.match(/-\[(.+)\](?:\/\d+)?$/)?.[1].replace(/_/g, " ") ?? null
