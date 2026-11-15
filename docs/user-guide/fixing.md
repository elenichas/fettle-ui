# From a finding to the repo

One path for every component, whichever canvas you start from.

| Step | Where | What happens |
|---|---|---|
| 1. Find | **Audit**, or **Components** with *Show: Needs a fix* | The Audit groups the same problem across components. *Show* (Components toolbar) lists the components at one stage. |
| 2. Fix | Actions, step 1 | **Autofix** runs the project's fix policies (no AI, can be undone). **AI fix** is for what needs judgment. **Manual edit** is for small visual changes. The result is a **Draft**: the repo is unchanged. |
| 3. Compare | Actions, step 2 | Tick *Compare with the original*. Checks re-run on the fix. |
| 4. Apply | Actions, step 2 | Makes a local branch `canvas/<component>`. Applying is approving. |
| 5. Push | Actions, step 2, or **Branches** | *Push branch* asks first and names the remote. With the GitHub CLI on a GitHub remote it opens the pull request too. *Combine* (Branches) puts every unmerged branch into one. |
| 6. Merge | Your git host | The canvas sees the merge on main by itself, rescans, and the component returns to **No issues**. |

## When applying needs AI, and when it does not

The panel says which before you press the button.

- **No AI.** The fix only changes code inside what the file already declares: the component itself and helpers next to
  it, with the same imports. It is written into the branch exactly as you approved it. Every Autofix result is like
  this, and so are most AI fixes.
- **Uses AI.** The fix adds an import or a helper, or the change is an instruction rather than code (remove it, make
  it a variant, promote it to the library). Claude Code writes it, and the panel gives the reason.

Without the Claude Code CLI the first kind still works end to end. The second kind offers *Copy brief*.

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
Autofix copies the page's component and its local helpers, and Apply writes them back. Server-rendered pages
(`async` components) and "the whole app" cannot be reached by rules.

## Consolidation and the library

- **Review** (Components canvas) lists buttons written by hand outside the library, grouped by type, and new
  components from main. It appears when there is something on it.
- **Duplicates** the scan finds show in each component's Checks and in the Audit. Shift-click both to compare, then
  *Keep A*, *Keep B* or *Keep all as variants*.
- **Promote to the library** (Actions) moves a component that lives in a screen's file into a library file and
  imports it from there everywhere. Moving code between files uses AI.

## When the numbers cannot be trusted

The canvas says so, in a notice and at the top of the Audit:

- **The project's packages are not installed.** Previews cannot load the app's code. Run the install command shown,
  in the project's repo.
- **The linter did not run.** `npm install` in motioncn installs it; `npm run setup:ui-lint` does it by hand. Until
  it runs, lint findings are the ones from the last scan it ran on, marked as old.
