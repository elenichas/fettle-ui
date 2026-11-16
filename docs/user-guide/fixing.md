# From a finding to the repo

One path for every component, whichever canvas you start from.

| Step | Where | What happens |
|---|---|---|
| 1. Find | **Audit**, or **Components** with *Show: Needs a fix* | The Audit groups the same problem across components. *Show* (Components toolbar) lists the components at one stage. |
| 2. Fix | Actions, step 1 | **Autofix** runs the project's fix policies (no AI, can be undone). **AI fix** is for what needs judgment. To change it yourself, use the **Edit** tab (below). The component is now **Changed**: the repo is unchanged. |
| 3. Compare | Actions, step 2 | Tick *Compare with the original*, as often as you like. Checks re-run on the fix. It is a view, not a step. |
| 4. Send | **Send to repo** (toolbar) | Every change waits there, with a line each: tick what goes, name the branch, send. One branch, one pull request (below). The component is **Sent**. |
| 5. Merge | Your git host | The canvas sees the merge on main by itself, rescans, and the component returns to **No issues**. |

A component is in one of four places: as the repo has it, **Changed** on the canvas, **Sent** in a pull request, or
in main once that is merged. There is no separate approval: making a change is the choice, and Send to repo is where
you decide what goes.

## The component's panel: Checks, Actions, Edit

Click a component and its panel opens with three tabs:

- **Checks**: what the canvas found.
- **Actions**: the fixes (Autofix, AI fix), comparing with the original, and where the change stands with the repo.
- **Edit**: change it visually, and measure it. Opening the tab selects the component itself; its frame shows the
  edit layer (a pink border). The tab is laid out like a design tool's design panel: the layer path (select any
  element holding the selection), *Position and size* (X, Y, W, H, rotation, scale, corner radius), *Auto layout*
  (direction, gap, padding, alignment), *Layer* (opacity), *Text* (words, weight, size, line height, letter spacing,
  alignment, colour), *Fill* and *Stroke*. Number fields take typing, the arrow keys, or a drag on their label. Each
  colour says whether it is one of the theme's colours (by name) or a custom one. ⌘Z undoes.
  On the component: point at anything for its blueprint (size, padding, gaps, radius); drag on empty space to measure
  an area; click to select; drag the selection to move it, its corners to resize it; double-click text to change it;
  Alt shows distances. The edit layer is checked like any version of the component, so an edit that breaks something
  shows at once: red text on a red button fails contrast, on the canvas badge and in the tab (*Your edits broke*).

Edits are visual on the canvas: nothing in the Edit tab changes the code until you send, and an AI fix does not take
them. They are kept with the project (`drafts/<component>.manual.json`) and wait in **Send to repo**; when you send,
Claude writes them into the component's code (with its fix, when it has one). They also go out with the decisions
(the export and the agent brief).

## Send to repo

The one place the canvas writes to the repo. The cards never do: a fix, an edit, instructions, a consolidation plan or
an unused folder to remove only waits in Send to repo. It lists, in groups:

- **Fixes**, **Visual edits** (components changed in the Edit tab), **Theme** (theme changes made on the canvas, each
  can be undone there) and **Decisions** (removals, merges, promotions, instructions and plans).
- Everything starts ticked, except a fix that still fails its checks: its line says so. *Discard* (or *Discard all*
  for a group) puts a component back as the repo has it.

Each line says whether Claude writes it (**AI**) or the canvas writes it in as it is (**No AI**). Name the branch
(it defaults to `canvas/<date>`) and press *Open branch and send*. After one confirmation that names the remote:

1. The branch is made from main in a worktree of its own: your clone is not touched.
2. Each change is written and committed on its own, the canvas's own changes first, then Claude's. A change that
   cannot be written is left out and said so; the others still go.
3. The repo's checks run once on the result. When Claude wrote part of the branch and they fail, it gets one go at
   fixing what they report.
4. The branch is pushed and, with the GitHub CLI on a GitHub remote, one pull request opened. Its description lists
   every change and what the checks said.

The panel follows it as it runs and keeps earlier sends under *Sent before*, with their pull requests and whether
they are merged. A component that was sent shows its branch and pull request in its Actions tab.

## When sending needs AI, and when it does not

Send to repo says which for each change before you send.

- **No AI.** The fix only changes code inside what the file already declares: the component itself and helpers next to
  it, with the same imports. It is written into the branch exactly as it is on the canvas. Every Autofix result is like
  this, and so are most AI fixes.
- **Uses AI.** The fix adds an import or a helper, the change is an instruction rather than code (remove it, make
  it a variant, promote it to the library), or it carries visual edits. Claude Code writes it, and the panel gives
  the reason.

Without the Claude Code CLI the first kind still works end to end, and the second cannot be ticked: its Actions tab
offers *Copy a brief instead*, and visual edits go out with the decisions.

## What the rules act on

- **Role.** A colour is only replaced by a token doing the same job: text by a text colour, a fill by a surface, a
  line by a border colour. This holds for Tailwind classes and for plain CSS.
- **Meaning.** A raw hue goes to the theme's token for what it says (red to `destructive`, green to `success`) or to
  the brand colour when that is the same hue. Otherwise it is left and listed.
- **Measurement.** A link or button is made larger only when the live check measured it too small, and only where
  the component being fixed draws it.
- **Not on showcase pages.** A page that shows the design system itself (`/themes`, a style guide) hard-codes values
  on purpose; the rules do not run there.

Every rule change is run against real files from four repos (`src/project/__fixtures__/autofix`,
`npm run test:unit`), so a change in what Autofix produces is a diff to read before it reaches a repo.

## What Autofix will not do

- **Invent.** A field with no placeholder gets no made-up label; a button that can never be disabled gets no disabled
  style. Those findings stay open for AI fix or a person.
- **Guess a brand colour.** Greys go to the theme's token for the same job (`text-gray-900` to `text-foreground`). A
  hue (`bg-orange-500`) is left, and listed: the nearest token could mean something else. Add a token for it to the
  theme, or use AI fix.
- **Count what it did not do.** *Autofix all* on a pattern says how many components it fixed for that problem, and
  how many it changed in other ways only.

## Pages

A screen that is one of the app's own pages (a Next.js `page.tsx` with a named component) is fixed like a component:
Autofix copies the page's component and its local helpers, and sending writes them back. Server-rendered pages
(`async` components) and "the whole app" cannot be reached by rules.

## Consolidation and the library

The **Overview** says how much of the app's buttons come from the library, and what would bring more in.

**Buttons written by hand** are on **Review**, grouped by type. For each one the canvas draws it next to every
variant of every library button and measures both: size, padding, corners, fill, text colour, border, type, shadow.

- **Closest in the library** is the variant that measured nearest, with what choosing it changes ("changes its
  padding, type"). *Use it* takes it; *Use the suggestions* takes every close one at once.
- **Nothing in the library is close** means it is its own look: keep it, or make it a variant.
- Once you choose, the line says what that choice changes, or that it looks identical.

**Applying the plan.** A plain button with no states in code is replaced by an edit, with no AI: the tag, its props
and the import. Classes that say where it sits (`shrink-0`, margins, position) are kept; the ones that gave it its
look are dropped. A button whose classes depend on a condition, one that needs a new variant, and a removal go to
Claude, and the panel says which.

**What cannot be measured.** A button with no classes of its own, styled by a rule around it (`.toolbar button`),
would be drawn bare out of place. The canvas says so instead of comparing something the app never shows.

**Duplicates** the scan finds show in each component's Checks and in the Audit. Shift-click both to compare, then
*Keep A*, *Keep B* or *Keep all as variants*.

**Promote to the library** (Actions) moves a component out of a screen's file. It shows where the component is
used, suggests the nearest library file, and warns when that file already has one of that name. Moving code between
files uses AI. Once merged, the component is placed on the library page by itself.

**A folder nothing imports** (an installed kit that was never used) is listed on the Overview; its removal can be added
to Send to repo. The scan looks across the whole repo first, and the repo's own checks run on the branch before you
merge: they fail if something does use it after all.

## When the numbers cannot be trusted

The canvas says so, in a notice and at the top of the Audit:

- **The project's packages are not installed.** Previews cannot load the app's code. Run the install command shown,
  in the project's repo.
- **The linter did not run.** `npm install` in motioncn installs it; `npm run setup:ui-lint` does it by hand. Until
  it runs, lint findings are the ones from the last scan it ran on, marked as old.
