# Plan 4: Inspector 2.0

**Outcome.** One **Inspect** mode for any live frame on the project canvas: component specimens, fix frames,
and Flows and Map screens. Pointing at an element shows:
- its box model;
- distances to other elements;
- its typography, colours and radius, **named by the repo's own tokens and scales** (or flagged as
  off-system);
- the component chain with live props;
- its accessibility checks.

From there you can copy the element's classes or CSS, open its source, or start a manual edit. The idea comes
from @cabralorenzo's "Inspector Interactive Component". **I haven't viewed that video.** The scope is
inferred from its title and from Figma's dev-mode inspector, so check it against the video before building.

**Scope.** `src/preview/main.tsx` (new mode and overlay), a new `src/preview/measure.ts`, `src/preview/owners.ts`
(props), `src/project/types.ts` (messages), a new `src/project/inspect-card.tsx`, toolbar toggles on
Components, Flows and Map, and docs.
**Out of scope:** the playground's `A11yInspector` (`src/canvas/a11y-inspector.tsx`), which stays as it is
(see D9); and writing edits to source directly (edits still go through Manual fix → AI fix → Apply).

## What exists (inspected)

The preview (`src/preview/main.tsx`) has two pointer modes today:
- **inspect / pick** (lines 199-245): used by Manual fix in fix frames only. It outlines the hovered element.
  On click it posts `picked` (selector, label, ten computed properties, contrast).
- **locate** (lines 247-283): used on Flows. Hovering shows a tag with the component name. Click or
  double-click posts `located` (the component chain from `owners.ts` `trail()`).

Other building blocks:
- `src/lib/a11y.ts` `inspect(el)` returns the full accessibility report: contrast against the composited
  background, target size, name and focusability.
- `src/preview/owners.ts` reads React fibers (`_debugOwner`, `memoizedProps`), so props are reachable in dev
  builds.
- The repo's own system is known:
  - `scan.tokens` (53 CSS variables for Aspra);
  - `config.autofix.typeScale` (13 sizes), `radius` (6), `grid` (4) and `minText` (12);
  - the role recipes.
- Manual edits are `{ selector, label, styles }` (`src/project/manual.ts`), applied through the `manual`
  message in fix frames only.

**Not established by inspection:**
- Whether `memoizedProps` survives every component Aspra uses (memo, forwardRef). `nameOf()` already handles
  `render` and `type`, so it probably does.
- How the referenced video behaves.

## Acceptance criteria

| ID | Criterion | Basis |
|---|---|---|
| IN-1 | With Inspect on, hovering an element in any project frame draws its margin, border, padding and content boxes in distinct tints, with its size label (W × H) | Figma / DevTools inspect |
| IN-2 | After clicking to select an element, holding Alt and hovering another one draws the gaps between them, in px. A gap that isn't a multiple of `config.autofix.grid` is marked off-grid | `grid: 4` in Aspra's config |
| IN-3 | The card shows typography: family, size, weight, line height and letter spacing. The size is tagged **on scale** or **off scale** (with the nearest step). Text under `minText` is marked | `typeScale`, `minText` |
| IN-4 | Text, background and border colours show the **token name** when they resolve to one, read from the frame's live CSS variables so theme switches are reflected. Otherwise they show "off-system", with the nearest token and its distance | `scan.tokens`; manifest themes |
| IN-5 | Radius shows on-scale or off-scale against `config.autofix.radius` | config |
| IN-6 | The card shows the component chain, innermost first, each with file:line and its props. Props are serialized safely: primitives shown, functions as `ƒ`, elements as `<Name>`, depth ≤ 2, strings ≤ 60 chars | `owners.ts` |
| IN-7 | The card includes the existing a11y checks for the element (contrast, target, name, focus) | `lib/a11y.ts` `inspect()` |
| IN-8 | Actions: **Copy classes** (the element's `className`), **Copy CSS** (the shown properties), **Open source** (the innermost repo component, via the same open path as `located`) | — |
| IN-9 | **Edit** on a fix frame starts a Manual edit for that element, as picking does today. On Flows and Map screens it is disabled, with the `autofixBlocked` reason | `review-model.ts:411` |
| IN-10 | `I` toggles Inspect. `Esc` leaves it. `↑` / `↓` move the selection to the parent or first child. While Inspect is on, the app doesn't react to the pointer, matching locate mode | `main.tsx:276-281` |
| IN-11 | Pick (Manual fix) and locate (Flows) still work as before | No regressions |

## Design

- **`measure.ts`:** pure functions over plain data, so they can be unit-tested without layout:
  - `boxes(rect, computed)`
  - `gap(a: Rect, b: Rect)`
  - `onScale(value, scale)`
  - `nearestToken(rgba, tokens: Array<{ name; rgba }>)`, using distance in OKLab
  - `serializeProps(props, depth)`

  A thin DOM layer in the preview reads rects, computed styles and the token values
  (`getComputedStyle(document.documentElement).getPropertyValue("--<name>")` for each `scan.tokens` name,
  re-read on each `theme` message).
- **Messages:**
  - `ToPreview` gains `{ type: "measure"; on: boolean; system: { tokens: string[]; typeScale; radius; grid; minText } }`.
  - `FromPreview` gains `{ type: "inspected"; report: InspectReport }`.
- **Overlay:** drawn inside the iframe in a fixed layer marked `data-canvas-overlay`, so it scales with the
  frame. The a11y scan ignores it.
- **Card:** rendered in canvas chrome next to the frame (`inspect-card.tsx`), like the playground's card,
  using shadcn `Card`, `Badge` and `Tooltip`.
- **Modes:** keep `inspecting` (pick) and `locating` as they are. The new mode is separate, and switching it
  on switches the other two off. Merging all three into one mode is a follow-up once IN-11 is proven.

## Slices

### 4a. Measurement core
- **Areas:** `src/preview/measure.ts`, `owners.ts` (`propsOf(fiber)`), unit tests.
- **Prerequisite:** T0.
- **End condition:** all pure functions are covered.
- **Tests (unit):** box arithmetic; gap for overlapping, adjacent and nested rects; on/off scale with float
  sizes (13.5); a token match exact and near, including alpha; props serialization with cycles, functions,
  React elements and long strings.

### 4b. Overlay, card and keys
- **Areas:** `preview/main.tsx`, `types.ts`, `inspect-card.tsx`, toolbars in `project-toolbar.tsx` and
  `flows-canvas.tsx` (and `map-canvas.tsx` if Plan 1 has landed).
- **End condition:** IN-1 to IN-7, IN-10 and IN-11 hold on an Aspra specimen and on a Flows screen.
- **Tests:** **manual on the dev server.** Check against DevTools' computed values:
  - two elements for sizes and gaps;
  - one token colour, then again after a theme switch;
  - one off-system colour;
  - props for a `Button` with a `variant`.

  Re-run Manual fix pick and Flows locate (IN-11).

### 4c. Actions
- **Areas:** `inspect-card.tsx`, `fix-step.tsx` (start a Manual edit from a selector), the clipboard.
- **End condition:** IN-8 and IN-9.
- **Tests:** unit tests for the Copy CSS formatter. Manual check: copied classes paste correctly into a
  scratch file; Edit opens Manual fix with the element preselected; Edit is disabled with its reason on
  Flows.

## Risks

| ID | Risk | Assumption that makes it safe | Check that could disprove it |
|---|---|---|---|
| R1 | Overlay boxes are wrong under the canvas's zoom transform | The overlay lives inside the iframe and uses the iframe's own coordinates | 4b manual check at zoom 0.3 and 1.5 |
| R2 | Token matching mislabels similar colours | Exact match first; "near" always shows the distance; the threshold is tuned on Aspra | 4a tests, plus a manual check on two close tokens (`chalk` / `chalk-2`) |
| R3 | Reading props crashes on exotic values | Serialization is defensive and guarded by try/catch per prop | 4a cycle and getter tests |
| R4 | The feature doesn't match what the reference shows | Unknown | View the video and adjust the criteria before 4b |

## Decision

**D9:** project canvas only (recommended), or also replace the playground's `A11yInspector`. The playground
inspects real DOM, not iframes, so reusing the overlay there is extra work.

## Docs

Add an "Inspect" section to `docs/project-canvas.md`: what the card shows, the keys, and how token and scale
matching works.

## Readiness

Pending **D0** and **D9**, and a look at the reference video (R4). Otherwise ready to implement.
