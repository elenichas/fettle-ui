# Consolidation and promotion: measured, not guessed

**Date:** 15 November 2026 · **Branch:** `improve/consolidation-2026-11-15` (on top of `improve/toward-9-2026-11-15`) · **Follows:** [toward 9](../toward-9/REPORT.md)

## Rating

**Consolidate and promote: 7.5 out of 10**, up from 6.5. **The app overall: about 8.4**, up from 8.3.

The gain is that the canvas now knows what replacing something changes, because it draws both and measures them. That made suggestions trustworthy and let simple replacements be written without AI. It stops short of 8 because it only measures buttons whose own classes carry their look, which was none of the 21 in the second React repo.

## What I changed my mind about

You said I could. Three decisions differ from what I proposed.

| Proposed | Decided | Why |
|---|---|---|
| Replace only when the two measure identical | Replace whenever you choose to, having been told what changes | I measured all 12 suggested replacements in Arden House. **None was identical**, including the 7 the scan had called "exact". A rule that waits for identical would apply to nothing. The edit is the same either way; what matters is that the decision is informed. |
| Go beyond buttons (links, inputs, cards) | Not done | The measurement only works where an element's own classes carry its look. On landytech every hand-written element is styled by a rule around it. Widening the scanner before solving that would produce more unmeasurable rows. |
| Move a promoted component by patch | Kept with AI, added guidance | Moving code between files means carrying imports, types and helpers. A wrong move breaks the build. The guidance (where it is used, where to put it, name clashes) was the cheap, safe part. |

## What was built

**1. Measurement.** For each hand-written button, the preview draws it beside every variant of every library button and compares what the browser computed: size, padding, corners, fill, text colour, border, type, shadow.

- The panel shows one line per button: the closest library variant and what choosing it changes, or "nothing in the library is close".
- The comparison weighs how large a difference is. My first version matched a round avatar to a large pill button because both were the same colour; it now treats a quarter-larger button as another shape.
- Suggestions come from the measurement when something is close, and from the scan otherwise.

**2. Replacement by edit, with no AI.** A plain button with no states in code is replaced by renaming the tag, adding the props and the import. Classes that say where it sits (`shrink-0`, margins, position) are kept; the ones that gave it its look are dropped. Anything else goes to Claude as before, and the panel says which.

**3. Promotion that closes its loop.** The Promote step shows where the component is used, suggests the nearest library file, and warns on a name clash. Once the move is merged, the component is placed on the library page by itself.

**4. A number to move.** The Overview has a Library card: the share of buttons that come from the library, hand-written groups, duplicates, and a folder nothing imports with a "remove on a branch" action.

**5. Sounder suggestions underneath.** (From the previous round, and what made this one possible.) Only components whose outermost element is a button count as buttons.

## How it was tested

| Test | Result |
|---|---|
| Measure every hand-written button in Arden House (25 of 27 can be measured) | 2 have a close library match, 5 a near one, 18 are their own look |
| Replace one button by edit, from the panel | `<button className="flex h-12 shrink-0 … bg-obsidian …">` became `<Button size="md" variant="dark" className="shrink-0">`. TypeScript and ESLint pass. No AI. |
| Merge that replacement with the earlier promotion | Combined, pushed, merged. Hand-written buttons went from 28 to 27. StatusPill is on the library page. |
| Remove the "unused" kit folder (57 files) | The repo's TypeScript check **failed** on the branch: `hooks/use-toast.ts`, outside the scanned folders, imports it. The canvas said "do not merge it". I then fixed the scan to look across the whole repo, and it no longer calls that folder unused. |
| Promotion guidance | TimelineItem: "used 3 times in 1 file", nearest library file suggested first |
| landytech (shadcn, `cva`) | Library buttons and their variants are read correctly. All 21 hand-written buttons are reported as "cannot be measured out of place". |
| Logic | 14 new unit tests. 193 pass in total, with typecheck and the production build. |

**AI use.** One Claude call, by mistake: my test script pressed Apply on a button that has states in code, which correctly goes to Claude. It ran in the sandbox, passed the repo's checks, and I discarded the branch.

## What the measurement says about Arden House

This is worth reading as a finding about the app, not only about the tool.

- **73% of buttons come from the library**; 27 are written by hand.
- Of the 25 that can be measured, **18 are not near anything in the library**. They are not drift from `Button`: they are list rows, tabs and chips the library has no component for.
- So the honest consolidation for this app is mostly "make these a few new library components", not "replace them with Button". The panel now says that per row instead of suggesting `<Button>` for all of them.

## Limits

- **Buttons styled from their surroundings cannot be measured.** A button with no classes of its own, styled by `.toolbar button`, would be drawn bare out of place. The canvas says so. Fixing it means measuring the button where it lives in a running screen, which is the next real step.
- **Buttons only.** Links, inputs and cards are not grouped.
- **Resting state only.** Hover, focus and disabled looks are not compared.
- **No re-check after the edit.** The repo's checks run; the canvas does not render the branch and measure again.
- **States, new variants and removals still need AI.** 4 of Arden House's 7 pill buttons have states in code.
- **Duplicates are still decided by eye**: the two are compared on the canvas, not measured.
- **Icon buttons are measured with a letter in place of the icon**, so their width is approximate.

## What would take consolidation to 9

1. **Measure in place.** Find the button in a running screen and compare it there. This covers context-styled buttons and makes the proof exact rather than rebuilt.
2. **"Make these a component" without AI.** When several buttons measure the same as each other and unlike the library, generate the new variant from their shared classes.
3. **States as props.** Read `on ? "a" : "b"` as a prop when the library component has a matching pair of variants.
4. **Measure duplicates** the same way, so "these two are the same" is a fact.
