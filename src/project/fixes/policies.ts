/**
 * Fix policies: how this project fixes each kind of problem, written down once.
 *
 * Many problems have several valid fixes (darken the text or the surface? grow the button or only its hit area?
 * a variant or a new component?). A policy names the options, says which one the project uses, and why.
 * - Autofix applies the policies its rules can carry out (`autofix: true`), and every change it reports names its policy.
 * - AI fix and Send to repo get every policy's rule in their instructions, so Claude fixes things the same way.
 * - The reviewer sees and changes them in the canvas (Policies); choices are saved in src/projects/<id>/review/policies.json.
 *
 * Plain data, shared by the dev server (server/autofix, and the prompts in server/prompts.ts) and the canvas.
 */

type PolicyOption = { id: string; label: string; rule: string; /** The rule for a project styled with plain CSS, when it differs. */ css?: string }
export type Policy = {
  id: string
  area: "Accessibility" | "Theme" | "Consolidation" | "Behaviour"
  title: string
  /** The problem it covers, as findings describe it. */
  problem: string
  options: PolicyOption[]
  /** The option used when the project has not chosen one. */
  default: string
  /** Autofix's rules carry it out; otherwise it guides AI fix and Apply only. */
  autofix: boolean
  /** Only meaningful for this styling (Tailwind's opacity and glass utilities, say); left out for other projects. */
  only?: Styling
}
/** How a project writes its styles (config.autofix.styling; Tailwind when not set). */
export type Styling = "tailwind" | "css-in-js" | "css"

export const POLICIES: Policy[] = [
  {
    id: "text-contrast",
    area: "Accessibility",
    title: "Text that fails contrast",
    problem: "Text under 4.5:1 (3:1 when large) against what is behind it.",
    autofix: true,
    default: "nearest-token",
    options: [
      { id: "nearest-token", label: "Nearest passing text token", rule: "Change the text colour to the brand text token closest to the original that reaches AA on every surface it sits on. Never invent a colour; keep the surface." },
      { id: "strongest-token", label: "Strongest text token", rule: "Change the text colour to the brand text token with the highest contrast on its surface (usually ink on light, white on dark). Keep the surface." },
      { id: "darken-surface", label: "Change the surface, keep the text", rule: "Keep the text colour (it is part of the look) and darken or lighten the surface or scrim behind it until it reaches AA. Use a surface token." },
    ],
  },
  {
    id: "translucent-text",
    area: "Accessibility",
    only: "tailwind",
    title: "Faded text (token with opacity)",
    problem: "Text in a token class with opacity, like text-on-status/70 or text-ink/60, that reads too faint over glass or photos.",
    autofix: true,
    default: "solid",
    options: [
      { id: "solid", label: "Make it solid", rule: "Drop the opacity from text colour classes (text-on-status/70 → text-on-status). Show hierarchy with size and weight instead of fading." },
      { id: "raise", label: "Raise it to 90%", rule: "Raise the opacity of faded text classes to /90 (text-on-status/70 → text-on-status/90): keeps a hint of hierarchy and nearly always passes." },
      { id: "keep", label: "Leave it (fix by hand)", rule: "Do not change text opacity automatically; fix each case by hand." },
    ],
  },
  {
    id: "glass-surface",
    area: "Accessibility",
    only: "tailwind",
    title: "Light text on a see-through light surface",
    problem: "White text on bg-card/10–40 glass (chips, pills over a gradient or photo): the surface lightens what is behind it and the text loses contrast.",
    autofix: true,
    default: "dark-glass",
    options: [
      { id: "dark-glass", label: "Use dark glass", rule: "Under light text, a see-through white surface becomes see-through ink (bg-card/15 → bg-ink/40): it still reads as glass and the text passes AA." },
      { id: "solid", label: "Use a solid surface", rule: "Under light text, a see-through surface becomes the solid dark surface token (bg-ink)." },
      { id: "keep", label: "Leave it (fix by hand)", rule: "Do not change see-through surfaces automatically." },
    ],
  },
  {
    id: "photo-text",
    area: "Accessibility",
    only: "tailwind",
    title: "Text over photos",
    problem: "Text set over a photograph: its contrast depends on the picture, so it needs a scrim and a colour that work on any part of it.",
    autofix: true,
    default: "white-and-scrim",
    options: [
      { id: "white-and-scrim", label: "White text on a stronger scrim", rule: "Text over a photo is white (no tinted or faded text), and the scrim layer between them is at least bg-obsidian/40." },
      { id: "white-only", label: "White text, keep the scrim", rule: "Text over a photo is white; scrims are left as designed." },
      { id: "keep", label: "Leave it (check by eye)", rule: "Do not change text over photos automatically; check each by eye." },
    ],
  },
  {
    id: "scroll-region",
    area: "Accessibility",
    title: "Scrolling areas the keyboard cannot reach",
    problem: "A horizontal scroller (overflow-x-auto) with nothing focusable in it: keyboard users cannot scroll it.",
    autofix: true,
    default: "region",
    options: [
      { id: "region", label: "Make it a focusable region", rule: "A scroller becomes tabIndex=0, role=region, named after the heading above it, with a visible focus ring." },
      { id: "keep", label: "Leave it (fix by hand)", rule: "Do not change scrollers automatically." },
    ],
  },
  {
    id: "touch-target",
    area: "Accessibility",
    title: "Small touch targets",
    problem: "Buttons under the product's 44px target (WCAG AA itself asks for 24px).",
    autofix: true,
    default: "grow",
    options: [
      { id: "grow", label: "Grow the control to 44px", rule: "Make the control itself at least 44px tall and wide (h-11 / size-11 / min-h-11 min-w-11). Keep its padding and type.", css: "Make the control itself at least 44px tall and wide (min-height / min-width: 44px). Keep its padding and type." },
      { id: "wcag", label: "WCAG minimum (24px)", rule: "Controls are at least 24px in each direction (WCAG 2.2 AA 2.5.8), or spaced so a 24px circle on each touches no other target. Suits dense tools used with a mouse; grow them to 44px where the pointer is coarse (touch)." },
      { id: "hit-area", label: "Keep the look, enlarge the hit area", rule: "Keep the visible size and extend the clickable area to 44px with an invisible overlay (relative + after:absolute after:-inset-*), as long as targets do not overlap.", css: "Keep the visible size and extend the clickable area to 44px with an invisible ::after overlay (position: relative on the control, absolute inset on the overlay), as long as targets do not overlap." },
    ],
  },
  {
    id: "type-size",
    area: "Theme",
    title: "Text sizes off the scale",
    problem: "Hard-coded pixel sizes, sizes not in the type scale, and text under 12px.",
    autofix: true,
    default: "snap",
    options: [
      { id: "snap", label: "Snap to the type scale", rule: "Snap every text size to the nearest step of the project's type scale (exactly halfway between two: the larger), never below 12px." },
      { id: "keep", label: "Keep sizes, only fix under 12px", rule: "Leave sizes as they are except text under 12px, which goes up to 12px." },
    ],
  },
  {
    id: "colour-tokens",
    area: "Theme",
    title: "Hard-coded colours",
    problem: "Hex colours, gradients and inline colours instead of the theme's tokens.",
    autofix: true,
    default: "nearest",
    options: [
      { id: "nearest", label: "Nearest token for its role", rule: "Replace each hard-coded colour with the nearest token of its role (text, surface, border); gradients become one surface token." },
    ],
  },
  {
    id: "shape",
    area: "Theme",
    title: "Radii and spacing off the system",
    problem: "Corner radii and padding that are not the theme's steps.",
    autofix: true,
    default: "snap",
    options: [
      { id: "snap", label: "Snap to the theme's steps", rule: "Snap corner radii to the theme's nearest radius step (exactly halfway between two: the larger) and spacing to the 4px grid." },
      { id: "keep", label: "Leave them", rule: "Do not change radii or spacing automatically." },
    ],
  },
  {
    id: "disabled-state",
    area: "Behaviour",
    title: "Missing disabled state",
    problem: "Buttons with no disabled style, or disabled shown by opacity alone.",
    autofix: true,
    default: "muted",
    options: [
      { id: "muted", label: "Muted tokens", rule: "Disabled controls use the native disabled attribute and a muted token look (muted surface, ink-3 text), not just opacity, and leave the tab order.", css: "Disabled controls use the native disabled attribute and a muted look from the theme's variables (secondary surface, secondary text), not just opacity, and leave the tab order." },
      { id: "opacity", label: "Opacity", rule: "Disabled controls use the native disabled attribute and 45% opacity with a not-allowed cursor." },
    ],
  },
  {
    id: "images",
    area: "Accessibility",
    title: "Images without alt text",
    problem: "<img> with no alt attribute.",
    autofix: true,
    default: "decorative",
    options: [
      { id: "decorative", label: "Mark as decorative", rule: 'Add alt="" so screen readers skip it; describe it instead when the image carries meaning.' },
      { id: "describe", label: "Describe every image (AI)", rule: "Every image gets alt text that says what it shows; Autofix leaves these to AI fix." },
    ],
  },
  {
    id: "keyboard",
    area: "Behaviour",
    title: "Keyboard behaviour",
    problem: "Radio groups and tab lists with a Tab stop per option, dialogs that do not take focus, buttons with no name. Autofix makes a radio group or tab list one Tab stop when it is written the usual way (a list of options mapped to buttons, with a picked state); AI fix does the rest, following this pattern.",
    autofix: true,
    default: "aria-patterns",
    options: [
      { id: "aria-patterns", label: "Follow the ARIA patterns", rule: "Radio groups and tab lists are one Tab stop with arrow keys moving inside (roving tabindex); use the library's OptionGroup where it fits. Dialogs move focus in on open, keep it inside, close on Escape and return focus to the trigger. Every control has an accessible name. Use native elements where they exist." },
    ],
  },
  {
    id: "consolidation",
    area: "Consolidation",
    title: "The same component written several ways",
    problem: "Hand-written buttons and copies that repeat a library component with their own styles.",
    autofix: false,
    default: "library-first",
    options: [
      { id: "library-first", label: "Library first, then a variant, then a new component", rule: "Replace a copy with the library component when one matches. If it differs only in look, add a named variant to the closest library component. Only when three or more copies share a shape the library does not have, add a new library component. Remove copies that are not used." },
      { id: "variants", label: "Prefer variants", rule: "Fold every look into variants of existing library components; add a new component only when no library component has the same role." },
    ],
  },
  {
    id: "consistency",
    area: "Theme",
    title: "Things that should look the same",
    problem: "Surfaces and uses of a component that differ from the rest of their family: a border on 3 of 10 popup cards, a Card whose border is removed on 2 pages.",
    autofix: true,
    default: "majority",
    options: [
      { id: "majority", label: "Align with the majority", rule: "Give the ones that differ the look most of their family has: add or remove the border, shadow or ring, and change nothing else." },
      { id: "keep", label: "Report only", rule: "Do not change them automatically. Decide each: align it, or keep the difference and make it a named variant." },
    ],
  },
  {
    id: "theme-alignment",
    area: "Theme",
    title: "Components that ignore the theme",
    problem: "Components built with their own colours, fonts and shapes instead of the library's parts.",
    autofix: true,
    default: "inline-only",
    options: [
      { id: "inline-only", label: "Restyle inline styles by role", rule: "Elements styled inline get the app's own classes for their role (heading, body, caption, field, action, image). Layout, classes computed in code and the outer frame are left as written." },
      { id: "off", label: "Tokens only", rule: "Only replace values with tokens; do not restyle elements by role." },
    ],
  },
]

/** The chosen option per policy (missing = default). */
export type PolicyChoices = Record<string, string>

/**
 * A theme can choose differently from the rest of the app (a dense developer panel, a kiosk mode): its choices are
 * saved as "<policy>@<theme>". The choices that apply to a component in that theme.
 */
export const forTheme = (choices: PolicyChoices, theme?: string): PolicyChoices => {
  const out: PolicyChoices = {}
  for (const [k, v] of Object.entries(choices)) if (!k.includes("@")) out[k] = v
  if (theme) for (const [k, v] of Object.entries(choices)) if (k.endsWith(`@${theme}`)) out[k.slice(0, -theme.length - 1)] = v
  return out
}

export const chosen = (choices: PolicyChoices, id: string) => {
  const p = POLICIES.find((x) => x.id === id)!
  return choices[id] && p.options.some((o) => o.id === choices[id]) ? choices[id] : p.default
}

/** The policies as instructions for Claude (AI fix, Send to repo). */
export function policyBrief(choices: PolicyChoices, styling: Styling = "tailwind"): string[] {
  return [
    "Follow this project's fix policies (chosen by the reviewer; they decide between fixes that would all be valid):",
    ...POLICIES.filter((p) => !p.only || p.only === styling).map((p) => {
      const o = p.options.find((x) => x.id === chosen(choices, p.id))!
      return `- ${p.title}: ${(styling === "css" && o.css) || o.rule}`
    }),
  ]
}

/** The policies a project with this styling uses (Tailwind-only ones are left out of others). */
export const policiesFor = (styling: Styling = "tailwind") => POLICIES.filter((p) => !p.only || p.only === styling)
