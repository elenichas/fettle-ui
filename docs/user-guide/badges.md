# Badges

Every component on the canvas shows a few short badges under its name. There are five colours. Hover any badge for
a longer explanation; the Checks tab of the component lists every issue behind them.

| Colour | Badge | Means | What to do |
|---|---|---|---|
| Green | **No issues** | Every check passes, or what was found was settled. | Nothing. |
| Red | **2 a11y** | Accessibility problems in the rendered component: low contrast, small tap targets, missing names, focus, text too small, and buttons with no fill of their own (a product rule, not WCAG: the button shows whatever is behind it; settle it when it is meant to be bare). The count includes what only a person can judge ("to check by eye"); the hover says how many are which. | Open Checks; fix with Autofix or AI fix, or Settle what is not real. |
| Red | **Broken** | The component throws an error, or its sample content did not load, so nothing else about it could be checked. | Fix the error. When every component is Broken, the project's packages are probably not installed: the canvas says so in a notice. |
| Blue | **3 lint** | Its code breaks the design system's rules: one-off values like `text-[15px]`, raw palette colours, inconsistent with its family. Found by reading the code, not by rendering it. | Usually Autofix. |
| Purple | the state | Where a fix or a decision stands (below). | What the hover says. |
| Grey | **Not checked** | Nothing could be measured: it is still loading, the canvas cannot render it, or no traced flow reaches the screen it lives on. Not the same as "No issues". | Wait, or test it in the app. |

A card shows every badge that applies, side by side: its state (purple) when it has one, then what is open (red,
blue), or **No issues** once it was checked and nothing is open. For example **Approved · No issues**, **Draft · 2 a11y ·
1 lint**, or **Not checked · 3 lint** (lint is read from the code, so it shows even when the component could not be
checked). While a fix is drafted, red, blue and green describe the fix, not the original.

## Purple: the state

| Badge | Means |
|---|---|
| **New** | Arrived with a commit on main; not reviewed yet. |
| **Proposal** | Drawn on the canvas from existing parts; no code in the repo yet. |
| **Draft** | A fix is drafted on the canvas (Autofix, AI fix or your edits in the Edit tab) and not approved. The repo is unchanged. |
| **Approved** | You approved the fix; the repo does not have it yet. Apply it (Actions, step 2). |
| **Applying** | The fix is being written on a branch of the repo: as it is when it only changes the component's own code (no AI), by Claude otherwise. |
| **Apply failed** | The last attempt to change the repo did not finish. |
| **In branch** | Committed on a local branch. Push it and merge it; the canvas notices the merge. |
| **Merged** | Main has the fix; the canvas is rescanning. It turns green once main passes. |
| **Merge** / **Variant** | You decided it should be merged into, or kept as a variant of, another component. Shows next to where its fix stands (**Approved · Variant**). |
| **To remove** / **Removed** | You decided it should go; Removed once main no longer has it. |
| **Dropped** | A proposal you decided not to build. |
| **Flagged** | Sent back to its author. |

## In the Audit

The Audit uses the same words. A row's purple **N in progress** counts the components where a fix is drafted,
approved or on its way to the repo.

## Frames

The canvas draws its own frames as outlines, never as cards, so nothing it adds looks like part of the app: square
corners, no shadow, no fill. A dark gray outline is a frame; blue is the one selected; magenta is a fix (its draft); yellow
is something to look at (a screen the canvas could not reach, a preview that failed, a decision the repo has not
caught up with); red is a frame on top of another. A dashed outline is a frame with nothing to show: a component that was not rendered, or an end of a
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
