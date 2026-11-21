/**
 * What Autofix does about a kind of problem, in one plain sentence with an example, as the project's policies say
 * (policies.ts). For the Audit's rows; the policies' own rules are the detail behind "Change policy".
 */
type Choice = (policy: string) => string

export function plainFix(type: string | undefined, c: Choice): string | null {
  switch (type) {
    case "lint-arbitrary":
      return c("type-size") === "keep" && c("shape") === "keep"
        ? "Leaves one-off sizes as they are (your policy says keep them); only text under 12px is raised to 12px."
        : "Replaces one-off values written in brackets, like text-[15px], with the closest size of the design system, like text-base, so every component uses the same set of sizes."
    case "type":
      return c("type-size") === "keep"
        ? "Raises text smaller than 12px to 12px; other sizes stay as they are."
        : "Changes text sizes that are not in the type scale to the nearest one (15px → 16px), and raises anything under 12px to 12px."
    case "lint-colours":
      return "Replaces palette colours like bg-blue-500 with the theme's colour names for that job, like bg-primary, so a theme change reaches them."
    case "lint-inline":
      return c("theme-alignment") === "off"
        ? "Swaps hard-coded values inside style={{…}} for the theme's own tokens."
        : "Replaces style={{…}} on headings, text, fields and buttons with the classes the app already uses for them, so they follow the theme."
    case "theme-drift":
      return "Writes each value typed by hand as the theme's own class, everywhere in the app at once, on one branch: the same value by its name (text-[14px] → text-sm) always, the nearest step when your policy says snap, exactly halfway between two steps the larger, a colour only when it is the theme's."
    case "tokens":
      return "Swaps hard-coded colours, corner radii and spacing for the theme's own values (#1a1a1a → text-ink, 5px → rounded-sm)."
    case "contrast":
      return c("text-contrast") === "darken-surface"
        ? "Keeps the text colour and makes the background behind it darker or lighter until the text is easy to read."
        : c("text-contrast") === "strongest-token"
          ? "Changes faint text to the theme's strongest text colour on that background, so it is easy to read."
          : "Changes faint text to the closest theme text colour that is easy to read on its background, keeping the look as near as it can."
    case "target":
      return c("touch-target") === "hit-area"
        ? "Keeps buttons the size they look and makes the area you can tap at least 44px, so they are easy to hit."
        : c("touch-target") === "wcag"
          ? "Makes buttons and links at least 24px each way (the WCAG minimum), so they can be hit reliably."
          : "Makes small buttons and links at least 44px tall and wide, so they are easy to tap."
    case "media":
      return c("images") === "describe" ? "Leaves image descriptions to AI fix: each image gets alt text that says what it shows." : 'Gives images without a description alt="" (decorative, skipped by screen readers).'
    case "clickable":
      return "Turns clickable boxes into real buttons, so a keyboard can reach them and a screen reader says they can be pressed."
    case "scroll":
      return "Lets keyboard users reach scrolling areas (they can be focused and scrolled with the arrow keys)."
    case "consistency":
      return "Gives the few components that look different from their family the look most of them have (adds or removes the border, shadow or ring)."
    default:
      return null
  }
}
