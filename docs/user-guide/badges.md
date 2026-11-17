# Badges

The **Badges** widget in the bottom-right corner of the Components canvas is this page in short: every badge, and the
two outlines a component can have (dotted yellow: not in main yet; magenta: it shows your change, not the repo's code).

Every component on the canvas shows a few short badges under its name. There are six colours. Hover any badge for
a longer explanation; the Checks tab of the component lists every issue behind them.

| Colour | Badge | Means | What to do |
|---|---|---|---|
| Green | **No issues** | Every check passes, or what was found was settled. | Nothing. |
| Red | **2 a11y** | Accessibility problems in the rendered component: low contrast, small tap targets, missing names, focus, text too small, and buttons with no fill of their own (a product rule, not WCAG: the button shows whatever is behind it; settle it when it is meant to be bare). The count includes what only a person can judge ("to check by eye"); the hover says how many are which. | Open Checks; fix with Autofix or AI fix, or Settle what is not real. |
| Red | **Broken** | The component throws an error, or its sample content did not load, so nothing else about it could be checked. | Fix the error. When every component is Broken, the project's packages are probably not installed: the canvas says so in a notice. |
| Blue | **3 lint** | Its code breaks the design system's rules: one-off values like `text-[15px]`, raw palette colours, inconsistent with its family. Found by reading the code, not by rendering it. | Usually Autofix. |
| Magenta | the state | Where a fix or a decision stands (below). | What the hover says. |
| Cyan | **New** | Arrived with a commit on main; not reviewed yet. | Look at it: approve it into the library, or fix it first. |
| Red | **Removed** | You decided it should go, and main no longer has it. | Nothing. |
| Grey | **Not checked** | Nothing could be measured: it is still loading, the canvas cannot render it, or no traced flow reaches the screen it lives on. Not the same as "No issues". | Wait, or test it in the app. |

A card shows every badge that applies, side by side: its state (magenta) when it has one, then what is open (red,
blue), or **No issues** once it was checked and nothing is open. For example **Changed · No issues**, **Changed · 2 a11y ·
1 lint**, or **Not checked · 3 lint** (lint is read from the code, so it shows even when the component could not be
checked). While a component is changed, red, blue and green describe the change, not the original.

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
