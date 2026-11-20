/**
 * Design rules: the theme, library use and code hygiene. Read from the code (the scan, the theme check, shadcn's
 * linter, the consistency check) or measured on the rendered component against the theme (src/preview/theme-check.ts).
 *
 * Who owns what: on Tailwind projects shadcn lint owns raw colours and one-off values (it points at the exact class),
 * so the render check leaves those elements alone there; elsewhere the render check reports them.
 */
import type { FindingFixBy, FindingRef, FindingRule } from "../finding"

const THEME = { kind: "theme" as const }
const BEST = { kind: "best-practice" as const }
const fettle = (id: string, label: string, fixBy: FindingFixBy, ref: FindingRef = THEME, ownedBy?: string): FindingRule => ({ id: `fettle/${id}`, group: "design", source: "fettle", label, ref, fixBy, ...(ownedBy ? { ownedBy } : {}) })
const lint = (id: string, label: string, fixBy: FindingFixBy): FindingRule => ({ id: `shadcn-lint/${id}`, group: "design", source: "shadcn-lint", label, ref: THEME, fixBy, helpUrl: "https://ui.shadcn.com/docs" })

export const DESIGN_RULES: FindingRule[] = [
  // where the code departs from the theme (scripts/theme.mjs, on the Theme entry)
  fettle("theme-type-sizes", "Text sizes off the type scale", "autofix"),
  fettle("theme-radii", "Corner radii off the radius scale", "autofix"),
  fettle("theme-colours", "Colours outside the theme", "autofix"),
  fettle("theme-button-corners", "Buttons with other corners than the library's", "autofix"),
  // a component of a scoped theme placed outside its scope (src/preview/main.tsx › themeScope)
  fettle("theme-scope", "Outside its theme's scope", "ai"),
  // family consistency (scripts/consistency.mjs)
  fettle("consistency", "Inconsistent with its family", "autofix", BEST),
  // shadcn's design-system linter (tools/ui-lint)
  lint("no-raw-colors", "Raw palette colours", "autofix"),
  lint("no-arbitrary-values", "Arbitrary values", "autofix"),
  lint("no-inline-styles", "Inline styles", "autofix"),
  lint("no-restyle", "Library component restyled", "ai"),
  lint("no-unknown-classes", "Unknown classes", "hand"),
  lint("require-static-classes", "Classes built at runtime", "hand"),
  // the scan's notes on the code (scripts/scan-project.mjs, scan-page.mjs)
  fettle("hard-coded-colours", "Hard-coded colours", "autofix", THEME, "shadcn-lint/no-raw-colors"),
  fettle("other-theme-colours", "Another theme's colours", "ai"),
  fettle("off-theme-colours", "Colours not in the theme", "autofix"),
  fettle("no-tokens", "Uses none of the theme's tokens", "ai"),
  fettle("inline-styles", "Inline styles", "autofix", THEME, "shadcn-lint/no-inline-styles"),
  fettle("own-font", "Own font", "autofix"),
  fettle("off-scale-type", "Sizes off the type scale", "autofix", THEME, "shadcn-lint/no-arbitrary-values"),
  fettle("no-library", "Not built from the library", "ai", BEST),
  fettle("unused-css", "Leftover CSS", "hand", BEST),
  fettle("hand-written-buttons", "Hand-written buttons", "ai", BEST),
  fettle("duplicates", "Duplicates", "ai", BEST),
  // a missing state of a component (disabled, loading…). Journeys add their own rule in logic.
  fettle("missing-states", "Missing states", "ai", BEST),
  fettle("review", "Code review note", "ai", BEST),
  // one of the theme's button styles (src/preview/button-style.ts)
  fettle("button-restyled", "Library button restyled", "autofix"),
  // (a hand-written button the Theme already counts as off the library's corners is that finding, not a second one)
  fettle("button-style", "Not one of the theme's button styles", "hand", THEME, "fettle/theme-button-corners"),
  // the live render check against the theme (src/preview/theme-check.ts)
  fettle("render-token", "Value typed by hand: the theme has it", "autofix"),
  fettle("render-near", "Value near a theme value", "ai"),
  fettle("render-off", "Value the theme does not have", "hand"),
  fettle("render-dark", "Hard-coded: does not follow dark mode", "ai"),
]
