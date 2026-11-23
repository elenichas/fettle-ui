# Fix spec

<!-- Generated from specs/fixes.json by `npm run specs:docs`. Do not edit by hand: change the JSON and run it again. -->

Every kind of problem Fettle finds, and what it can do about each: who finds it, what it is measured against, why it
matters, the recommended fix, the actions offered and when, the policy that decides between valid fixes, how it shows
in the app, and the code that carries it out. People read this page; agents read the same data as JSON:
`specs/fixes.json` in the repo, or `GET /__canvas/specs` from a running canvas (with each rule's tool, label and
measure added from the registry).

How a finding is typed: the issue types below are tried in order; the first whose *recognised by* holds takes it. A
finding none takes goes to *Other notes*. The type's first action is the button its group shows in Checks; when a
dry run shows Autofix's rules would change nothing for it, the action marked *instead* is offered.

`npm run specs:check` checks this spec against its schema and the code, and lists what it found (the last section).

## Actions

| Action | Who | AI | Button | What it is |
|---|---|---|---|---|
| **Autofix** `autofix` | rules | no | Autofix | Rules carry out a written policy. Instant, predictable, every change listed. On one finding only the rules of its type's policies run; Autofix all runs every rule. Offered only when a dry run shows the rules would change something; otherwise the type's fallback action is offered instead. |
| **Ask the agent** `agent` | agent | yes | Ask the agent… | The fix changes how code behaves, or needs a choice the rules cannot make. The design agent (on the person's own Claude) sees the component, its findings, the theme, the policies and this spec, proposes before it changes anything, and every change it makes is a version that can be undone. It never sends to the repo and never runs commands. Wherever the rules cannot act, or a kind has no Autofix, the agent is offered. |
| **Edit** `edit` | person | no | Edit | One visual property to change (a colour, a size, a corner): quicker by hand in the Edit tab than by asking Claude. Where a type goes when the rules have nothing to change for it. What a class can say is written into the code at once; the rest stays a visual edit until Send to repo. |
| **Name it** `name` | person | no | Name it | A control with no accessible name. A person says what it does, and the rules write that as its label. No AI. |
| **Check by eye** `check-by-eye` | person | no | Check by eye | Only a person can tell (text over a photo the scan can only estimate). Autofix may still help (scrims): when its rules act, the button runs them first. |
| **Consolidate** `consolidate` | person | yes | Consolidate | Copies of library components and duplicates: decided as a plan (use the library's, make a variant, a new shared component, keep, remove), applied as one change. Using the shared component is done by rule; a new component or a variant is written by Claude when sent. |
| **By hand** `by-hand` | person | no | By hand | Fixed by a person outside the canvas's tools: the flows file, the repo. Shown on the Journeys canvas as “Fixed by hand”. |
| **Settle** `settle` | person | no | Settle: nothing can fix it automatically | Set a finding aside: kept on purpose, not a real problem, or filed elsewhere. Offered on every finding, beside whatever fixes it. A kind nothing can fix would have Settle as its only button; every kind in this spec has a fix, at least the agent. |

**Autofix** is carried out by:

- `autofixCode` in server/autofix/code/index.ts, run by server/api/routes/fixes.ts (policies `text-contrast`, `translucent-text`, `glass-surface`, `photo-text`, `scroll-region`, `touch-target`, `type-size`, `colour-tokens`, `shape`, `disabled-state`, `images`, `keyboard`): Tailwind/JSX projects: walks the component's tags and applies the element rules (server/autofix/code: brand colours, type and radius scales, classes, accessibility, surfaces) and makes a radio group or tab list one Tab stop (server/autofix/roving.ts).
- `autofixCssInJs` in server/autofix/css-in-js.ts, run by server/api/routes/fixes.ts (policies `colour-tokens`): CSS-in-JS projects: only the rule that is safe there, hard-coded colours to the theme's constants.
- `autofixCss` in server/autofix/css.ts, run by server/api/routes/fixes.ts (policies `colour-tokens`, `scroll-region`, `text-contrast`, `touch-target`, `type-size`): Plain CSS projects: the component's own CSS rules, within its theme.
- `autofixMarkup` in server/autofix/css.ts, run by server/api/routes/fixes.ts (policies `scroll-region`): Plain CSS projects: the markup the component's rules make scroll gets a focusable region.
- `restyleByRole` in server/autofix/restyle.ts, run by server/api/routes/fixes.ts (policies `theme-alignment`): Inline-styled headings, text, fields and buttons get the app's own classes for their role (when the project has recipes).
- `alignToFamilies` in server/autofix/consistency.ts, run by server/api/routes/fixes.ts (policies `consistency`): Class lists that differ from their family get what most of the family has.
- `lintSwaps` in server/autofix/lint-swaps.ts, run by server/api/routes/fixes.ts (policies `colour-tokens`, `type-size`, `shape`): The design-system linter's replacements: the same value by its theme name always; the nearest step when the policy says snap; greys to the token for the same job.
- `growTargets` in server/autofix/touch-targets.ts, run by server/api/routes/fixes.ts (policies `touch-target`): Controls the live check measured as too small grow to the policy's size.
- `alignButtonCorners` in server/autofix/button-corners.ts, run by server/api/routes/fixes.ts (policies `shape`): Hand-written buttons the Theme counts as off the library's corners get the library button's corners.
- `restoreButtonVariants` in server/autofix/button-variant.ts, run by server/api/routes/fixes.ts (policies `theme-alignment`): Library buttons a caller restyled bare get their variant's fill back.
- `fixAxeAttrs` in server/autofix/axe-attrs.ts, run by server/api/routes/fixes.ts (policies `keyboard`): What axe-core found that one attribute fixes: a positive tabindex to 0, a duplicate id gets a suffix, an unknown or invalid ARIA attribute is removed.
- `planThemeAlign` in src/project/fixes/theme-align.ts, run by src/project/panel/theme-align-panel.tsx (policies `type-size`, `shape`, `colour-tokens`): The Theme entry: each value typed by hand becomes the theme's own class everywhere in the app at once (class swaps, server/ops.ts).
- `addWayBack` in server/autofix/journeys.ts, run by server/api/routes/journeys.ts: A sheet, modal or page with no way back gets a Close or Back control (the library's button when there is one).
- `addConfirm` in server/autofix/journeys.ts, run by server/api/routes/journeys.ts: A destructive action gets a confirmation step (the library's alert dialog when there is one).
- `renameLabel` in server/autofix/journeys.ts, run by server/api/routes/journeys.ts: The same action named differently on different screens gets the name most screens use.

**Ask the agent** is carried out by:

- `POST /__canvas/autofix`, run by server/api/routes/fixes.ts: Headless Claude Code writes a draft of the component, given its findings and the policies (server/prompts.ts autofixPrompt).

**Edit** is carried out by:

- `bakeEdits` in server/autofix/edit-classes.ts, run by server/api/routes/fixes.ts: The Edit tab's changes written into the component's code as classes, by rule (POST /__canvas/bake-edits).

**Name it** is carried out by:

- `nameControl` in server/autofix/name-control.ts, run by server/api/routes/fixes.ts: Writes the given name as the control's aria-label (POST /__canvas/autofix-code with a name); nothing else runs with it.

**Consolidate** is carried out by:

- `consolidationBrief` in src/project/fixes/consolidate.ts, run by src/project/model/decisions.ts: The consolidation plan, as instructions sent with the decisions (Send to repo).

## Issue types

| Issue type | Group | Subtype | Action | Recommended | Rules |
|---|---|---|---|---|---|
| [Off the theme](#theme-drift) `theme-drift` | Design | `off-the-theme` | Autofix, else Ask the agent | Snap to the type scale | 4 |
| [Inconsistent with its family](#consistency) `consistency` | Design | `family-consistency` | Autofix, else Ask the agent | Align with the majority | 1 |
| [Raw palette colours](#lint-colours) `lint-colours` | Design | `raw-palette-colour` | Autofix, else Ask the agent | Nearest token for its role | 1 |
| [Arbitrary values](#lint-arbitrary) `lint-arbitrary` | Design | `arbitrary-value` | Autofix, else Ask the agent | Snap to the type scale | 1 |
| [Inline styles](#lint-inline) `lint-inline` | Design | `inline-style` | Autofix, else Ask the agent | Restyle inline styles by role | 1 |
| [Colours the theme doesn't have](#lint-unknown) `lint-unknown` | Design | `unknown-colour-class` | Ask the agent | Use one of the theme's colours for the job, or declare the new colour in the theme first. | 1 |
| [Library components restyled](#lint-restyle) `lint-restyle` | Design | `library-restyled` | Ask the agent | Library first, then a variant, then a new component | 1 |
| [The theme's button styles](#button-style) `button-style` | Design | `button-style` | Autofix, else Ask the agent | Put its variant back | 2 |
| [Values typed by hand](#theme-value) `theme-value` | Design | `value-typed-by-hand` | Autofix, else Ask the agent | Nearest token for its role | 1 |
| [Values off the theme](#theme-value-near) `theme-value-near` | Design | `value-off-the-theme` | Ask the agent | Use the nearest theme value if that is what was meant; otherwise add it to the theme, or keep it and settle it. | 3 |
| [Text or icons over photos](#photo) `photo` | Accessibility | `text-over-photo` | Check by eye, else Ask the agent | White text on a stronger scrim | 1 |
| [Contrast](#contrast) `contrast` | Accessibility | `text-contrast` | Autofix, else Ask the agent | Nearest passing text token | 4 |
| [Touch targets](#target) `target` | Accessibility | `touch-target` | Autofix, else Ask the agent | Grow the control to 44px | 2 |
| [Type sizes](#type) `type` | Accessibility | `text-size` | Autofix, else Ask the agent | Snap to the type scale | 3 |
| [Theme scope](#theme) `theme` | Design | `theme-scope` | Ask the agent | Move it inside the element that sets its theme, or use this theme's tokens. | 3 |
| [Colours, radii and spacing off the theme](#tokens) `tokens` | Design | `off-theme-values` | Autofix, else Ask the agent | Nearest token for its role | 4 |
| [Images without alt text](#media) `media` | Accessibility | `image-alt` | Autofix, else Ask the agent | Mark as decorative | 5 |
| [Clickable divs](#clickable) `clickable` | Accessibility | `clickable-div` | Autofix, else Ask the agent | Make it a real button | 1 |
| [Wider than the screen](#fits) `fits` | Accessibility | `reflow` | Ask the agent | Let it wrap or shrink at narrow widths instead of keeping a fixed width. | 1 |
| [Scrolling areas](#scroll) `scroll` | Accessibility | `scroll-region` | Autofix, else Ask the agent | Make it a focusable region | 2 |
| [Tab order, ids and ARIA attributes](#axe-attrs) `axe-attrs` | Accessibility | `aria-attribute` | Autofix, else Ask the agent | Follow the ARIA patterns | 8 |
| [Controls without a name](#names) `names` | Accessibility | `accessible-name` | Name it | Say what the control does; it is written as its label. | 7 |
| [One Tab stop per group](#roving) `roving` | Accessibility | `roving-tab-stop` | Autofix, else Ask the agent | Follow the ARIA patterns | 1 |
| [Keyboard and names](#keyboard) `keyboard` | Accessibility | `keyboard` | Ask the agent | Follow the ARIA patterns | 15 |
| [Missing states](#states) `states` | Design | `missing-state` | Ask the agent | Muted tokens | 1 |
| [Structure and labels](#axe) `axe` | Accessibility | `structure-and-labels` | Ask the agent | Follow the ARIA patterns | 55 |
| [Duplicates](#duplicates) `duplicates` | Design | `duplicate-component` | Consolidate | Library first, then a variant, then a new component | 2 |
| [No way back](#journey-way-back) `journey-way-back` | Logic | `no-way-back` | Autofix, else Ask the agent | Add a Close or Back control. | 2 |
| [No confirmation](#journey-confirm) `journey-confirm` | Logic | `no-confirmation` | Autofix, else Ask the agent | Ask before the destructive action happens. | 1 |
| [Inconsistent labels](#journey-labels) `journey-labels` | Logic | `inconsistent-label` | Autofix, else Ask the agent | Use the name most screens use. | 2 |
| [Journey problems that need judgment](#journey-judgment) `journey-judgment` | Logic | `journey-judgment` | Ask the agent | Change how the screens behave, given the whole flow in order. | 11 |
| [Flows that need a person](#journey-by-hand) `journey-by-hand` | Logic | `journey-structure` | By hand | Fix the flow | 2 |
| [Where agents got stuck](#study) `study` | Logic | `agents-stuck` | By hand | Watch the run, then make the way forward, the result or the label clearer. | 4 |
| [Other notes](#other) `other` | any | `other` | Ask the agent | Ask the agent | 5 |

<a id="theme-drift"></a>

### Off the theme

`theme-drift` · Design · subtype `off-the-theme` · usually an issue

Where the code departs from the theme (scripts/theme.mjs), on the Theme entry: aligned across the whole app by rules, as the policies say; what the rules cannot decide is left for a person.

**Recommended:** Autofix: Snap to the type scale (policy `type-size`, its default; the project may choose another option)

**Actions:**

- **Autofix**: On the Theme entry: Align runs across the whole app. Policies: `type-size`, `shape`, `colour-tokens`. Carried out by `planThemeAlign` (src/project/fixes/theme-align.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Off the theme” in the Design section (counted in the card's “N design” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under type-size, shape, colour-tokens. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/theme-type-sizes`, `fettle/theme-radii`, `fettle/theme-button-corners`).
- **Pointing at a finding** marks, in red on the canvas: each element with the value typed by hand, or the button the finding names.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- Writes each value typed by hand as the theme's own class, everywhere in the app at once, on one branch: the same value by its name (text-[14px] → text-sm) always, the nearest step when your policy says snap, exactly halfway between two steps the larger, a colour only when it is the theme's.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/theme-type-sizes` Text sizes off the type scale | Fettle | theme | Text sizes picked by hand drift from the type scale, so the app's text stops looking like one system. | Use the theme's sizes. Autofix moves each to the nearest one. |
| `fettle/theme-radii` Corner radii off the radius scale | Fettle | theme | Corners picked by hand drift from the theme, so similar things look slightly different. | Use the theme's radius scale. Autofix moves each to the nearest one. |
| `fettle/theme-colours` Colours outside the theme | Fettle | theme | Colours outside the theme don't change with it (dark mode, a rebrand) and drift from the palette. | Use the theme's colour tokens, or add the colour to the theme if it is new. |
| `fettle/theme-button-corners` Buttons with other corners than the library's | Fettle | theme | Buttons with other corners than the library's look like they come from another app. | Use the library button's corners. Autofix does this. |

**Recognised by:** check `/^theme-/`

**Looks like:**

- `Text sizes off the type scale` (fettle/theme-type-sizes, warn)
- `Corner radii off the theme's radius scale` (fettle/theme-radii, warn)
- `Colours outside the theme` (fettle/theme-colours, warn)
- `Buttons with other corners than the library's` (fettle/theme-button-corners, warn)

<a id="consistency"></a>

### Inconsistent with its family

`consistency` · Design · subtype `family-consistency` · usually an issue

The consistency check (scripts/consistency.mjs): a family member that differs from the rest.

**Recommended:** Autofix: Align with the majority (policy `consistency`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `consistency`. Carried out by `alignToFamilies` (server/autofix/consistency.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Inconsistent with its family” in the Design section (counted in the card's “N design” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under consistency. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/consistency`).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- Gives the few components that look different from their family the look most of them have (adds or removes the border, shadow or ring).

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/consistency` Inconsistent with its family | Fettle | best practice | One member of a family looks different from the rest (a border, a shadow), so the set looks unfinished. | Make it match the others. Autofix gives it what most of the family has. |

**Recognised by:** check `/^consistency-/`

**Looks like:**

- `Consistency: Card uses: this one has no border for its border; 10 of 12 have its own border.` (fettle/consistency, warn)

<a id="lint-colours"></a>

### Raw palette colours

`lint-colours` · Design · subtype `raw-palette-colour` · usually an issue

shadcn's design-system linter (src/project/model/lint.ts), typed by its rule, not by its wording.

**Recommended:** Autofix: Nearest token for its role (policy `colour-tokens`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `colour-tokens`. Carried out by `lintSwaps` (server/autofix/lint-swaps.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Raw palette colours” in the Design section (counted in the card's “N design” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under colour-tokens. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`shadcn-lint/no-raw-colors`).
- **Pointing at a finding** marks, in red on the canvas: the elements with the class the linter quotes.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- Replaces palette colours like bg-blue-500 with the theme's colour names for that job, like bg-primary, so a theme change reaches them.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `shadcn-lint/no-raw-colors` Raw palette colours | shadcn lint | [theme](https://ui.shadcn.com/docs) | A raw palette colour doesn't follow the theme, so it stays the same in dark mode or after a rebrand. | Use the theme's token for the job (for example text-muted-foreground). Autofix picks the nearest. |

**Recognised by:** check `/^lint-no-raw-colors$/`

**Looks like:**

- `Lint: "bg-blue-500" hardcodes a color. Use the nearest theme token: bg-primary.` (shadcn-lint/no-raw-colors, issue)

<a id="lint-arbitrary"></a>

### Arbitrary values

`lint-arbitrary` · Design · subtype `arbitrary-value` · usually an issue

shadcn's design-system linter: a value typed in brackets (text-[15px], p-[13px]) instead of a step of the theme's scales.

**Recommended:** Autofix: Snap to the type scale (policy `type-size`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `shape`, `type-size`. Carried out by `lintSwaps` (server/autofix/lint-swaps.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Arbitrary values” in the Design section (counted in the card's “N design” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under shape, type-size. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`shadcn-lint/no-arbitrary-values`).
- **Pointing at a finding** marks, in red on the canvas: the elements with the class the linter quotes.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- When `type-size` is `keep` and `shape` is `keep`: Leaves one-off sizes as they are (your policy says keep them); only text under 12px is raised to 12px.
- Otherwise: Replaces one-off values written in brackets, like text-[15px], with the closest size of the design system, like text-base, so every component uses the same set of sizes.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `shadcn-lint/no-arbitrary-values` Arbitrary values | shadcn lint | [theme](https://ui.shadcn.com/docs) | Values typed in brackets (text-[15px], p-[13px]) skip the theme's scales, so spacing and sizes drift. | Use the nearest value on the scale. Autofix moves it. |

**Recognised by:** check `/^lint-no-arbitrary-values$/`

**Looks like:**

- `Lint: "text-[15px]" hardcodes an off-token value. Use a theme token or scale value instead.` (shadcn-lint/no-arbitrary-values, warn)

<a id="lint-inline"></a>

### Inline styles

`lint-inline` · Design · subtype `inline-style` · usually an issue

shadcn's design-system linter: style={{…}} on an element, which the theme cannot reach.

**Recommended:** Autofix: Restyle inline styles by role (policy `theme-alignment`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `theme-alignment`. Carried out by `restyleByRole` (server/autofix/restyle.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.

**How it shows in the app:**

- **Checks:** a group headed “Inline styles” in the Design section (counted in the card's “N design” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under theme-alignment. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: the element with the most inline styles setting the property the linter names.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- When `theme-alignment` is `off`: Swaps hard-coded values inside style={{…}} for the theme's own tokens.
- Otherwise: Replaces style={{…}} on headings, text, fields and buttons with the classes the app already uses for them, so they follow the theme.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `shadcn-lint/no-inline-styles` Inline styles | shadcn lint | [theme](https://ui.shadcn.com/docs) | Inline styles skip the theme entirely and can't be changed in one place. | Move them to theme classes. |

**Recognised by:** check `/^lint-no-inline-styles$/`

**Looks like:**

- `Lint: Inline style sets padding. Style through classes; use CSS custom properties for dynamic values.` (shadcn-lint/no-inline-styles, warn)

<a id="lint-unknown"></a>

### Colours the theme doesn't have

`lint-unknown` · Design · subtype `unknown-colour-class` · usually an issue

A class naming a colour the theme does not declare (often on a state you cannot click: focus, hover): the code has to change, to one of the theme's colours, or the theme gains the colour; Claude picks the right one for the job.

**Recommended:** Ask the agent: Use one of the theme's colours for the job, or declare the new colour in the theme first.

**Actions:**

- **Ask the agent**: Always: the right colour depends on what the class is for. Policies: `colour-tokens`.

**How it shows in the app:**

- **Checks:** a group headed “Colours the theme doesn't have” in the Design section (counted in the card's “N design” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Ask the agent…”** (AI: the design agent): Always: the right colour depends on what the class is for. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: the elements with the class the linter quotes.
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `shadcn-lint/no-unknown-classes` Unknown classes | shadcn lint | [theme](https://ui.shadcn.com/docs) | The class names a colour or value the theme doesn't declare, so it does nothing, or something unexpected. | Use one of the theme's colours (the message lists them), or declare the new one in the theme first. It may sit on a state you can't click, like a focus ring: the file and line say where. |

**Recognised by:** check `/^lint-no-unknown-classes$/`

**Looks like:**

- `Lint: "toaster" is not a class this project's Tailwind knows, so no CSS is generated for it.` (shadcn-lint/no-unknown-classes, issue)

<a id="lint-restyle"></a>

### Library components restyled

`lint-restyle` · Design · subtype `library-restyled` · usually a warning

shadcn's design-system linter: classes on a library component that its contract does not allow (its colour, its corners), so it stops looking like the library's.

**Recommended:** Ask the agent: Library first, then a variant, then a new component (policy `consolidation`, its default; the project may choose another option)

**Actions:**

- **Ask the agent**: Always: a variant or a change of component is a choice. Policies: `consolidation`.

**How it shows in the app:**

- **Checks:** a group headed “Library components restyled” in the Design section (counted in the card's “N design” badge); each finding counts as a warning (amber unless the card has an issue; the badge's hover splits it).
- **Button “Ask the agent…”** (AI: the design agent): Always: a variant or a change of component is a choice. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: the elements with the class the linter quotes.
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `shadcn-lint/no-restyle` Library component restyled | shadcn lint | [theme](https://ui.shadcn.com/docs) | A library component restyled by hand stops matching the rest of the app, and future library updates miss it. | Use one of the component's variants, or add a variant to the library. |

**Recognised by:** check `/^lint-no-restyle$/`

**Looks like:**

- `Lint: "bg-input" is not allowed on <Separator>: <Separator> owns its color.` (shadcn-lint/no-restyle, warn)

<a id="button-style"></a>

### The theme's button styles

`button-style` · Design · subtype `button-style` · usually an issue

One of the theme's button styles (src/preview/button-style.ts): a library button restyled bare gets its variant back by rule; a hand-written one that matches no variant is changed to the nearest by hand, or settled.

**Recommended:** Autofix: Put its variant back (a library button restyled bare); a hand-written one becomes the nearest of the library's button variants, or is settled. (as the `theme-alignment` policy says)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `theme-alignment`. Carried out by `restoreButtonVariants` (server/autofix/button-variant.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “The theme's button styles” in the Design section (counted in the card's “N design” badge); each finding counts as an issue or to check by eye (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under theme-alignment. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/button-restyled`).
- **Pointing at a finding** marks, in red on the canvas: the control (button, link, field…) whose text or label starts with the name the finding quotes.
- **Audit:** a row per component with the button “Autofix”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/button-restyled` Library button restyled | Fettle | theme | A library button restyled to look bare loses its fill, so it reads as text and is easy to miss. | Put its variant back. Autofix does this. |
| `fettle/button-style` Not one of the theme's button styles (gives way to `fettle/theme-button-corners`) | Fettle | theme | A button that matches none of the theme's button styles looks like it belongs to another app. | Use the nearest of the library's button variants, or settle it if it is meant to look this way. |

**Recognised by:** text `/^Accessibility: Button style /`

**Looks like:**

- `Accessibility: Button style Book renders without its fill on button “Book”` (fettle/button-restyled, issue)
- `Accessibility: Button style matches none of the theme's on button “Go”` (fettle/button-style, warn)

<a id="theme-value"></a>

### Values typed by hand

`theme-value` · Design · subtype `value-typed-by-hand` · usually to check by eye

The render check against the theme (src/preview/theme-check.ts): a value a hair off a token is the token typed by hand (the rules write the token).

**Recommended:** Autofix: Nearest token for its role (policy `colour-tokens`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `colour-tokens`, `type-size`, `shape`. Carried out by `autofixCode` (server/autofix/code/index.ts), `lintSwaps` (server/autofix/lint-swaps.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Values typed by hand” in the Design section (counted in the card's “N design” badge); each finding counts as to check by eye (amber unless the card has an issue; the badge's hover splits it).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under colour-tokens, type-size, shape. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/render-token`).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/render-token` Value typed by hand: the theme has it | Fettle | theme | The value is the theme's own, typed by hand, so it won't change when the theme does. | Use the theme's token. Autofix writes it. |

**Recognised by:** text `/^Accessibility: Theme value .* is almost /`

**Looks like:**

- `Accessibility: Theme value #1a1a1a is almost ink on text` (fettle/render-token, warn)

<a id="theme-value-near"></a>

### Values off the theme

`theme-value-near` · Design · subtype `value-off-the-theme` · usually to check by eye

The render check against the theme: a value further off a token, or none close, needs a choice.

**Recommended:** Ask the agent: Use the nearest theme value if that is what was meant; otherwise add it to the theme, or keep it and settle it.

**Actions:**

- **Ask the agent**: Always: which theme value was meant is a choice. Policies: `theme-alignment`, `colour-tokens`.

**How it shows in the app:**

- **Checks:** a group headed “Values off the theme” in the Design section (counted in the card's “N design” badge); each finding counts as to check by eye (amber unless the card has an issue; the badge's hover splits it).
- **Button “Ask the agent…”** (AI: the design agent): Always: which theme value was meant is a choice. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/render-near` Value near a theme value | Fettle | theme | The value is close to a theme value but not on it, so it looks almost, but not quite, the same. | Use the nearest theme value if that is what was meant, or keep it and settle it. |
| `fettle/render-off` Value the theme does not have | Fettle | theme | The value is nowhere near the theme, so it can't follow it. | Decide: add it to the theme, or use a theme value instead. |
| `fettle/render-dark` Hard-coded: does not follow dark mode | Fettle | theme | A colour that stays the same in light and dark mode is hard-coded: in one of them it will look wrong. | Use the theme's token, which changes with the mode. |

**Recognised by:** text `/^Accessibility: Theme value /`

**Looks like:**

- `Accessibility: Theme value 15px is near text-base on text` (fettle/render-near, warn)
- `Accessibility: Theme value 13px has no theme value close on text` (fettle/render-off, warn)
- `Accessibility: Theme value #ffffff does not follow dark mode on text` (fettle/render-dark, warn)

<a id="photo"></a>

### Text or icons over photos

`photo` · Accessibility · subtype `text-over-photo` · usually to check by eye

Only a person can tell: the scan can only estimate contrast over a photo.

**Recommended:** Check by eye: White text on a stronger scrim (policy `photo-text`, its default; the project may choose another option)

**Actions:**

- **Check by eye**: Always; when the dry run shows the rules would strengthen a scrim, the button runs Autofix first. Policies: `photo-text`. Carried out by `autofixCode` (server/autofix/code/index.ts).
- **Ask the agent** instead, when the rules cannot act: No scrim the rules can strengthen: the agent is asked to make the text darker, what is behind it lighter, or add a scrim.
- **Edit** instead, when the rules cannot act: A second option: change the colours yourself in Edit, where contrast is checked as you go.

**How it shows in the app:**

- **Checks:** a group headed “Text or icons over photos” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as to check by eye (amber unless the card has an issue; the badge's hover splits it).
- **Button “Check by eye”** (a person, no AI): Always. When a dry run shows the rules would strengthen a scrim under photo-text, it runs Autofix first. Over a photo the scan can only estimate. Autofix strengthens scrims; then look and settle it.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): No scrim the rules can strengthen: the agent is asked to make the text darker, what is behind it lighter, or add a scrim. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option: change the colours yourself in Edit, where contrast is checked as you go. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** none written: its findings show their rule's label and source only.
- **Pointing at a finding** marks, in red on the canvas: the control (button, link, field…) whose text or label starts with the name the finding quotes.
- **Audit:** a row per component with the button “Check by eye”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/contrast` Text contrast | Fettle | [WCAG 1.4.3 AA](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) | Text this faint against its background is hard or impossible to read for many people, and for everyone in bright light. | Make the text darker or its background lighter (or the reverse on a dark surface) until it reaches 4.5:1, or 3:1 for large text. Autofix moves it to the nearest theme colour that passes. |

**Recognised by:** level `warn` and text `/^Accessibility: /` and text `/contrast/i`

**Looks like:**

- `Accessibility: Text contrast about 3.4:1 over a photo on heading “Arden House”` (fettle/contrast, warn)

<a id="contrast"></a>

### Contrast

`contrast` · Accessibility · subtype `text-contrast` · usually an issue

Text, icons or control edges too faint against what is behind them, measured on the rendered component (Fettle's own check; axe-core's is dropped for it).

**Recommended:** Autofix: Nearest passing text token (policy `text-contrast`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `text-contrast`, `translucent-text`, `glass-surface`. Carried out by `autofixCode` (server/autofix/code/index.ts), `autofixCss` (server/autofix/css.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Contrast” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under text-contrast, translucent-text, glass-surface. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/contrast`).
- **Pointing at a finding** marks, in red on the canvas: the element whose text or label starts with the name the finding quotes (the one measuring that contrast, when the words appear twice); or nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- When `text-contrast` is `darken-surface`: Keeps the text colour and makes the background behind it darker or lighter until the text is easy to read.
- When `text-contrast` is `strongest-token`: Changes faint text to the theme's strongest text colour on that background, so it is easy to read.
- Otherwise: Changes faint text to the closest theme text colour that is easy to read on its background, keeping the look as near as it can.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/contrast` Text contrast | Fettle | [WCAG 1.4.3 AA](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) | Text this faint against its background is hard or impossible to read for many people, and for everyone in bright light. | Make the text darker or its background lighter (or the reverse on a dark surface) until it reaches 4.5:1, or 3:1 for large text. Autofix moves it to the nearest theme colour that passes. |
| `fettle/nontext` Graphic contrast | Fettle | [WCAG 1.4.11 AA](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) | Icons and the edges of controls this faint are hard to see, so people miss that something is there or can be pressed. | Give the icon or the control's border a colour with at least 3:1 against what is behind it. |
| `axe/color-contrast` Text contrast (gives way to `fettle/contrast`) | axe-core | [WCAG 1.4.3 AA](https://dequeuniversity.com/rules/axe/4.10/color-contrast) | Text this faint against its background is hard to read for many people. | Make the text darker or the background lighter until it reaches 4.5:1. |
| `axe/color-contrast-enhanced` Text contrast (enhanced) (gives way to `fettle/contrast`) | axe-core | [WCAG 1.4.6 AAA](https://dequeuniversity.com/rules/axe/4.10/color-contrast-enhanced) | For people with low vision, text below 7:1 can still be hard to read. | A stronger contrast helps; this is a recommendation beyond the AA level. |

**Recognised by:** text `/contrast/i`

**Looks like:**

- `Accessibility: Text contrast 3.1:1 on text “Total”` (fettle/contrast, issue)
- `Accessibility: Graphic contrast 1.8:1 on graphic` (fettle/nontext, issue)

<a id="target"></a>

### Touch targets

`target` · Accessibility · subtype `touch-target` · usually an issue

Buttons and links too small to hit reliably, measured on the rendered component.

**Recommended:** Autofix: Grow the control to 44px (policy `touch-target`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `touch-target`. Carried out by `autofixCode` (server/autofix/code/index.ts), `growTargets` (server/autofix/touch-targets.ts), `autofixCss` (server/autofix/css.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Touch targets” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under touch-target. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/target`).
- **Pointing at a finding** marks, in red on the canvas: the control (button, link, field…) whose text or label starts with the name the finding quotes.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- When `touch-target` is `hit-area`: Keeps buttons the size they look and makes the area you can tap at least 44px, so they are easy to hit.
- When `touch-target` is `wcag`: Makes buttons and links at least 24px each way (the WCAG minimum), so they can be hit reliably.
- Otherwise: Makes small buttons and links at least 44px tall and wide, so they are easy to tap.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/target` Target size | Fettle | [WCAG 2.5.8 AA](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) | Controls this small are hard to hit with a finger, and easy to miss or press the wrong one. | Make it at least 24 by 24 pixels (44 is better on touch screens), or leave more space around it. Autofix grows it. |
| `axe/target-size` Target size (gives way to `fettle/target`) | axe-core | [WCAG 2.5.8 AA](https://dequeuniversity.com/rules/axe/4.10/target-size) | Controls this small are hard to hit with a finger. | Make it at least 24 by 24 pixels, or leave more space around it. |

**Recognised by:** text `/target size|touch target|44px|are \d+px, under|\d+px tall/i`

**Looks like:**

- `Accessibility: Target size 32×32px on button “Close”` (fettle/target, issue)

<a id="type"></a>

### Type sizes

`type` · Accessibility · subtype `text-size` · usually a warning

Text too small to read, or sizes off the type scale: measured on the rendered component (under the minimum) and read from the code (sizes the scale does not have).

**Recommended:** Autofix: Snap to the type scale (policy `type-size`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `type-size`. Carried out by `autofixCode` (server/autofix/code/index.ts), `lintSwaps` (server/autofix/lint-swaps.ts), `autofixCss` (server/autofix/css.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Type sizes” in the Accessibility section (counted in the card's “N a11y” badge), or the Design section (counted in the card's “N design” badge); each finding counts as a warning or an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under type-size. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/font`, `fettle/small-text`, `fettle/off-scale-type`).
- **Pointing at a finding** marks, in red on the canvas: the element whose text or label starts with the name the finding quotes; or nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- When `type-size` is `keep`: Raises text smaller than 12px to 12px; other sizes stay as they are.
- Otherwise: Changes text sizes that are not in the type scale to the nearest one (15px → 16px), and raises anything under 12px to 12px.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/font` Minimum text size | Fettle | best practice | Text this small is hard to read for many people, especially on phones. | Use at least the project's minimum text size (12px unless the project sets another). Autofix moves it to the nearest size on the type scale. |
| `fettle/small-text` Text under the minimum size (gives way to `fettle/font`) | Fettle | best practice | Text this small is hard to read for many people, especially on phones. | Use at least the project's minimum text size. Autofix moves it to the nearest size on the type scale. |
| `fettle/off-scale-type` Sizes off the type scale (gives way to `shadcn-lint/no-arbitrary-values`) | Fettle | theme | Text sizes off the scale make the app's text look uneven. | Use the theme's type scale. Autofix moves each to the nearest. |

**Recognised by:** text `/^Accessibility: Font |12px minimum|type scale|pixel sizes|text at \d/i`

**Looks like:**

- `Accessibility: Font 11px on text “per night”` (fettle/font, warn)
- `Text at 10, 11px, under the 12px minimum for readability.` (fettle/small-text, warn)
- `Adds 15px to the type scale.` (fettle/off-scale-type, warn)

<a id="theme"></a>

### Theme scope

`theme` · Design · subtype `theme-scope` · usually a warning

An app with several themes: a component that sits outside its theme's scope, or borrows another theme's colours.

**Recommended:** Ask the agent: Move it inside the element that sets its theme, or use this theme's tokens.

**Actions:**

- **Ask the agent**: Always: where it belongs is a choice. Policies: `colour-tokens`, `theme-alignment`.

**How it shows in the app:**

- **Checks:** a group headed “Theme scope” in the Design section (counted in the card's “N design” badge); each finding counts as a warning or an issue (the badge turns red or blue).
- **Button “Ask the agent…”** (AI: the design agent): Always: where it belongs is a choice. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/theme-scope` Outside its theme's scope | Fettle | theme | This component sits outside its theme's scope, so the theme's colours and fonts don't reach it. | Move it inside the element that sets the theme, or apply the theme's class to it. |
| `fettle/other-theme-colours` Another theme's colours | Fettle | theme | This component uses another theme's colours, so it looks out of place here. | Use this theme's tokens. |
| `fettle/no-tokens` Uses none of the theme's tokens | Fettle | theme | A component that uses none of the theme looks like it comes from another app, and won't change with it. | Rebuild its styles on the theme's tokens. The agent can redo it. |

**Recognised by:** text `/^Accessibility: Theme |another theme's colours|outside [^ ]+ ?(scope|so the)|theme's variables do not reach|none of the [\w ]+ theme's variables/i`

**Looks like:**

- `Accessibility: Theme outside .theme-night scope on text` (fettle/theme-scope, warn)
- `Uses another theme's colours: --night-ink` (fettle/other-theme-colours, issue)
- `Uses none of the Arden theme's variables, so a theme change does not reach it.` (fettle/no-tokens, warn)

<a id="tokens"></a>

### Colours, radii and spacing off the theme

`tokens` · Design · subtype `off-theme-values` · usually an issue

Colours, fonts, radii and spacing written by hand in the code instead of the theme's tokens, found by the scan.

**Recommended:** Autofix: Nearest token for its role (policy `colour-tokens`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `colour-tokens`, `shape`, `theme-alignment`. Carried out by `autofixCode` (server/autofix/code/index.ts), `autofixCssInJs` (server/autofix/css-in-js.ts), `autofixCss` (server/autofix/css.ts), `restyleByRole` (server/autofix/restyle.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.
- **Edit** instead, when the rules cannot act: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit.

**How it shows in the app:**

- **Checks:** a group headed “Colours, radii and spacing off the theme” in the Design section (counted in the card's “N design” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under colour-tokens, shape, theme-alignment. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Button “Edit”** (a person, no AI): Beside it, a second option: A second option when the rules cannot act: the fix is one small visual change, quicker by hand in Edit. A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- Swaps hard-coded colours, corner radii and spacing for the theme's own values (#1a1a1a → text-ink, 5px → rounded-sm).

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/hard-coded-colours` Hard-coded colours (gives way to `shadcn-lint/no-raw-colors`) | Fettle | theme | Hard-coded colours don't follow the theme or dark mode. | Use the theme's colour tokens. |
| `fettle/off-theme-colours` Colours not in the theme | Fettle | theme | Colours not in the theme drift from the palette. | Use the theme's tokens, or add the colour to the theme. |
| `fettle/inline-styles` Inline styles (gives way to `shadcn-lint/no-inline-styles`) | Fettle | theme | Inline styles skip the theme and can't be changed in one place. | Move them to theme classes. |
| `fettle/own-font` Own font | Fettle | theme | Its own font makes it look like another app. | Use the theme's font. |

**Recognised by:** text `/hard-coded|inline style|tokens?\b|radi(us|i)|own font|rgb values|rounded-|colours? not in the/i`

**Looks like:**

- `3 hard-coded colours (#1a1a1a, #fff, #c9b396) instead of brand tokens.` (fettle/hard-coded-colours, issue)
- `2 colours not in the Arden theme (#123456, #abcdef)` (fettle/off-theme-colours, warn)
- `2 inline style objects: styling the scanner and theme cannot see.` (fettle/inline-styles, warn)
- `Sets its own font (Georgia) instead of the brand fonts.` (fettle/own-font, warn)

<a id="media"></a>

### Images without alt text

`media` · Accessibility · subtype `image-alt` · usually an issue

Two kinds, so Autofix on one never does the other: alt text on images (this one), buttons for clickable boxes.

**Recommended:** Autofix: Mark as decorative (policy `images`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `images`. Carried out by `autofixCode` (server/autofix/code/index.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.

**How it shows in the app:**

- **Checks:** a group headed “Images without alt text” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under images. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- When `images` is `describe`: Leaves image descriptions to the agent: each image gets alt text that says what it shows.
- Otherwise: Gives images without a description alt="" (decorative, skipped by screen readers).

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/img-alt` Image without alt text (gives way to `axe/image-alt`) | Fettle | [WCAG 1.1.1 A](https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html) | A screen reader can't describe this image, so people who can't see it miss what it shows. | Add alt text saying what the image shows, or alt="" if it is only decoration. |
| `axe/image-alt` Image without alt text | axe-core | [WCAG 1.1.1 A](https://dequeuniversity.com/rules/axe/4.10/image-alt) | A screen reader can't describe this image, so people who can't see it miss what it shows. | Add alt text saying what the image shows, or alt="" if it is only decoration. |
| `axe/input-image-alt` Image button without alt text | axe-core | [WCAG 1.1.1 A](https://dequeuniversity.com/rules/axe/4.10/input-image-alt) | A screen reader can't say what this image button does. | Give it alt text saying what it does. |
| `axe/image-redundant-alt` Alt text repeats the text around it | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/image-redundant-alt) | A screen reader reads the same words twice: the image's alt text and the text next to it. | Make the alt text add something, or set alt="" if the text already says it. |
| `axe/area-alt` Image map area without alt text | axe-core | [WCAG 2.4.4 A](https://dequeuniversity.com/rules/axe/4.10/area-alt) | A screen reader can't say where this part of the image map goes. | Give each area alt text. |

**Recognised by:** text `/alt text/i`

**Looks like:**

- `1 image without alt text.` (fettle/img-alt, issue)

<a id="clickable"></a>

### Clickable divs

`clickable` · Accessibility · subtype `clickable-div` · usually an issue

A div or span that acts as a button: a keyboard cannot reach it and a screen reader does not say it can be pressed.

**Recommended:** Autofix: Make it a real button (or a link if it goes somewhere). (as the `touch-target` policy says)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `touch-target`. Carried out by `autofixCode` (server/autofix/code/index.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.

**How it shows in the app:**

- **Checks:** a group headed “Clickable divs” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under touch-target. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/clickable-div`).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- Turns clickable boxes into real buttons, so a keyboard can reach them and a screen reader says they can be pressed.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/clickable-div` Clickable div or span | Fettle | [WCAG 2.1.1 A](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html) | A clickable div or span can't be reached or pressed with a keyboard, and screen readers don't say it can be pressed. | Make it a button (or a link if it goes somewhere). Autofix swaps the element. |

**Recognised by:** text `/clickable div/i`

**Looks like:**

- `2 clickable divs or spans: not reachable by keyboard and not announced as buttons.` (fettle/clickable-div, issue)

<a id="fits"></a>

### Wider than the screen

`fits` · Accessibility · subtype `reflow` · usually an issue

Content wider than the screen at the width checked, so people scroll sideways or never see it.

**Recommended:** Ask the agent: Let it wrap or shrink at narrow widths instead of keeping a fixed width.

**Actions:**

- **Ask the agent**: Always: how the layout should give way is a choice.

**How it shows in the app:**

- **Checks:** a group headed “Wider than the screen” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Ask the agent…”** (AI: the design agent): Always: how the layout should give way is a choice. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/reflow` Fits the screen | Fettle | [WCAG 1.4.10 AA](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) | Content that sticks out past the screen makes people scroll sideways, and on a phone they may never see it. | Let it wrap or shrink at narrow widths instead of keeping a fixed width. |

**Recognised by:** text `/^Accessibility: Fits the screen /`

**Looks like:**

- `Accessibility: Fits the screen 420px wide at 390px on text` (fettle/reflow, issue)

<a id="scroll"></a>

### Scrolling areas

`scroll` · Accessibility · subtype `scroll-region` · usually an issue

A scrolling area the keyboard cannot reach, so its content is hidden from people who do not use a mouse.

**Recommended:** Autofix: Make it a focusable region (policy `scroll-region`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `scroll-region`. Carried out by `autofixCode` (server/autofix/code/index.ts), `autofixCss` (server/autofix/css.ts), `autofixMarkup` (server/autofix/css.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.

**How it shows in the app:**

- **Checks:** a group headed “Scrolling areas” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under scroll-region. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/scroll-focus`, `axe/scrollable-region-focusable`).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”, and “Autofix:” the plain sentence below.

**What Autofix does, in plain words** (the Audit's rows):

- Lets keyboard users reach scrolling areas (they can be focused and scrolled with the arrow keys).

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/scroll-focus` Scrolling area the keyboard can't reach | Fettle | [WCAG 2.1.1 A](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html) | A scrolling area the keyboard cannot reach hides its content from people who don't use a mouse. | Make the area focusable (tabIndex 0) and give it a name, so the arrow keys scroll it. Autofix does this. |
| `axe/scrollable-region-focusable` Scrolling area the keyboard can't reach (gives way to `fettle/scroll-focus`) | axe-core | [WCAG 2.1.1 A](https://dequeuniversity.com/rules/axe/4.10/scrollable-region-focusable) | A scrolling area the keyboard can't reach hides its content from people who don't use a mouse. | Make the area focusable (tabIndex 0) and give it a name. Autofix does this. |

**Recognised by:** text `/scrolls but can't be reached|scrollable/i`

**Looks like:**

- `Accessibility: Keyboard scrolls but can't be reached on scrolling area “Rooms”` (fettle/scroll-focus, issue)

<a id="axe-attrs"></a>

### Tab order, ids and ARIA attributes

`axe-attrs` · Accessibility · subtype `aria-attribute` · usually an issue

axe-core's rules one attribute fixes (server/autofix/axe-attrs.ts).

**Recommended:** Autofix: Follow the ARIA patterns (policy `keyboard`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The dry run shows the rules would change something under one of these policies. Policies: `keyboard`. Carried out by `fixAxeAttrs` (server/autofix/axe-attrs.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.

**How it shows in the app:**

- **Checks:** a group headed “Tab order, ids and ARIA attributes” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under keyboard. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`axe/aria-valid-attr`, `axe/aria-valid-attr-value`, `axe/aria-allowed-attr`, `axe/aria-prohibited-attr`, `axe/duplicate-id-aria`, `axe/duplicate-id`, `axe/duplicate-id-active`, `axe/tabindex`).
- **Pointing at a finding** marks, in red on the canvas: the element axe-core names (its selector in the frame); failing that, nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Autofix”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `axe/aria-valid-attr` Unknown ARIA attribute | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-valid-attr) | A misspelled or made-up ARIA attribute is ignored, so what it was meant to tell screen readers is lost. | Fix the attribute's name or remove it. Autofix removes it. |
| `axe/aria-valid-attr-value` Invalid ARIA attribute value | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-valid-attr-value) | An ARIA attribute with a wrong value tells screen readers something false, or nothing. | Use one of the values the attribute allows. Autofix removes values it can't correct. |
| `axe/aria-allowed-attr` ARIA attribute not allowed here | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-allowed-attr) | This ARIA attribute doesn't belong on this element, so screen readers may ignore it or misreport it. | Remove it, or move it to an element where it applies. Autofix removes it. |
| `axe/aria-prohibited-attr` ARIA attribute not allowed here | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-prohibited-attr) | This ARIA attribute is not allowed on this element, so screen readers ignore it. | Remove it, and say the same thing with visible text. Autofix removes it. |
| `axe/duplicate-id-aria` Duplicate id used by ARIA | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/duplicate-id-aria) | Two elements share an id that ARIA points to, so a label or description may land on the wrong one. | Give each element its own id. Autofix adds a suffix to the duplicate. |
| `axe/duplicate-id` Duplicate id | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/duplicate-id) | Two elements share an id, so anything that points to it may find the wrong one. | Give each element its own id. Autofix adds a suffix to the duplicate. |
| `axe/duplicate-id-active` Duplicate id on a control | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/duplicate-id-active) | Two controls share an id, so labels and keyboard links may reach the wrong one. | Give each control its own id. Autofix adds a suffix to the duplicate. |
| `axe/tabindex` Positive tabindex | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/tabindex) | A tabindex above 0 changes the Tab order, so keyboard users jump around the page in a surprising order. | Use tabIndex 0 (or none) and put elements in the order they should be reached. Autofix sets it to 0. |

**Recognised by:** rule `/^axe\/(tabindex|duplicate-id|aria-(valid-attr|valid-attr-value|allowed-attr|prohibited-attr)$)/`; or text `/^Accessibility: (Positive tabindex|Duplicate id|Unknown ARIA attribute|Invalid ARIA attribute value|ARIA attribute not allowed here) /`

<a id="names"></a>

### Controls without a name

`names` · Accessibility · subtype `accessible-name` · usually an issue

A control a screen reader announces with no name (just “button”), from axe-core's name rules.

**Recommended:** Name it: Say what the control does; it is written as its label.

**Actions:**

- **Name it**: Always: only a person knows what the control does. Policies: `keyboard`.
- **Ask the agent**: A second option: the agent names it from what the control does in the code.

**How it shows in the app:**

- **Checks:** a group headed “Controls without a name” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Name it”** (a person, no AI): Always: only a person knows what the control does. A screen reader announces this as just “button”. Say what it does, and that is written as its label. No AI; it can be undone.
- **Button “Ask the agent…”** (AI: the design agent): Beside it, a second option: A second option: the agent names it from what the control does in the code. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: the controls with no name.
- **Audit:** a row per component with the button “Name it”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/name` Accessible name (gives way to `axe/button-name`) | Fettle | [WCAG 4.1.2 A](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html) | A screen reader announces this control as just “button”, so people can't tell what it does. | Give it visible text, or an aria-label that says what it does. Name it writes the label for you. |
| `axe/button-name` Button has no name | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/button-name) | A screen reader announces this button as just “button”, so people can't tell what it does. | Give it visible text or an aria-label. Name it writes the label for you. |
| `axe/link-name` Link has no name | axe-core | [WCAG 2.4.4 A](https://dequeuniversity.com/rules/axe/4.10/link-name) | A screen reader announces this link with no name, so people can't tell where it goes. | Give the link text, or an aria-label saying where it goes. Name it writes the label for you. |
| `axe/input-button-name` Input button has no name | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/input-button-name) | A screen reader can't say what this input button does. | Give it a value or an aria-label. Name it writes the label for you. |
| `axe/aria-command-name` Control has no name | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-command-name) | A screen reader can't say what this control does. | Give it visible text or an aria-label. Name it writes the label for you. |
| `axe/aria-toggle-field-name` Switch or checkbox has no name | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-toggle-field-name) | A screen reader can't say what this switch or checkbox turns on or off. | Label it: visible text tied to it, or an aria-label. Name it writes the label for you. |
| `axe/aria-input-field-name` Field has no name | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-input-field-name) | A screen reader can't say what this field is for. | Label it: visible text tied to it, or an aria-label. Name it writes the label for you. |

**Recognised by:** text `/Accessible name missing/i`

**Looks like:**

- `Accessibility: Accessible name missing on button` (fettle/name, issue)

<a id="roving"></a>

### One Tab stop per group

`roving` · Accessibility · subtype `roving-tab-stop` · usually an issue

A radio group or tab list with a Tab stop per option: the rules make it one stop when it has the usual shape (server/autofix/roving.ts); when they cannot, the panel offers the agent instead.

**Recommended:** Autofix: Follow the ARIA patterns (policy `keyboard`, its default; the project may choose another option)

**Actions:**

- **Autofix**: The group is written the usual way (a list of options mapped to buttons, with a picked state). Policies: `keyboard`. Carried out by `autofixCode` (server/autofix/code/index.ts).
- **Ask the agent** instead, when the rules cannot act: The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings.

**How it shows in the app:**

- **Checks:** a group headed “One Tab stop per group” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Autofix”** (rules, no AI): When a dry run shows the rules would change something under keyboard. With several findings it reads “Autofix these N”, and each finding has its own Autofix. Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back.
- **Button “Ask the agent…”** (AI: the design agent): Instead, when the rules cannot act (the dry run shows no change, or Autofix is blocked): The dry run shows the rules have nothing to change for it (or Autofix is blocked): the agent is asked, with these findings. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below). When “Ask the agent…” is offered instead, its Autofix sentences are replaced by “Autofix's rules can't change this one as it is written: ask the agent, or change it yourself in the code.” (`fettle/roving`).
- **Pointing at a finding** marks, in red on the canvas: the radio group the finding names (or the only one).
- **Audit:** a row per component with the button “Autofix”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/roving` One Tab stop per group | Fettle | [WCAG 2.1.1 A](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html) | Keyboard users must press Tab through every option to get past the group, and a screen reader announces each one as a separate stop. | Make the group one Tab stop: Tab lands on the chosen option and the arrow keys change it. Autofix does this when the group is written the usual way. Try it: click the preview and press Tab, then the arrow keys. |

**Recognised by:** text `/^Accessibility: Keyboard \d+ Tab stops on (radio group|tab list)/`

**Looks like:**

- `Accessibility: Keyboard 3 Tab stops on radio group “Guests”` (fettle/roving, issue)

<a id="keyboard"></a>

### Keyboard and names

`keyboard` · Accessibility · subtype `keyboard` · usually an issue

What keyboard and screen reader users cannot do: reach a control, keep focus in a dialog, understand a role. It changes how the component behaves.

**Recommended:** Ask the agent: Follow the ARIA patterns (policy `keyboard`, its default; the project may choose another option)

**Actions:**

- **Ask the agent**: Always: it changes how the component behaves. Policies: `keyboard`.

**How it shows in the app:**

- **Checks:** a group headed “Keyboard and names” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Ask the agent…”** (AI: the design agent): Always: it changes how the component behaves. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: the element whose text or label starts with the name the finding quotes; or the dialog the finding names (or the only one); or the tab list the finding names (or the only one).
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/keyboard` Keyboard | Fettle | [WCAG 2.1.1 A](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html) | People who use a keyboard (or a switch, or a screen reader) cannot reach this control, so they cannot use it at all. | Use a real button or link, or make it focusable and pressable with Enter and Space. Try it: click the preview and press Tab until you reach it. |
| `fettle/dialog-focus` Focus moves into the dialog | Fettle | [WCAG 2.4.3 A](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) | When a dialog opens and the focus stays behind it, keyboard and screen reader users are left on a page they can't see. | Move the focus into the dialog when it opens, keep it there, close it on Escape and return the focus to what opened it. The library's Dialog does all of this. |
| `fettle/aria-children` Tab list structure | Fettle | [WCAG 1.3.1 A](https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html) | A tab list with other things inside confuses screen readers about how many tabs there are and which is which. | Keep only tabs inside the tab list; give any wrapping list markup role="presentation". |
| `axe/aria-required-attr` Required ARIA attribute missing | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-required-attr) | This ARIA role is missing an attribute it needs, so screen readers can't report its state. | Add the missing attribute (for example aria-checked on a checkbox role). |
| `axe/aria-roles` Unknown ARIA role | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-roles) | An unknown ARIA role is ignored, so screen readers don't know what this is. | Use a real role, or a native element that already has it. |
| `axe/aria-allowed-role` ARIA role not allowed here | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/aria-allowed-role) | This role doesn't fit this element, so screen readers get mixed signals about what it is. | Remove the role, or use an element that naturally has it. |
| `axe/aria-hidden-focus` Hidden content can be focused | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-hidden-focus) | Something hidden from screen readers can still get the keyboard focus, so people land on nothing. | Make it unfocusable (tabIndex -1) while hidden, or don't hide it. |
| `axe/aria-required-children` ARIA role is missing its children | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/aria-required-children) | This ARIA role needs certain roles inside it, and screen readers can't navigate it without them. | Put the right roles inside (for example options inside a listbox), or use the library's component. |
| `axe/aria-required-parent` ARIA role is missing its parent | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/aria-required-parent) | This ARIA role only makes sense inside a certain parent, and screen readers can't place it without one. | Wrap it in the right parent role, or use the library's component. |
| `axe/aria-deprecated-role` Deprecated ARIA role | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/aria-deprecated-role) | This ARIA role is no longer supported, so screen readers may ignore it. | Use the role that replaced it, or a native element. |
| `axe/aria-dialog-name` Dialog has no name | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/aria-dialog-name) | A screen reader can't say what this dialog is about when it opens. | Give it a title tied with aria-labelledby, or an aria-label. |
| `axe/aria-text` role=text holds focusable content | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/aria-text) | Content marked role=text can hide controls inside it from screen readers. | Remove role=text from anything that holds controls. |
| `axe/aria-conditional-attr` ARIA attribute used the wrong way | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-conditional-attr) | This ARIA attribute is used in a way its role doesn't allow, so screen readers report it wrongly. | Use it only as the role allows, or remove it. |
| `axe/presentation-role-conflict` Decorative element can be focused | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/presentation-role-conflict) | Something marked as decoration can still get focus, so it is announced with no meaning. | Remove the decoration role, or make it unfocusable. |
| `axe/focus-order-semantics` Focusable element without a role (gives way to `fettle/keyboard`) | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/focus-order-semantics) | Something you can Tab to has no role, so a screen reader can't say what it is. | Use a real button or link, or give it the right role. |

**Recognised by:** text `/Tab stops?|tab stop|Focus |dialog|\bARIA\b|Accessible name|arrow-key|radiogroup|keyboard|focus/i`

**Looks like:**

- `Accessibility: Keyboard not reachable with Tab on text “Room card”` (fettle/keyboard, issue)
- `Accessibility: Focus not in the open dialog on dialog “Book a room”` (fettle/dialog-focus, issue)
- `Accessibility: ARIA structure <li> between the list and its tabs on tab list “Stay”` (fettle/aria-children, issue)

<a id="states"></a>

### Missing states

`states` · Design · subtype `missing-state` · usually a warning

A component with no loading, disabled or error state, so people cannot tell what is happening.

**Recommended:** Ask the agent: Muted tokens (policy `disabled-state`, its default; the project may choose another option)

**Actions:**

- **Ask the agent**: Always: the state has to be written into how the component behaves. Policies: `disabled-state`.

**How it shows in the app:**

- **Checks:** a group headed “Missing states” in the Design section (counted in the card's “N design” badge); each finding counts as a warning (amber unless the card has an issue; the badge's hover splits it).
- **Button “Ask the agent…”** (AI: the design agent): Always: the state has to be written into how the component behaves. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/missing-states` Missing states | Fettle | best practice | Without a loading, disabled or error state, people can't tell what is happening or why nothing works. | Add the missing state. The agent writes it following the library's patterns. |

**Recognised by:** text `/disabled|loading|pending|state\b|states\b/i`

**Looks like:**

- `Submit button has no disabled state.` (fettle/missing-states, warn)

<a id="axe"></a>

### Structure and labels

`axe` · Accessibility · subtype `structure-and-labels` · usually an issue

The rest of what axe-core finds (labels, heading order, lists, controls inside controls) needs judgment.

**Recommended:** Ask the agent: Follow the ARIA patterns (policy `keyboard`, its default; the project may choose another option)

**Actions:**

- **Ask the agent**: Always: the right structure depends on what the content is. Policies: `keyboard`.

**How it shows in the app:**

- **Checks:** a group headed “Structure and labels” in the Accessibility section (counted in the card's “N a11y” badge); each finding counts as an issue (the badge turns red or blue).
- **Button “Ask the agent…”** (AI: the design agent): Always: the right structure depends on what the content is. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: the element axe-core names (its selector in the frame); failing that, nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `axe/label` Field has no label | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/label) | A screen reader can't say what this field is for, and clicking its text doesn't focus it. | Add a label tied to the field (htmlFor and id, or the field inside the label). A placeholder is not a label. |
| `axe/select-name` Select has no label | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/select-name) | A screen reader can't say what this select is for. | Add a label tied to it, or an aria-label. |
| `axe/frame-title` Frame has no title | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/frame-title) | A screen reader can't say what this embedded frame holds. | Give the iframe a title saying what it shows. |
| `axe/svg-img-alt` Image (svg) has no text | axe-core | [WCAG 1.1.1 A](https://dequeuniversity.com/rules/axe/4.10/svg-img-alt) | A screen reader can't describe this image. | Give the svg a title or an aria-label, or aria-hidden="true" if it is decoration. |
| `axe/role-img-alt` Image has no text | axe-core | [WCAG 1.1.1 A](https://dequeuniversity.com/rules/axe/4.10/role-img-alt) | A screen reader can't describe this image. | Give it an aria-label saying what it shows. |
| `axe/object-alt` Object without text | axe-core | [WCAG 1.1.1 A](https://dequeuniversity.com/rules/axe/4.10/object-alt) | A screen reader can't describe this embedded object. | Give it text inside, or an aria-label. |
| `axe/aria-hidden-body` The page is hidden from screen readers | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-hidden-body) | The whole page is hidden from screen readers. | Remove aria-hidden from the body. |
| `axe/aria-tooltip-name` Tooltip has no name | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-tooltip-name) | A screen reader can't read this tooltip. | Give the tooltip text. |
| `axe/aria-progressbar-name` Progress bar has no name | axe-core | [WCAG 1.1.1 A](https://dequeuniversity.com/rules/axe/4.10/aria-progressbar-name) | A screen reader can't say what this progress bar measures. | Give it an aria-label or a visible label tied to it. |
| `axe/aria-meter-name` Meter has no name | axe-core | [WCAG 1.1.1 A](https://dequeuniversity.com/rules/axe/4.10/aria-meter-name) | A screen reader can't say what this meter measures. | Give it an aria-label or a visible label tied to it. |
| `axe/aria-treeitem-name` Tree item has no name | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/aria-treeitem-name) | A screen reader can't say what this tree item is. | Give it text or an aria-label. |
| `axe/aria-braille-equivalent` Braille label without a plain one | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/aria-braille-equivalent) | A braille-only label leaves speech users with no name. | Add the plain aria-label next to the braille one. |
| `axe/nested-interactive` Control inside a control | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/nested-interactive) | A control inside another control can't be reached or announced properly: pressing one may press both. | Move the inner control out, side by side with the outer one. |
| `axe/list` List holds something other than items | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/list) | A list with other things inside confuses screen readers about how many items it has. | Put only list items (li) directly inside ul and ol. |
| `axe/listitem` List item outside a list | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/listitem) | A list item outside a list isn't announced as part of one. | Put it inside a ul or ol. |
| `axe/definition-list` Definition list structure | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/definition-list) | A definition list with other things inside confuses screen readers. | Put only dt and dd (or div groups of them) inside dl. |
| `axe/dlitem` Definition item outside a list | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/dlitem) | A dt or dd outside a dl isn't announced as part of a list. | Put it inside a dl. |
| `axe/heading-order` Heading levels skip | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/heading-order) | Skipping heading levels (h2 to h4) makes the page's outline confusing for screen reader users who jump by heading. | Use the next level down, and size the text with classes rather than by level. |
| `axe/empty-heading` Empty heading | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/empty-heading) | An empty heading is announced as a heading with nothing in it. | Give it text, or make it not a heading. |
| `axe/empty-table-header` Empty table header | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/empty-table-header) | A screen reader reads empty table headers as blank, so the column's cells have no name. | Give the header text (it can be visually hidden). |
| `axe/table-duplicate-name` Table caption repeats its summary | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/table-duplicate-name) | The table's caption and summary say the same, so it is read twice. | Make them say different things, or drop one. |
| `axe/td-headers-attr` Table cell points at missing headers | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/td-headers-attr) | Cells point at headers that don't exist, so screen readers can't say which column a value belongs to. | Point headers at real th ids, or remove the attribute. |
| `axe/th-has-data-cells` Table header without cells | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/th-has-data-cells) | A header with no cells under it confuses screen readers about the table's shape. | Remove the header, or make sure it has cells. |
| `axe/p-as-heading` Bold text used as a heading | axe-core | [WCAG 1.3.1 A](https://dequeuniversity.com/rules/axe/4.10/p-as-heading) | Bold text used as a heading isn't a heading to screen readers, so people can't jump to it. | Make it a real heading (h2, h3…). |
| `axe/form-field-multiple-labels` Field with several labels | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/form-field-multiple-labels) | A field with several labels is announced inconsistently across screen readers. | Keep one label; put extra help in aria-describedby. |
| `axe/autocomplete-valid` Invalid autocomplete value | axe-core | [WCAG 1.3.5 AA](https://dequeuniversity.com/rules/axe/4.10/autocomplete-valid) | An invalid autocomplete value stops browsers and password managers from filling the field. | Use a standard value (email, name, postal-code…) or remove it. |
| `axe/avoid-inline-spacing` Text spacing can't be changed | axe-core | [WCAG 1.4.12 AA](https://dequeuniversity.com/rules/axe/4.10/avoid-inline-spacing) | Inline text spacing with !important stops people from widening letter and line spacing to read better. | Move the spacing to a class without !important. |
| `axe/blink` Blinking content | axe-core | [WCAG 2.2.2 A](https://dequeuniversity.com/rules/axe/4.10/blink) | Blinking content is distracting and can't be stopped. | Remove the blink. |
| `axe/marquee` Moving content | axe-core | [WCAG 2.2.2 A](https://dequeuniversity.com/rules/axe/4.10/marquee) | Moving text is hard to read and can't be paused. | Show the text still. |
| `axe/no-autoplay-audio` Audio plays by itself | axe-core | [WCAG 1.4.2 A](https://dequeuniversity.com/rules/axe/4.10/no-autoplay-audio) | Sound that plays by itself drowns out screen readers. | Don't autoplay, or give it a pause control right at the start. |
| `axe/video-caption` Video without captions | axe-core | [WCAG 1.2.2 A](https://dequeuniversity.com/rules/axe/4.10/video-caption) | Without captions, people who can't hear miss what is said. | Add a captions track. |
| `axe/server-side-image-map` Server-side image map | axe-core | [WCAG 2.1.1 A](https://dequeuniversity.com/rules/axe/4.10/server-side-image-map) | A server-side image map can't be used with a keyboard. | Use separate links, or a client-side map with areas. |
| `axe/summary-name` Summary has no name | axe-core | [WCAG 4.1.2 A](https://dequeuniversity.com/rules/axe/4.10/summary-name) | A screen reader can't say what this expandable section is. | Give the summary text. |
| `axe/link-in-text-block` Link only told apart by colour | axe-core | [WCAG 1.4.1 A](https://dequeuniversity.com/rules/axe/4.10/link-in-text-block) | A link told apart only by colour is invisible to people who can't see the difference. | Underline it, or give it 3:1 contrast with the text around it plus a non-colour cue on hover and focus. |
| `axe/identical-links-same-purpose` Same link text, different places | axe-core | [WCAG 2.4.9 AAA](https://dequeuniversity.com/rules/axe/4.10/identical-links-same-purpose) | Links with the same text that go to different places confuse screen reader users, who often list links by text. | Make each link's text say where it goes. |
| `axe/region` Content outside a landmark | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/region) | Content outside any landmark is easy to miss for screen reader users who move by landmark. | Put it inside main, header, nav or footer. |
| `axe/landmark-one-main` No main landmark | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-one-main) | Without a main landmark, screen reader users can't jump straight to the page's content. | Wrap the page's main content in a main element. |
| `axe/landmark-unique` Landmarks with the same name | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-unique) | Two landmarks with the same name can't be told apart when moving by landmark. | Give each its own aria-label. |
| `axe/landmark-no-duplicate-banner` More than one banner | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-no-duplicate-banner) | More than one page header (banner) confuses landmark navigation. | Keep one page-level header; others go inside sections. |
| `axe/landmark-no-duplicate-contentinfo` More than one footer landmark | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-no-duplicate-contentinfo) | More than one page footer confuses landmark navigation. | Keep one page-level footer. |
| `axe/landmark-no-duplicate-main` More than one main landmark | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-no-duplicate-main) | More than one main landmark confuses where the content starts. | Keep one main element. |
| `axe/landmark-banner-is-top-level` Banner inside another landmark | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-banner-is-top-level) | A page header inside another landmark is hard to find. | Move the header to the top level of the page. |
| `axe/landmark-main-is-top-level` Main inside another landmark | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-main-is-top-level) | Main inside another landmark is hard to find. | Move main to the top level of the page. |
| `axe/landmark-contentinfo-is-top-level` Footer inside another landmark | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-contentinfo-is-top-level) | A page footer inside another landmark is hard to find. | Move the footer to the top level of the page. |
| `axe/landmark-complementary-is-top-level` Aside inside another landmark | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/landmark-complementary-is-top-level) | An aside inside another landmark is hard to find. | Move the aside to the top level of the page. |
| `axe/page-has-heading-one` No level-one heading | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/page-has-heading-one) | Without a level-one heading, screen reader users can't find what the page is about. | Give the page one h1 saying what it is. |
| `axe/document-title` Page has no title | axe-core | [WCAG 2.4.2 A](https://dequeuniversity.com/rules/axe/4.10/document-title) | A page without a title is announced with no name, and its browser tab is unnamed. | Set the document's title. |
| `axe/html-has-lang` Page has no language | axe-core | [WCAG 3.1.1 A](https://dequeuniversity.com/rules/axe/4.10/html-has-lang) | Without a language, screen readers may read the page with the wrong voice and pronunciation. | Set lang on the html element (for example lang="en"). |
| `axe/html-lang-valid` Page language is not valid | axe-core | [WCAG 3.1.1 A](https://dequeuniversity.com/rules/axe/4.10/html-lang-valid) | An invalid language makes screen readers guess the voice. | Use a valid language code, such as en or en-GB. |
| `axe/valid-lang` Language is not valid | axe-core | [WCAG 3.1.2 AA](https://dequeuniversity.com/rules/axe/4.10/valid-lang) | An invalid language makes screen readers guess the voice for this part. | Use a valid language code. |
| `axe/bypass` No way to skip repeated content | axe-core | [WCAG 2.4.1 A](https://dequeuniversity.com/rules/axe/4.10/bypass) | Keyboard users must Tab through the same navigation on every page. | Add a “Skip to content” link, or landmarks. |
| `axe/meta-viewport` Zooming is turned off | axe-core | [WCAG 1.4.4 AA](https://dequeuniversity.com/rules/axe/4.10/meta-viewport) | Zooming is turned off, so people who need larger text can't get it. | Remove user-scalable=no and maximum-scale from the viewport meta. |
| `axe/meta-viewport-large` Zooming is limited | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/meta-viewport-large) | Zooming is limited, so people who need much larger text can't get it. | Allow zooming to at least 500%. |
| `axe/meta-refresh` Page refreshes by itself | axe-core | [WCAG 2.2.1 A](https://dequeuniversity.com/rules/axe/4.10/meta-refresh) | A page that refreshes or moves by itself interrupts people mid-task. | Remove the automatic refresh. |
| `axe/skip-link` Skip link goes nowhere | axe-core | [best practice](https://dequeuniversity.com/rules/axe/4.10/skip-link) | A skip link that goes nowhere leaves keyboard users where they were. | Point it at an element that exists (an id on the main content). |

**Recognised by:** rule `/^axe\//`

<a id="duplicates"></a>

### Duplicates

`duplicates` · Design · subtype `duplicate-component` · usually a warning

The same component written more than once: copies of a library component, or hand-written buttons instead of the library's.

**Recommended:** Consolidate: Library first, then a variant, then a new component (policy `consolidation`, its default; the project may choose another option)

**Actions:**

- **Consolidate**: Always: decided as a plan, applied as one change. Policies: `consolidation`.
- **Ask the agent**: A second option: the agent merges the copies into the library component, following the consolidation policy.

**How it shows in the app:**

- **Checks:** a group headed “Duplicates” in the Design section (counted in the card's “N design” badge); each finding counts as a warning (amber unless the card has an issue; the badge's hover splits it).
- **Button “Consolidate”** (AI: the design agent): Always: decided as a plan, applied as one change. Copies of a library component: decide a plan, then apply it.
- **Button “Ask the agent…”** (AI: the design agent): Beside it, a second option: A second option: the agent merges the copies into the library component, following the consolidation policy. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Consolidate”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/hand-written-buttons` Hand-written buttons | Fettle | best practice | Hand-written buttons drift from the library's: different sizes, states and focus rings. | Use the library's Button with the variant that matches. |
| `fettle/duplicates` Duplicates | Fettle | best practice | Two components that do the same job drift apart, and each fix has to be made twice. | Merge them into one: keep one, or pick the best of both. |

**Recognised by:** text `/duplicate|cop(y|ies)|hand-written|written by hand|same props|merge into|surface styles/i`

**Looks like:**

- `2 buttons written by hand instead of the library's Button.` (fettle/hand-written-buttons, warn)
- `Same props as RoomCard: a copy of it.` (fettle/duplicates, warn)

<a id="journey-way-back"></a>

### No way back

`journey-way-back` · Logic · subtype `no-way-back` · usually an issue

A sheet, modal or page with nothing to go back with: people are stuck.

**Recommended:** Autofix: Add a Close or Back control.

**Actions:**

- **Autofix**: A sheet, modal or drawer, or a page reached by pressing that is not a flow start. Carried out by `addWayBack` (server/autofix/journeys.ts).
- **Ask the agent** instead, when the rules cannot act: The rule cannot add it safely; the AI fix is given the whole flow in order.

**How it shows in the app:**

- On the Journeys canvas, under each check's own name (“No way back”, “Dead end”), never on a component's badges or Checks.
- The fix it offers: “Autofix”, “Ask the agent…” instead, when the rules cannot act.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/journey-no-way-back` No way back | Fettle | journey |  |  |
| `fettle/journey-dead-end` Dead end | Fettle | journey |  |  |

**Recognised by:** rule `/^fettle\/journey-no-way-back$/`; or rule `/^fettle\/journey-dead-end$/`

**Looks like:**

- `No way back` (fettle/journey-no-way-back, warn)
- `Dead end` (fettle/journey-dead-end, warn)

<a id="journey-confirm"></a>

### No confirmation

`journey-confirm` · Logic · subtype `no-confirmation` · usually an issue

Delete, remove, sign out and the like happen at once, with nothing to confirm.

**Recommended:** Autofix: Ask before the destructive action happens.

**Actions:**

- **Autofix**: The action's button can be found in the screen's code. Carried out by `addConfirm` (server/autofix/journeys.ts).
- **Ask the agent** instead, when the rules cannot act: The rule cannot add it safely.

**How it shows in the app:**

- On the Journeys canvas, under each check's own name (“No confirmation”), never on a component's badges or Checks.
- The fix it offers: “Autofix”, “Ask the agent…” instead, when the rules cannot act.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/journey-no-confirm` No confirmation | Fettle | journey |  |  |

**Recognised by:** rule `/^fettle\/journey-no-confirm$/`

**Looks like:**

- `No confirmation` (fettle/journey-no-confirm, warn)

<a id="journey-labels"></a>

### Inconsistent labels

`journey-labels` · Logic · subtype `inconsistent-label` · usually a warning

The same action named differently on different screens, or a flow's steps named inconsistently.

**Recommended:** Autofix: Use the name most screens use.

**Actions:**

- **Autofix**: The labels are known (each as written, and the screens that have it). Carried out by `renameLabel` (server/autofix/journeys.ts).
- **Ask the agent** instead, when the rules cannot act: The rule cannot rename them safely.

**How it shows in the app:**

- On the Journeys canvas, under each check's own name (“Inconsistent labels”, “Inconsistent steps”), never on a component's badges or Checks.
- The fix it offers: “Autofix”, “Ask the agent…” instead, when the rules cannot act.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/journey-inconsistent-label` Inconsistent labels | Fettle | journey |  |  |
| `fettle/journey-inconsistent-steps` Inconsistent steps | Fettle | journey |  |  |

**Recognised by:** rule `/^fettle\/journey-inconsistent-label$/`; or rule `/^fettle\/journey-inconsistent-steps$/`

**Looks like:**

- `Inconsistent labels` (fettle/journey-inconsistent-label, warn)
- `Inconsistent steps` (fettle/journey-inconsistent-steps, warn)

<a id="journey-judgment"></a>

### Journey problems that need judgment

`journey-judgment` · Logic · subtype `journey-judgment` · usually a warning

Journey problems whose fix depends on what the screens are for: buttons that do nothing, nothing to submit, actions with two destinations, screens buried deep.

**Recommended:** Ask the agent: Change how the screens behave, given the whole flow in order.

**Actions:**

- **Ask the agent**: Always: the AI fix is given every flow through the screen, in order.

**How it shows in the app:**

- On the Journeys canvas, under each check's own name (“Does nothing”, “Can't submit”, “Same name, different place”, “One action, two places”, “Overlay on overlay”, “Buried deep”, “No way to undo”, “Missing states”, “No feedback”, “No progress”, “Friction”), never on a component's badges or Checks.
- The fix it offers: “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/journey-inert` Does nothing | Fettle | journey |  |  |
| `fettle/journey-no-submit` Can't submit | Fettle | journey |  |  |
| `fettle/journey-same-name` Same name, different place | Fettle | journey |  |  |
| `fettle/journey-ambiguous` One action, two places | Fettle | journey |  |  |
| `fettle/journey-stacked` Overlay on overlay | Fettle | journey |  |  |
| `fettle/journey-deep` Buried deep | Fettle | journey |  |  |
| `fettle/journey-no-counterpart` No way to undo | Fettle | journey |  |  |
| `fettle/journey-missing-states` Missing states | Fettle | journey |  |  |
| `fettle/journey-no-feedback` No feedback | Fettle | journey |  |  |
| `fettle/journey-no-progress` No progress | Fettle | journey |  |  |
| `fettle/journey-friction` Friction | Fettle | journey |  |  |

**Recognised by:** rule `/^fettle\/journey-inert$/`; or rule `/^fettle\/journey-no-submit$/`; or rule `/^fettle\/journey-same-name$/`; or rule `/^fettle\/journey-ambiguous$/`; or rule `/^fettle\/journey-stacked$/`; or rule `/^fettle\/journey-deep$/`; or rule `/^fettle\/journey-no-counterpart$/`; or rule `/^fettle\/journey-missing-states$/`; or rule `/^fettle\/journey-no-feedback$/`; or rule `/^fettle\/journey-no-progress$/`; or rule `/^fettle\/journey-friction$/`

**Looks like:**

- `Does nothing` (fettle/journey-inert, warn)
- `Can't submit` (fettle/journey-no-submit, warn)
- `Same name, different place` (fettle/journey-same-name, warn)
- `One action, two places` (fettle/journey-ambiguous, warn)
- `Overlay on overlay` (fettle/journey-stacked, warn)
- `Buried deep` (fettle/journey-deep, warn)
- `No way to undo` (fettle/journey-no-counterpart, warn)
- `Missing states` (fettle/journey-missing-states, warn)
- `No feedback` (fettle/journey-no-feedback, warn)
- `No progress` (fettle/journey-no-progress, warn)
- `Friction` (fettle/journey-friction, warn)

<a id="journey-by-hand"></a>

### Flows that need a person

`journey-by-hand` · Logic · subtype `journey-structure` · usually a warning

The flows themselves are wrong: an exit to a screen that does not exist, or a screen no flow reaches.

**Recommended:** By hand: Fix the flow (its exits and starts), or the screen that cannot be reached.

**Actions:**

- **By hand**: Always.

**How it shows in the app:**

- On the Journeys canvas, under each check's own name (“Exit to nowhere”, “Unreached screens”), never on a component's badges or Checks.
- The fix it offers: “By hand”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/journey-broken-exit` Exit to nowhere | Fettle | journey |  |  |
| `fettle/journey-unreached` Unreached screens | Fettle | journey |  |  |

**Recognised by:** rule `/^fettle\/journey-broken-exit$/`; or rule `/^fettle\/journey-unreached$/`

**Looks like:**

- `Exit to nowhere` (fettle/journey-broken-exit, warn)
- `Unreached screens` (fettle/journey-unreached, warn)

<a id="study"></a>

### Where agents got stuck

`study` · Logic · subtype `agents-stuck` · usually a warning

Places where two or more agents using the app got stuck, hesitated, misread or thought they were done when they were not.

**Recommended:** By hand: Watch the run, then make the way forward, the result or the label clearer.

**Actions:**

- **By hand**: Always: what to change is read from the run.

**How it shows in the app:**

- On the Studies canvas, under each check's own name (“Two or more agents could not get past this screen”, “Two or more agents thought they were done, but were not”, “Two or more agents hesitated at the same place”, “Two or more agents expected something else here”), never on a component's badges or Checks.
- The fix it offers: “By hand”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `study/dead-end` Two or more agents could not get past this screen | study | journey | Two or more agents could not get past this screen: people may get stuck here too. | Watch the run's screenshots to see where they stopped, then make the way forward clearer. |
| `study/wrong-outcome` Two or more agents thought they were done, but were not | study | journey | Agents thought they were done when they weren't: the screen may suggest success too early. | Make the result clear: a confirmation, a changed state, or a message. |
| `study/hesitation` Two or more agents hesitated at the same place | study | journey | Agents went back and forth here: the choice or the next step may be unclear. | Look at what they expected in the run, and make the labels or layout match it. |
| `study/misread` Two or more agents expected something else here | study | journey | Agents expected something else here: a label or control may say something other than what it does. | Read what they expected, and rename or move the control. |

**Recognised by:** rule `/^study\//`

**Looks like:**

- `Two or more agents could not get past this screen` (study/dead-end, warn)
- `Two or more agents thought they were done, but were not` (study/wrong-outcome, warn)
- `Two or more agents hesitated at the same place` (study/hesitation, warn)
- `Two or more agents expected something else here` (study/misread, warn)

<a id="other"></a>

### Other notes

`other` · any group · subtype `other` · usually a warning · **the fallback**: findings no other type takes

What no other issue type covers: onboarding's review notes, a component that does not render, CSS nothing uses, classes built at runtime. No rule fixes these, so the agent is asked.

**Recommended:** Ask the agent: Ask the agent: it reads the finding and the component's code, and proposes a change before making it.

**Actions:**

- **Ask the agent**: Always: no issue type covers it, so the agent is asked, with the finding.
- **Settle**: It is not a real problem, kept on purpose, or filed elsewhere.

**How it shows in the app:**

- **Checks:** a group headed “Other notes” in the Broken section (counted in the card's “Broken” badge), or the Design section (counted in the card's “N design” badge); each finding counts as an issue or a warning (the badge turns red or blue).
- **Button “Ask the agent…”** (AI: the design agent): Always: no issue type covers it, so the agent is asked, with the finding. Opens the Agent tab, where the design agent sees this component and its findings, proposes fixes and changes the code only when you agree. Every change can be undone.
- **Settle** is on every finding (kept on purpose, not a real problem, or filed elsewhere).
- **Explanation:** under the first finding of each rule, why it matters and “To fix:” (the table below).
- **Pointing at a finding** marks, in red on the canvas: nothing: the finding does not say which element.
- **Audit:** a row per component with the button “Ask the agent…”.

**Found by:**

| Rule | Tool | Measured against | Why it matters | To fix |
|---|---|---|---|---|
| `fettle/renders` Doesn't render | Fettle | best practice | The component throws an error, or its sample content is missing what it needs, so nothing else about it can be checked, and people may see a blank or broken screen. | Read the error under it and fix the code, or the sample content if that is what is missing. When every component is broken, the project's packages are probably not installed. |
| `shadcn-lint/require-static-classes` Classes built at runtime | shadcn lint | [theme](https://ui.shadcn.com/docs) | Class names built at runtime can't be checked, and Tailwind may not generate them. | Write each full class name out, and pick between them in code. |
| `fettle/no-library` Not built from the library | Fettle | best practice | Built without the component library, it repeats work and drifts from the rest of the app. | Build it from the library's components. |
| `fettle/unused-css` Leftover CSS | Fettle | best practice | Leftover CSS makes the code harder to change, and may still style things by accident. | Remove what nothing uses. |
| `fettle/review` Code review note | Fettle | best practice | A note from the code review. | Read it, then fix it or settle it. |

**Looks like:**

- `Accessibility: Renders an error on BookingCard` (fettle/renders, issue)
- `Lint: Dynamically built className on <Button> cannot be checked. Use static class strings.` (shadcn-lint/require-static-classes, warn)
- `Imports nothing from the component library.` (fettle/no-library, warn)
- `No markup in the page or its scripts has .promo: its 3 CSS rules are probably left over.` (fettle/unused-css, warn)
- `The price is computed in two places.` (fettle/review, warn)

## Fix policies

Where several fixes would be valid, the project's policy says which it uses. Chosen on the Specs canvas; saved per project.

<a id="policy-text-contrast"></a>

### Text that fails contrast

`text-contrast` · Accessibility · Autofix carries it out, the agent and Send to repo follow it

Text under 4.5:1 (3:1 when large) against what is behind it.

- **Nearest passing text token** `nearest-token` (default): Change the text colour to the brand text token closest to the original that reaches AA on every surface it sits on. Never invent a colour; keep the surface.
- **Strongest text token** `strongest-token`: Change the text colour to the brand text token with the highest contrast on its surface (usually ink on light, white on dark). Keep the surface.
- **Change the surface, keep the text** `darken-surface`: Keep the text colour (it is part of the look) and darken or lighten the surface or scrim behind it until it reaches AA. Use a surface token.

<a id="policy-translucent-text"></a>

### Faded text (token with opacity)

`translucent-text` · Accessibility · tailwind projects only · Autofix carries it out, the agent and Send to repo follow it

Text in a token class with opacity, like text-on-status/70 or text-ink/60, that reads too faint over glass or photos.

- **Make it solid** `solid` (default): Drop the opacity from text colour classes (text-on-status/70 → text-on-status). Show hierarchy with size and weight instead of fading.
- **Raise it to 90%** `raise`: Raise the opacity of faded text classes to /90 (text-on-status/70 → text-on-status/90): keeps a hint of hierarchy and nearly always passes.
- **Leave it (fix by hand)** `keep`: Do not change text opacity automatically; fix each case by hand.

<a id="policy-glass-surface"></a>

### Light text on a see-through light surface

`glass-surface` · Accessibility · tailwind projects only · Autofix carries it out, the agent and Send to repo follow it

White text on bg-card/10–40 glass (chips, pills over a gradient or photo): the surface lightens what is behind it and the text loses contrast.

- **Use dark glass** `dark-glass` (default): Under light text, a see-through white surface becomes see-through ink (bg-card/15 → bg-ink/40): it still reads as glass and the text passes AA.
- **Use a solid surface** `solid`: Under light text, a see-through surface becomes the solid dark surface token (bg-ink).
- **Leave it (fix by hand)** `keep`: Do not change see-through surfaces automatically.

<a id="policy-photo-text"></a>

### Text over photos

`photo-text` · Accessibility · tailwind projects only · Autofix carries it out, the agent and Send to repo follow it

Text set over a photograph: its contrast depends on the picture, so it needs a scrim and a colour that work on any part of it.

- **White text on a stronger scrim** `white-and-scrim` (default): Text over a photo is white (no tinted or faded text), and the scrim layer between them is at least bg-obsidian/40.
- **White text, keep the scrim** `white-only`: Text over a photo is white; scrims are left as designed.
- **Leave it (check by eye)** `keep`: Do not change text over photos automatically; check each by eye.

<a id="policy-scroll-region"></a>

### Scrolling areas the keyboard cannot reach

`scroll-region` · Accessibility · Autofix carries it out, the agent and Send to repo follow it

A horizontal scroller (overflow-x-auto) with nothing focusable in it: keyboard users cannot scroll it.

- **Make it a focusable region** `region` (default): A scroller becomes tabIndex=0, role=region, named after the heading above it, with a visible focus ring.
- **Leave it (fix by hand)** `keep`: Do not change scrollers automatically.

<a id="policy-touch-target"></a>

### Small touch targets

`touch-target` · Accessibility · Autofix carries it out, the agent and Send to repo follow it

Buttons under the product's 44px target (WCAG AA itself asks for 24px).

- **Grow the control to 44px** `grow` (default): Make the control itself at least 44px tall and wide (h-11 / size-11 / min-h-11 min-w-11). Keep its padding and type. Plain CSS: Make the control itself at least 44px tall and wide (min-height / min-width: 44px). Keep its padding and type.
- **WCAG minimum (24px)** `wcag`: Controls are at least 24px in each direction (WCAG 2.2 AA 2.5.8), or spaced so a 24px circle on each touches no other target. Suits dense tools used with a mouse; grow them to 44px where the pointer is coarse (touch).
- **Keep the look, enlarge the hit area** `hit-area`: Keep the visible size and extend the clickable area to 44px with an invisible overlay (relative + after:absolute after:-inset-*), as long as targets do not overlap. Plain CSS: Keep the visible size and extend the clickable area to 44px with an invisible ::after overlay (position: relative on the control, absolute inset on the overlay), as long as targets do not overlap.

<a id="policy-type-size"></a>

### Text sizes off the scale

`type-size` · Theme · Autofix carries it out, the agent and Send to repo follow it

Hard-coded pixel sizes, sizes not in the type scale, and text under 12px.

- **Snap to the type scale** `snap` (default): Snap every text size to the nearest step of the project's type scale (exactly halfway between two: the larger), never below 12px.
- **Keep sizes, only fix under 12px** `keep`: Leave sizes as they are except text under 12px, which goes up to 12px.

<a id="policy-colour-tokens"></a>

### Hard-coded colours

`colour-tokens` · Theme · Autofix carries it out, the agent and Send to repo follow it

Hex colours, gradients and inline colours instead of the theme's tokens.

- **Nearest token for its role** `nearest` (default): Replace each hard-coded colour with the nearest token of its role (text, surface, border); gradients become one surface token.

<a id="policy-shape"></a>

### Radii and spacing off the system

`shape` · Theme · Autofix carries it out, the agent and Send to repo follow it

Corner radii and padding that are not the theme's steps.

- **Snap to the theme's steps** `snap` (default): Snap corner radii to the theme's nearest radius step (exactly halfway between two: the larger) and spacing to the 4px grid.
- **Leave them** `keep`: Do not change radii or spacing automatically.

<a id="policy-disabled-state"></a>

### Missing disabled state

`disabled-state` · Behaviour · Autofix carries it out, the agent and Send to repo follow it

Buttons with no disabled style, or disabled shown by opacity alone.

- **Muted tokens** `muted` (default): Disabled controls use the native disabled attribute and a muted token look (muted surface, ink-3 text), not just opacity, and leave the tab order. Plain CSS: Disabled controls use the native disabled attribute and a muted look from the theme's variables (secondary surface, secondary text), not just opacity, and leave the tab order.
- **Opacity** `opacity`: Disabled controls use the native disabled attribute and 45% opacity with a not-allowed cursor.

<a id="policy-images"></a>

### Images without alt text

`images` · Accessibility · Autofix carries it out, the agent and Send to repo follow it

<img> with no alt attribute.

- **Mark as decorative** `decorative` (default): Add alt="" so screen readers skip it; describe it instead when the image carries meaning.
- **Describe every image (AI)** `describe`: Every image gets alt text that says what it shows; Autofix leaves these to the agent.

<a id="policy-keyboard"></a>

### Keyboard behaviour

`keyboard` · Behaviour · Autofix carries it out, the agent and Send to repo follow it

Radio groups and tab lists with a Tab stop per option, dialogs that do not take focus, buttons with no name. Autofix makes a radio group or tab list one Tab stop when it is written the usual way (a list of options mapped to buttons, with a picked state); the agent does the rest, following this pattern.

- **Follow the ARIA patterns** `aria-patterns` (default): Radio groups and tab lists are one Tab stop with arrow keys moving inside (roving tabindex); use the library's OptionGroup where it fits. Dialogs move focus in on open, keep it inside, close on Escape and return focus to the trigger. Every control has an accessible name. Use native elements where they exist.

<a id="policy-consolidation"></a>

### The same component written several ways

`consolidation` · Consolidation · guides the agent and Send to repo only

Hand-written buttons and copies that repeat a library component with their own styles.

- **Library first, then a variant, then a new component** `library-first` (default): Replace a copy with the library component when one matches. If it differs only in look, add a named variant to the closest library component. Only when three or more copies share a shape the library does not have, add a new library component. Remove copies that are not used.
- **Prefer variants** `variants`: Fold every look into variants of existing library components; add a new component only when no library component has the same role.

<a id="policy-consistency"></a>

### Things that should look the same

`consistency` · Theme · Autofix carries it out, the agent and Send to repo follow it

Surfaces and uses of a component that differ from the rest of their family: a border on 3 of 10 popup cards, a Card whose border is removed on 2 pages.

- **Align with the majority** `majority` (default): Give the ones that differ the look most of their family has: add or remove the border, shadow or ring, and change nothing else.
- **Report only** `keep`: Do not change them automatically. Decide each: align it, or keep the difference and make it a named variant.

<a id="policy-theme-alignment"></a>

### Components that ignore the theme

`theme-alignment` · Theme · Autofix carries it out, the agent and Send to repo follow it

Components built with their own colours, fonts and shapes instead of the library's parts.

- **Restyle inline styles by role** `inline-only` (default): Elements styled inline get the app's own classes for their role (heading, body, caption, field, action, image). Layout, classes computed in code and the outer frame are left as written.
- **Tokens only** `off`: Only replace values with tokens; do not restyle elements by role.

## What the check found

Gaps and contradictions between the spec and the app, found by `npm run specs:check`. Listed, not hidden: each is a decision to make.

### Gap: Rules with no explanation (their findings show the rule's label and source only)

- fettle/journey-no-way-back
- fettle/journey-dead-end
- fettle/journey-inert
- fettle/journey-no-submit
- fettle/journey-same-name
- fettle/journey-ambiguous
- fettle/journey-no-confirm
- fettle/journey-stacked
- fettle/journey-deep
- fettle/journey-broken-exit
- fettle/journey-inconsistent-label
- fettle/journey-no-counterpart
- fettle/journey-missing-states
- fettle/journey-no-feedback
- fettle/journey-inconsistent-steps
- fettle/journey-no-progress
- fettle/journey-unreached
- fettle/journey-friction

### Shared: Rules in more than one issue type (which one depends on the finding)

- fettle/contrast: photo, contrast

### Contradiction: A rule's own fixBy (src/project/model/rules) that its issue type does not offer

- fettle/render-off says hand; theme-value-near offers agent

### Contradiction: A rule in an issue type of another group (badges count it in one group, Checks list it under another)

- fettle/off-scale-type is design; type is a11y

### Contradiction: The same problem under two headings: a rule and the rule that owns it are in different issue types

- fettle/hard-coded-colours (tokens) is owned by shadcn-lint/no-raw-colors (lint-colours)
- fettle/inline-styles (tokens) is owned by shadcn-lint/no-inline-styles (lint-inline)
- fettle/off-scale-type (type) is owned by shadcn-lint/no-arbitrary-values (lint-arbitrary)
- fettle/button-style (button-style) is owned by fettle/theme-button-corners (theme-drift)

### Contradiction: A policy Autofix carries out that no issue type's Autofix offers (its findings go to another action)

- disabled-state: named by states (agent)

### Gap: Implementations no test calls (nothing checks that they still fix what the spec says)

- autofix: autofixCssInJs (server/autofix/css-in-js.ts)
- autofix: autofixMarkup (server/autofix/css.ts)
- autofix: restyleByRole (server/autofix/restyle.ts)
- consolidate: consolidationBrief (src/project/fixes/consolidate.ts)
