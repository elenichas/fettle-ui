/** What Autofix is given (the theme's scales and colour roles) and what it reports. */

export type AutofixConfig = {
  /**
   * How the project styles components. The rules below are written for Tailwind classes and CSS-variable tokens;
   * for CSS-in-JS (style objects, theme constants) only the rule that is safe there runs: see autofixCssInJs.
   */
  styling?: "tailwind" | "css-in-js"
  /** Token names allowed per role. Values come from the scan. */
  text: string[]
  surface: string[]
  border: string[]
  /** Type scale steps in px; text snaps to the nearest step, never below minText. */
  typeScale: number[]
  /** Tailwind: the theme's named text steps (sm: 14): a snapped size is written as its name (text-sm), as the
   *  design-system linter wants, not as another arbitrary value. */
  typeSteps?: Record<string, number>
  minText: number
  /** Corner radius steps in px. */
  radius: number[]
  /** Spacing grid in px for inline padding, margin and gap. */
  grid: number
  /** Surface assumed behind the component (the page background token). */
  page: string
  /** How the app styles each role; when set, autofix restyles elements by role (see restyleByRole). */
  recipes?: Recipes
}
export type Change = { rule: string; detail: string; /** The fix policy it followed (src/project/fixes/policies.ts). */ policy?: string }

/** A library component to use for a role, e.g. { component: "Button", from: "components/aspra/ui", props: "block" }. */
export type ComponentRecipe = { component: string; from: string; props?: string; className?: string }
/**
 * How the app styles each role, copied from its own components: the card surface, heading, body and caption
 * text, form fields, repeated choices (and their selected state), the main action and images.
 */
export type Recipes = {
  card?: string
  heading?: string
  body?: string
  caption?: string
  input?: string
  choiceGroup?: string
  choice?: string
  action?: ComponentRecipe
  image?: ComponentRecipe
}
