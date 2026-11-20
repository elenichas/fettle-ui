/**
 * Accessibility rules: WCAG and best practice, checked on the rendered component (Fettle's own checks in
 * src/lib/a11y.ts and axe-core's, src/preview/axe.ts) or read from its code (the scan).
 *
 * Who owns what, so nothing is counted twice:
 * - Fettle owns contrast, target size and keyboard/focus: axe's matching rules are dropped (ownedBy).
 * - axe owns accessible names (buttons, links, fields, ARIA names): Fettle's own name check is retired from the
 *   counts while axe runs, and the scan's "image without alt text" gives way to axe's image-alt on the same entry.
 */
import type { FindingFixBy, FindingRef, FindingRule } from "../finding"

const wcag = (criterion: string, level: "A" | "AA" | "AAA" = "AA") => ({ kind: "wcag" as const, criterion, level })
const BEST = { kind: "best-practice" as const }
const understanding = (slug: string) => `https://www.w3.org/WAI/WCAG22/Understanding/${slug}.html`
const axeHelp = (id: string) => `https://dequeuniversity.com/rules/axe/4.10/${id}`

const fettle = (id: string, label: string, ref: FindingRef, fixBy: FindingFixBy, helpUrl?: string, ownedBy?: string): FindingRule => ({ id: `fettle/${id}`, group: "a11y", source: "fettle", label, ref, fixBy, ...(helpUrl ? { helpUrl } : {}), ...(ownedBy ? { ownedBy } : {}) })
const axe = (id: string, label: string, ref: FindingRef, fixBy: FindingFixBy, ownedBy?: string): FindingRule => ({ id: `axe/${id}`, group: "a11y", source: "axe", label, ref, fixBy, helpUrl: axeHelp(id), ...(ownedBy ? { ownedBy } : {}) })

/** Fettle's own checks on the rendered component (src/lib/a11y.ts › inspect, structure) and on the screen (fitsTheScreen). */
const FETTLE: FindingRule[] = [
  fettle("contrast", "Text contrast", wcag("1.4.3"), "autofix", understanding("contrast-minimum")),
  fettle("nontext", "Graphic contrast", wcag("1.4.11"), "hand", understanding("non-text-contrast")),
  fettle("target", "Target size", wcag("2.5.8"), "autofix", understanding("target-size-minimum")),
  fettle("keyboard", "Keyboard", wcag("2.1.1", "A"), "ai", understanding("keyboard")),
  fettle("roving", "One Tab stop per group", wcag("2.1.1", "A"), "ai", understanding("keyboard")),
  fettle("scroll-focus", "Scrolling area the keyboard can't reach", wcag("2.1.1", "A"), "autofix", understanding("keyboard")),
  fettle("dialog-focus", "Focus moves into the dialog", wcag("2.4.3", "A"), "ai", understanding("focus-order")),
  fettle("aria-children", "Tab list structure", wcag("1.3.1", "A"), "ai", understanding("info-and-relationships")),
  // retired from the counts while axe runs: axe owns names (button-name, link-name, label…)
  fettle("name", "Accessible name", wcag("4.1.2", "A"), "autofix", understanding("name-role-value"), "axe/button-name"),
  // the product's minimum text size (12px unless the project says otherwise): WCAG sets none
  fettle("font", "Minimum text size", BEST, "autofix"),
  fettle("reflow", "Fits the screen", wcag("1.4.10"), "ai", understanding("reflow")),
  // read from the code by the scan (scripts/scan-project.mjs)
  fettle("small-text", "Text under the minimum size", BEST, "autofix", undefined, "fettle/font"),
  fettle("clickable-div", "Clickable div or span", wcag("2.1.1", "A"), "autofix", understanding("keyboard")),
  fettle("img-alt", "Image without alt text", wcag("1.1.1", "A"), "autofix", understanding("non-text-content"), "axe/image-alt"),
]

/**
 * axe-core's rules that run on components and screens (WCAG 2.2 A/AA and best practice). Names route to the Name it
 * fix; tabindex, duplicate ids and ARIA attributes to Autofix (server/autofix/axe-attrs.ts); the rest to AI fix.
 */
const AXE: FindingRule[] = [
  // names: axe's, mapped onto the "Name it" fix
  axe("button-name", "Button has no name", wcag("4.1.2", "A"), "autofix"),
  axe("link-name", "Link has no name", wcag("2.4.4", "A"), "autofix"),
  axe("input-button-name", "Input button has no name", wcag("4.1.2", "A"), "autofix"),
  axe("aria-command-name", "Control has no name", wcag("4.1.2", "A"), "autofix"),
  axe("aria-toggle-field-name", "Switch or checkbox has no name", wcag("4.1.2", "A"), "autofix"),
  axe("aria-input-field-name", "Field has no name", wcag("4.1.2", "A"), "autofix"),
  axe("label", "Field has no label", wcag("4.1.2", "A"), "ai"),
  axe("select-name", "Select has no label", wcag("4.1.2", "A"), "ai"),
  axe("frame-title", "Frame has no title", wcag("4.1.2", "A"), "ai"),
  axe("svg-img-alt", "Image (svg) has no text", wcag("1.1.1", "A"), "ai"),
  axe("role-img-alt", "Image has no text", wcag("1.1.1", "A"), "ai"),
  axe("image-alt", "Image without alt text", wcag("1.1.1", "A"), "ai"),
  axe("input-image-alt", "Image button without alt text", wcag("1.1.1", "A"), "ai"),
  axe("object-alt", "Object without text", wcag("1.1.1", "A"), "ai"),
  axe("image-redundant-alt", "Alt text repeats the text around it", BEST, "ai"),
  axe("area-alt", "Image map area without alt text", wcag("2.4.4", "A"), "ai"),
  // ARIA validity: mechanical ones Autofix removes
  axe("aria-valid-attr", "Unknown ARIA attribute", wcag("4.1.2", "A"), "autofix"),
  axe("aria-valid-attr-value", "Invalid ARIA attribute value", wcag("4.1.2", "A"), "autofix"),
  axe("aria-allowed-attr", "ARIA attribute not allowed here", wcag("4.1.2", "A"), "autofix"),
  axe("aria-prohibited-attr", "ARIA attribute not allowed here", wcag("4.1.2", "A"), "autofix"),
  axe("aria-required-attr", "Required ARIA attribute missing", wcag("4.1.2", "A"), "ai"),
  axe("aria-roles", "Unknown ARIA role", wcag("4.1.2", "A"), "ai"),
  axe("aria-allowed-role", "ARIA role not allowed here", BEST, "ai"),
  axe("aria-hidden-focus", "Hidden content can be focused", wcag("4.1.2", "A"), "ai"),
  axe("aria-hidden-body", "The page is hidden from screen readers", wcag("4.1.2", "A"), "ai"),
  axe("aria-required-children", "ARIA role is missing its children", wcag("1.3.1", "A"), "ai"),
  axe("aria-required-parent", "ARIA role is missing its parent", wcag("1.3.1", "A"), "ai"),
  axe("aria-deprecated-role", "Deprecated ARIA role", BEST, "ai"),
  axe("aria-dialog-name", "Dialog has no name", BEST, "ai"),
  axe("aria-text", "role=text holds focusable content", BEST, "ai"),
  axe("aria-tooltip-name", "Tooltip has no name", wcag("4.1.2", "A"), "ai"),
  axe("aria-progressbar-name", "Progress bar has no name", wcag("1.1.1", "A"), "ai"),
  axe("aria-meter-name", "Meter has no name", wcag("1.1.1", "A"), "ai"),
  axe("aria-treeitem-name", "Tree item has no name", BEST, "ai"),
  axe("aria-braille-equivalent", "Braille label without a plain one", wcag("4.1.2", "A"), "ai"),
  axe("aria-conditional-attr", "ARIA attribute used the wrong way", wcag("4.1.2", "A"), "ai"),
  // structure and semantics
  axe("duplicate-id-aria", "Duplicate id used by ARIA", wcag("4.1.2", "A"), "autofix"),
  axe("duplicate-id", "Duplicate id", BEST, "autofix"),
  axe("duplicate-id-active", "Duplicate id on a control", BEST, "autofix"),
  axe("tabindex", "Positive tabindex", BEST, "autofix"),
  axe("nested-interactive", "Control inside a control", wcag("4.1.2", "A"), "ai"),
  axe("list", "List holds something other than items", wcag("1.3.1", "A"), "ai"),
  axe("listitem", "List item outside a list", wcag("1.3.1", "A"), "ai"),
  axe("definition-list", "Definition list structure", wcag("1.3.1", "A"), "ai"),
  axe("dlitem", "Definition item outside a list", wcag("1.3.1", "A"), "ai"),
  axe("heading-order", "Heading levels skip", BEST, "ai"),
  axe("empty-heading", "Empty heading", BEST, "ai"),
  axe("empty-table-header", "Empty table header", BEST, "ai"),
  axe("table-duplicate-name", "Table caption repeats its summary", BEST, "ai"),
  axe("td-headers-attr", "Table cell points at missing headers", wcag("1.3.1", "A"), "ai"),
  axe("th-has-data-cells", "Table header without cells", wcag("1.3.1", "A"), "ai"),
  axe("p-as-heading", "Bold text used as a heading", wcag("1.3.1", "A"), "ai"),
  axe("form-field-multiple-labels", "Field with several labels", BEST, "ai"),
  axe("autocomplete-valid", "Invalid autocomplete value", wcag("1.3.5"), "ai"),
  axe("avoid-inline-spacing", "Text spacing can't be changed", wcag("1.4.12"), "ai"),
  axe("blink", "Blinking content", wcag("2.2.2", "A"), "ai"),
  axe("marquee", "Moving content", wcag("2.2.2", "A"), "ai"),
  axe("no-autoplay-audio", "Audio plays by itself", wcag("1.4.2", "A"), "ai"),
  axe("video-caption", "Video without captions", wcag("1.2.2", "A"), "ai"),
  axe("server-side-image-map", "Server-side image map", wcag("2.1.1", "A"), "ai"),
  axe("scrollable-region-focusable", "Scrolling area the keyboard can't reach", wcag("2.1.1", "A"), "autofix", "fettle/scroll-focus"),
  axe("presentation-role-conflict", "Decorative element can be focused", BEST, "ai"),
  axe("summary-name", "Summary has no name", wcag("4.1.2", "A"), "ai"),
  axe("link-in-text-block", "Link only told apart by colour", wcag("1.4.1", "A"), "ai"),
  axe("identical-links-same-purpose", "Same link text, different places", wcag("2.4.9", "AAA"), "ai"),
  // Fettle owns these: their findings are dropped
  axe("color-contrast", "Text contrast", wcag("1.4.3"), "autofix", "fettle/contrast"),
  axe("color-contrast-enhanced", "Text contrast (enhanced)", wcag("1.4.6", "AAA"), "autofix", "fettle/contrast"),
  axe("target-size", "Target size", wcag("2.5.8"), "autofix", "fettle/target"),
  axe("focus-order-semantics", "Focusable element without a role", BEST, "ai", "fettle/keyboard"),
  // page-level: on screens only (src/preview/axe.ts › PAGE_RULES)
  axe("region", "Content outside a landmark", BEST, "ai"),
  axe("landmark-one-main", "No main landmark", BEST, "ai"),
  axe("landmark-unique", "Landmarks with the same name", BEST, "ai"),
  axe("landmark-no-duplicate-banner", "More than one banner", BEST, "ai"),
  axe("landmark-no-duplicate-contentinfo", "More than one footer landmark", BEST, "ai"),
  axe("landmark-no-duplicate-main", "More than one main landmark", BEST, "ai"),
  axe("landmark-banner-is-top-level", "Banner inside another landmark", BEST, "ai"),
  axe("landmark-main-is-top-level", "Main inside another landmark", BEST, "ai"),
  axe("landmark-contentinfo-is-top-level", "Footer inside another landmark", BEST, "ai"),
  axe("landmark-complementary-is-top-level", "Aside inside another landmark", BEST, "ai"),
  axe("page-has-heading-one", "No level-one heading", BEST, "ai"),
  axe("document-title", "Page has no title", wcag("2.4.2", "A"), "ai"),
  axe("html-has-lang", "Page has no language", wcag("3.1.1", "A"), "ai"),
  axe("html-lang-valid", "Page language is not valid", wcag("3.1.1", "A"), "ai"),
  axe("valid-lang", "Language is not valid", wcag("3.1.2"), "ai"),
  axe("bypass", "No way to skip repeated content", wcag("2.4.1", "A"), "ai"),
  axe("meta-viewport", "Zooming is turned off", wcag("1.4.4"), "ai"),
  axe("meta-viewport-large", "Zooming is limited", BEST, "ai"),
  axe("meta-refresh", "Page refreshes by itself", wcag("2.2.1", "A"), "ai"),
  axe("skip-link", "Skip link goes nowhere", BEST, "ai"),
]

/** What breaks a component outright: it throws. Nothing else about it can be checked. */
const BROKEN: FindingRule[] = [
  { id: "fettle/renders", group: "broken", source: "fettle", label: "Doesn't render", ref: BEST, fixBy: "ai" },
]

/** Every accessibility rule, and what breaks a component (group broken). */
export const A11Y_RULES: FindingRule[] = [...BROKEN, ...FETTLE, ...AXE]
