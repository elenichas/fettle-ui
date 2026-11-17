/** Colours as numbers: contrast (WCAG) and distance (OKLab, as people see it). */

export type RGB = [number, number, number]
export const hexToRgb = (h: string): RGB => {
  let x = h.replace("#", "")
  if (x.length === 3) x = [...x].map((c) => c + c).join("")
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as RGB
}

/** shadcn's colour tokens before Tailwind v4: "222.2 47.4% 11.2%", used as hsl(var(--name)). */
export const BARE_HSL = /^(-?[\d.]+)(?:deg)?\s+([\d.]+)%\s+([\d.]+)%$/
const clamp = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255)
const hsl = (h: number, s: number, l: number): RGB => {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [clamp(f(0)), clamp(f(8)), clamp(f(4))]
}
const fromOklab = (L: number, a: number, b: number): RGB => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const gamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.sign(c) * Math.abs(c) ** (1 / 2.4) - 0.055)
  return [gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)].map(clamp) as RGB
}
/** A number, or a percentage of `whole`. */
const num = (v: string, whole = 1) => (v.endsWith("%") ? (parseFloat(v) / 100) * whole : parseFloat(v))

/**
 * A solid colour as a theme writes it: hex, rgb(), hsl(), shadcn's bare HSL, oklch() or oklab(). Null for anything
 * else, and for a see-through colour: it is not one surface or one text colour.
 */
export function parseColour(value: string): RGB | null {
  const v = value.trim().toLowerCase()
  if (v === "white") return [255, 255, 255]
  if (v === "black") return [0, 0, 0]
  const hexMatch = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v)
  if (hexMatch) {
    const x = hexMatch[1]
    const full = x.length <= 4 ? [...x].map((c) => c + c).join("") : x
    if (full.length === 8 && full.slice(6) !== "ff") return null
    return hexToRgb(full.slice(0, 6))
  }
  const bare = BARE_HSL.exec(v)
  if (bare) return hsl(parseFloat(bare[1]), parseFloat(bare[2]) / 100, parseFloat(bare[3]) / 100)
  const fn = /^(rgba?|hsla?|oklch|oklab)\(\s*([^)]*)\)$/.exec(v)
  if (!fn) return null
  const [main, alpha] = fn[2].split("/").map((x) => x.trim())
  const parts = main.split(/[\s,]+/).filter(Boolean)
  const alphaOf = alpha ?? (parts.length === 4 ? parts[3] : undefined)
  if (alphaOf !== undefined && num(alphaOf) < 1) return null
  if (parts.length < 3 || parts.slice(0, 3).some((p) => p === "none" || Number.isNaN(parseFloat(p)))) return null
  const [a, b, c] = parts
  switch (fn[1]) {
    case "rgb":
    case "rgba":
      return [num(a, 255), num(b, 255), num(c, 255)].map((x) => clamp(x / 255)) as RGB
    case "hsl":
    case "hsla":
      return hsl(parseFloat(a), num(b.endsWith("%") ? b : `${b}%`), num(c.endsWith("%") ? c : `${c}%`))
    case "oklab":
      return fromOklab(num(a), num(b, 0.4), num(c, 0.4))
    default: {
      // oklch: lightness, chroma, hue in degrees
      const h = (parseFloat(c) * Math.PI) / 180
      const chroma = num(b, 0.4)
      return fromOklab(num(a), chroma * Math.cos(h), chroma * Math.sin(h))
    }
  }
}

/** A token's value, with var(--other) followed to the value it names (a theme's tokens often point at each other). */
export function resolveToken(name: string, tokens: Map<string, string>, depth = 0): string | null {
  const v = tokens.get(name)
  if (v === undefined || depth > 8) return null
  const ref = /^var\(--([\w-]+)(?:\s*,\s*([^)]*))?\)$/.exec(v.trim())
  return ref ? (resolveToken(ref[1], tokens, depth + 1) ?? ref[2]?.trim() ?? null) : v
}
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const luminance = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
export const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** OKLab, for "nearest colour" that matches what people see. */
const oklab = ([r, g, b]: RGB) => {
  const [R, G, B] = [lin(r), lin(g), lin(b)]
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
export const distance = (a: RGB, b: RGB) => {
  const [p, q] = [oklab(a), oklab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}
