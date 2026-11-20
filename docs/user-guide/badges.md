# Badges

The **Badges** widget in the bottom-right corner of the Components canvas is this page in short: every badge, and the
two outlines a component can have (dotted yellow: not in main yet; magenta: it shows your change, not the repo's code).

Every component on the canvas shows a few short badges under its name. Hover any badge for a longer explanation; the
Checks tab of the component lists every finding behind them.

## The three checks: Broken, a11y, design

Every finding belongs to one of three groups, and each group has one badge. The number is **everything open** in the
group, the same number its heading in the panel's Checks tab says, whoever found it: Fettle's own checks, [axe-core](https://github.com/dequelabs/axe-core) (the standard accessibility
rules), or shadcn's design-system linter. Nothing is counted twice: when two of them find the same thing, one owns it.
The colour says whether any of it is an issue. The hover splits the count: issues, warnings, what only a person can judge (**to check by eye**), and what needs a
choice (**to decide**).

| Colour | Badge | Means | What to do |
|---|---|---|---|
| Red | **Broken** | The component throws an error, or its sample content did not load, so nothing else about it could be checked. | Fix the error. When every component is Broken, the project's packages are probably not installed: the canvas says so in a notice. |
| Red | **2 a11y** | Accessibility (WCAG 2.2 A and AA, and best practice), on the rendered component and in its code: contrast, tap targets, keyboard reach and Tab stops, names of buttons, links and fields, ARIA, alt text, list and heading structure, text under the minimum size. | Open Checks: Autofix, Name it or AI fix, or Settle what is not real. |
| Blue | **3 design** | Design: values off the theme (sizes, radii, colours typed by hand), raw palette colours, one-off values, inline styles, library components restyled, buttons that are none of the theme's styles, inconsistent with its family, missing states. | Usually Autofix. |
| Amber | **1 a11y** or **1 design** | Only warnings, things to check by eye, or things to decide in that group: nothing failed outright. | Look at it, then fix it or Settle it. |
| Green | **No issues** | Every check passes, or what was found was settled. | Nothing. |
| Magenta | the state | Where a fix or a decision stands (below). | What the hover says. |
| Cyan | **New** | Arrived with a commit on main; not reviewed yet. | Look at it: approve it into the library, or fix it first. |
| Red | **Removed** | You decided it should go, and main no longer has it. | Nothing. |
| Grey | **Not checked** | Nothing could be measured: it is still loading, the canvas cannot render it, or no traced flow reaches the screen it lives on. Not the same as "No issues". | Wait, or test it in the app. |

A card shows every badge that applies, side by side: its state (magenta) when it has one, then what is open, or **No
issues** once it was checked and nothing is open. For example **Changed · No issues**, **Changed · 2 a11y · 1 design**,
or **Not checked · 3 design** (what is read from the code shows even when the component could not be checked). While a
component is changed, the badges describe the change, not the original.

### In the Checks tab

Findings are listed by group, then by the kind of fix they need. Under each finding: who found it and what it is
measured against, for example **axe-core · WCAG 4.1.2 A**, **Fettle · best practice** or **shadcn lint · theme**, with
**Read more** when there is a page that explains the rule. Findings found in the code (shadcn lint) also say their
file and line, since what they name may be nothing you can click, like a focus ring.

Under the first finding of each kind, two plain lines: why it matters to the people using the app, and **To fix**,
with a way to try it yourself where there is one ("click the preview and press Tab"). The same check on the same
element counts once, even when it shows up in several sample states.

### What each group checks

- **a11y.** Fettle's own checks, in every appearance (light and dark) and at every width: text and graphics contrast,
  tap target size, keyboard reach and Tab stops, focus in dialogs, scrolling areas the keyboard can't reach, fitting
  the screen, and the minimum text size (12px unless the project sets another: `autofix.minText` in its
  `config.json`). Then axe-core's rules, once per frame: names of buttons, links and fields, ARIA attributes and
  roles, alt text, lists, headings and duplicate ids. Rules about a whole page (landmarks, a level-one heading, the
  page title and language) run on screens only, never on a component. Contrast, tap targets and keyboard reach are
  Fettle's; axe owns names. What axe cannot decide shows as **to check by eye**.
- **design.** What the code says (shadcn lint, the scan, the family check) and what the render shows: each element's
  colours, text size, corners and padding compared with the theme. A value a hair off a theme value is the theme's
  value typed by hand (an issue Autofix fixes); one further off is a warning; one the theme has nowhere near is **to
  decide**: add it to the theme, or keep it. When the theme has light and dark, a colour that stays the same in both
  while its theme value changes is hard-coded and does not follow dark mode. On Tailwind projects the linter owns raw
  colours and one-off values, because it points at the exact class.
- **One of the theme's button styles.** A library button whose style should be filled but renders bare was restyled
  where it is used: Autofix gives it its style back. A hand-written button that matches a library style is a copy (use
  the library's button); one that matches none says which style is nearest, to change it to, or Settle it.

After a fix on the canvas (Autofix, AI fix, the Edit tab), the linter checks the changed code again on its own, so the
design count follows the fix without a rescan.

### Settle

**Settle** sets a finding aside without changing the code, for one of three reasons, the same everywhere: **Not a
real problem** (the check is wrong here, or you looked and it is fine), **Intentional** (a real gap, kept on purpose:
say why) or **Filed** (tracked elsewhere: add the link). It is saved with the project, everyone sees the reason, and it
no longer counts.

## Magenta: the state

| Badge | Means |
|---|---|
| **Changed** | Changed on the canvas: a fix (Autofix, AI fix), your edits in the Edit tab, or a decision. It waits in **Send to repo**; the repo does not have it yet. |
| **Sending** | It is being written onto the branch you are sending: as it is when it only changes the component's own code (no AI), by Claude otherwise. |
| **Not sent** | The last send left it out (the reason is at the top of its panel). Send it again. |
| **Sent** | On a branch you sent. Merge its pull request; the canvas notices the merge. |
| **Merged** | Main has the fix; the canvas is rescanning. It turns green once main passes. |
| **dark → sulphur** (outlined) | A merge made on the canvas: what went → what it went into. Two values of a component (its Variants tab), or two duplicate components (**Line → Row**). Shows next to **Changed** until it is sent. |
| **To remove** | You decided it should go. Your next Send to repo removes it; once main no longer has it, it shows **Removed** (red). |

## In the Audit

The Audit uses the same words. A row's magenta **N in progress** counts the components changed on the canvas,
sent, or being re-checked after a merge.

## Frames

The canvas draws its own frames as outlines, never as cards, so nothing it adds looks like part of the app: square
corners, no shadow, no fill. A thin gray outline is a frame; a thicker outline in the selection colour is the one
selected; the brand magenta is a fix (its draft); amber is something to look at (a screen the canvas could not reach, a
preview that failed); red is a frame on top of another. What main does not have yet keeps its dotted yellow outline. A dashed outline is a frame with nothing to show: a component that was not rendered, or an end of a
flow the Map cannot show.

Inside a component's frame you see the canvas: the canvas clears the app's page colour (its `html` and `body`
background), so only what the component draws itself shows. A card shows its card; a round floating button shows
just the button. The contrast checks still measure against the app's page colour. Two exceptions keep it: screens
(on User flows and the Map, and the app's first screen), since the page colour is part of the screen, and apps whose
page is dark, whose components are made for it and could not be read on the light canvas.

**Moving frames.** Drag a component (Components) or a screen (User flows, Map) to move it: press on its title or,
when it is not selected, anywhere on it. A selected frame's preview is live, so drag it by its title. On the Map the
arrows follow the screen. A frame on top of another turns red, both of them, and says which it covers; the bar at the
bottom counts them. Moves are kept per canvas in this browser (not in the repo); *Put back* returns every frame to
where the canvas laid it out.
