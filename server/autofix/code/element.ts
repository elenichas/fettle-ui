/** One JSX element as the rules see it, while Autofix walks the code. */
import type { RGB } from "../colour.ts"

/** An element whose children are being walked. photo: a photo was drawn in it, so later children sit over it; heading: the last heading text seen in it. */
export type Frame = { name: string; rename?: string; bg: RGB; light: boolean; photo?: boolean; overPhoto?: boolean; heading?: string }

export type Element = {
  name: string
  /** "<name>", for the reports */
  label: string
  /** the attributes as written, changed by the rules */
  attrs: string
  /** the surface its children sit on */
  bg: RGB
  /** the surfaces it draws itself (a ternary can draw several) */
  own: RGB[]
  /** a new tag name (a clickable <div> becomes a <button>) */
  rename?: string
  parent?: Frame
  parentBg: RGB
  overPhoto: boolean
  /** light text, set here or inherited */
  light: boolean
  selfClosing: boolean
}

export type Note = (rule: string, detail: string, policy?: string) => void
