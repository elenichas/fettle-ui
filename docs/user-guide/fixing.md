# From a finding to the repo

One path for every component, whichever canvas you start from.

| Step | Where | What happens |
|---|---|---|
| 1. Find | **Audit**, or **Components** with *Show: Needs a fix* | The Audit groups the same problem across components. *Show* (Components toolbar) lists the components at one stage. |
| 2. Fix | **Checks**, on the finding | **Autofix** on a finding fixes that one by the project's fix policies (no AI); **Autofix all** fixes its group. The list stays as it is: what was fixed moves to **Fixed**, where **Revert** takes one fix back. **AI fix** (its own tab) is for what needs judgment. To change it yourself, use the **Edit** tab (below). The component is now **Changed**: the repo is unchanged. |
| 3. Undo, redo | The panel's header | Every fix is a version: the two arrows step back and forth between them, from any tab. |
| 4. Send | **Send to repo** (toolbar) | Every change waits there, with a line each: tick what goes, name the branch, send. One branch, one pull request (below). The component is **Sent**. |
| 5. Merge | Your git host | The canvas sees the merge on main by itself, rescans, and the component returns to **No issues**. |

Every kind of problem, the actions offered for it and their words, each finding's explanation and the fix policies
are written once, in the fix spec (`specs/fixes.json`). The **Specs** canvas shows it in the app (every kind of problem
the app handles, what it does about each, and the project's fix policies, which used to be the Fix guide); a
finding's *In the spec* link opens its kind there. [docs/specs/fixes.md](../specs/fixes.md) is a written copy, and
`npm run specs:check` checks the spec against the code. Where no rule can fix a problem, the app asks the agent.

A component is in one of four places: as the repo has it, **Changed** on the canvas, **Sent** in a pull request, or
in main once that is merged. There is no separate approval: making a change is the choice, and Send to repo is where
you decide what goes.

## The component's panel: Checks, AI fix, Edit

Click a component and its panel opens with three tabs:

- **Checks**: what the canvas found, each finding with its fix. Point at a finding to mark what it is about on the
  canvas, in red.
- **AI fix**: Claude, for what the rules cannot fix: say what it should do, or leave it to the findings. Also written
  instructions for what has no file to draft, and promoting a component to the library.
- **Edit**: change it visually, and measure it. Opening the tab selects the component itself; its frame shows the
  edit layer (a magenta border). The tab is laid out like a design tool's design panel: the layer path (select any
  element holding the selection), *Position and size* (X, Y, W, H, rotation, scale, corner radius), *Auto layout*
  (direction, gap, padding, alignment), *Layer* (opacity), *Text* (words, weight, size, line height, letter spacing,
  alignment, colour), *Fill* and *Stroke*. Number fields take typing, the arrow keys, or a drag on their label. Each
  colour says whether it is one of the theme's colours (by name) or a custom one. ⌘Z undoes.
  On the component, a click selects as in a design tool: at the level of what is selected (a sibling, not the icon
  inside it); a click inside the selection goes one level in; Escape goes up; ⌘-click takes what is under the
  pointer. What a click would select is outlined as you point. Drag the selection to move it, its corners to resize
  it; drag on empty space to measure an area; double-click text to change it; Alt shows distances. The edit layer is
  checked like any version of the component, so an edit that breaks something shows at once: red text on a red
  button fails contrast, on the canvas badge and in the tab (*Your edits broke*).

**Wonky Watch** (the switch at the bottom of the canvas while a component or screen is selected) checks spacing, in
Edit or outside it. It selects the component; what is selected has its spacing drawn (padding, the gaps between what
it holds, two levels in: select a part to see further in), and what is off is red, with a small tag: padding or space
around that is a pixel or two different on two sides (12 and 14), the gap that breaks an even run (4, 4, 6), the child
just off the line the others share, things on top of each other, anything you moved by hand (dragged or nudged)
off where its layout puts it, and corners: one corner a pixel or two off the other three (18, 18, 16, 18), a radius
a pixel or two off its siblings', and a corner inside another that is rounder than the outer corner less the space
between them (the curves pull apart). Drag its card by the title to put it anywhere (double-click the title to put it back at the bottom). It has three rows: the title with the switch and minimise; Straighten all, Undo
and Redo; and what is off in the selection, by kind, each with its fixes, as equal choices: the side whose number both take (*Use left* / *Use right*, or *Use top* /
*Use bottom*), *Match others* for a gap or a corner that breaks the run, *Use other* for a number of your own, *Put it
back* for a move. Pointing at a choice draws a dotted line from it to what it means on the canvas: the padding whose
number it takes, the gaps it matches, the corner it copies; from *Use other*, a line to each place your number
would change (both sides, the gap, the corners). A tag on the canvas opens the same fixes. *Straighten all* fixes everything in the
selection with the first fix. What a fix changed lights up green on the canvas for a moment, with its new number (the padding on both sides, the
gap, the corner), and the card says *Fixed*: a pixel or two is hard to see change. Fixes are edits: undo them in the
card or with ⌘Z.

Edits are visual on the canvas: nothing in the Edit tab changes the code until you send, and an AI fix does not take
them. They are kept with the project (`drafts/<component>.manual.json`) and wait in **Send to repo**; when you send,
Claude writes them into the component's code (with its fix, when it has one). They also go out with the decisions
(the export and the agent brief).

## A screen or a component: how far a fix reaches

Every finding is fixed where its code is written, and the canvas says which of two it is:

- **Component** (`Component · 2 screens`): the code is inside a shared component. A fix changes it on every screen
  that shows it; the panel names them.
- **This screen only**: the code is typed in the screen's own file, outside any component (a one-off text size, a
  border added to one use of a card). A fix changes that screen and nothing else.

The same words show under the title in the panel, in the theme's *Used in* list (two groups: in a component, written
on a screen) and on each row of Send to repo. Autofix and AI fix work on both.

How a fix travels is the same whichever tool made it (Autofix, AI fix, the Edit tab, or several of them):

| Fixed on | Reaches | Asks first |
|---|---|---|
| The Theme | Every component and screen that breaks the theme in that way | No |
| A component | Every screen that shows it, and every other component's sample that holds it, on the canvas at once | No |
| A screen | That screen. When a component draws what you changed, it asks *Update Notice too?*: *Update Notice* (every screen showing it changes; the question names them) or *Only this screen* | Yes |

A change made in the Edit tab becomes part of the component's code as soon as a class says the same thing: a theme
colour, a weight, a text size on the scale. Three samples of one component are one line of code, so changing one
changes all three. What has no class (a custom colour, moving or resizing by dragging, new words) stays a visual
edit, written in by Claude when you send. In Checks, a finding that another component draws says so (*in Notice*),
with a link to it.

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
they are merged. Where each send went (its branch and pull request) is listed in Send to repo.

## When sending needs AI, and when it does not

Send to repo says which for each change before you send.

- **No AI.** The fix only changes code inside what the file already declares: the component itself and helpers next to
  it, with the same imports. It is written into the branch exactly as it is on the canvas. Every Autofix result is like
  this, and so are most AI fixes.
- **Uses AI.** The fix adds an import or a helper, the change is an instruction rather than code (remove it, make
  it a variant, promote it to the library), or it carries visual edits. Claude Code writes it, and the panel gives
  the reason.

Without the Claude Code CLI the first kind still works end to end, and the second cannot be ticked; visual edits go out with the decisions.

## What the rules act on

- **Role.** A colour is only replaced by a token doing the same job: text by a text colour, a fill by a surface, a
  line by a border colour. This holds for Tailwind classes and for plain CSS.
- **Meaning.** A raw hue goes to the theme's token for what it says (red to `destructive`, green to `success`) or to
  the brand colour when that is the same hue. Otherwise it is left and listed.
- **Measurement.** A link or button is made larger only when the live check measured it too small, and only where
  the component being fixed draws it.
- **Not on showcase pages.** A page that shows the design system itself (`/themes`, a style guide) hard-codes values
  on purpose; the rules do not run there.

Every rule change is run against real files from four repos (`server/__fixtures__/autofix`,
`npm test`), so a change in what Autofix produces is a diff to read before it reaches a repo.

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

**A button built on a screen** instead of taken from the app's shared button is asked about where it is: in that
screen's Checks, in a card of its own, *What should the "Confirm" button be?* Each answer says what it does:

- **Use the shared Button**: it becomes the library's component, by rule, with no AI (the tag, its props and the
  import). Classes that say where it sits (`shrink-0`, margins, position) are kept; the ones that gave it its look
  are dropped.
- **Make it a new shared component**: you name it, and Claude writes it when you send.
- **Keep it as it is**: it is meant to be different, and stops being asked about.
- **Remove it**.

What was decided moves to **Decided**, with **Revert**, and leaves the Theme's count of button shapes. The decisions
of every screen wait in **Send to repo** as one change, *Hand-written buttons*: there is nothing to confirm. The
screen shows the result once it is sent.

There is no Review page. A component that arrives with a commit on main shows on the **Components** page, first and
marked **New**, and a banner says it arrived, with a button that goes to it.

**Duplicates** the scan finds (two components with the same props) show in each one's Checks, on the Overview and in
the Audit, with *Merge duplicates* (below).

**Promote to the library** (the AI fix tab) moves a component out of a screen's file. It shows where the component is
used, suggests the nearest library file, and warns when that file already has one of that name. Moving code between
files uses AI. Once merged, the component is placed on the library page by itself.

**A folder nothing imports** (an installed kit that was never used) is listed on the Overview; its removal can be added
to Send to repo. The scan looks across the whole repo first, and the repo's own checks run on the branch before you
merge: they fail if something does use it after all.

## Merging

Two things that should be one become one: pick two, then **Keep A**, **Keep B**, or **Pick and choose**. A merge is a
change like any other: the canvas shows it at once, and it waits in Send to repo.

**Variants of a component.** A library component with values for a prop (Button's `variant`: primary, dark, sulphur…)
gets a **Variants** tab. Every value is drawn as it is, with how many times the app uses it. Click two of the same prop:

- *Keep A* or *Keep B*: the other value goes, and its uses become the one kept.
- *Pick and choose*: each part of the look (fill, text colour, border, effects, hover) from A or B, with the tile of
  the value kept showing the result as you choose. You also choose which name stays.

The merge plays on the tiles and on the component's card: the value that goes slides into the one kept. The card then
shows a strip (the old look, an arrow, the kept look, how many uses move) and a chip that says it in short:
**dark → sulphur**. Every card that uses the component draws it merged. Undo is in the Variants tab, or *Discard* in Send
to repo.

When sent, the canvas writes it without AI for a component written the plain way (`variant === "dark" && "…"`): the
value's line and its place in the type go, the default moves if it was the default, and every use
(`variant="dark"`, and string choices like `variant={x ? "dark" : "light"}`) becomes the value kept. Only files that
import that component count: a kit's own `Button` is left alone. A use that computes the value some other way
(`variant={tone}`) is finished by Claude, and the line says so.

**Duplicate components.** *Merge duplicates* opens both side by side, drawn with the same sample content.

- *Keep A* or *Keep B*: the other one's uses use the one kept, and it is removed.
- *Pick and choose*: colours, typography, spacing and shape, each from A or B. Both are measured, the differences are
  listed, and the result is drawn live.

The one that goes slides into the one kept; afterwards its card is faded, says *Merged into Row*, and both cards carry
**Line → Row**. When sent, Claude makes the change (it moves imports and removes a component), with the measured
values in its brief.

## When the numbers cannot be trusted

The canvas says so, in a notice and at the top of the Audit:

- **The project's packages are not installed.** Previews cannot load the app's code. Run the install command shown,
  in the project's repo.
- **The linter did not run.** `npm install` in Fettle UI's folder installs it; `npm run setup:ui-lint` does it by hand. Until
  it runs, lint findings are the ones from the last scan it ran on, marked as old.
