# Generality test 2: Paper & Parcel (plain HTML, two themes)

14 November 2026 · repo: github.com/elenichas/paper-and-parcel @ c179c82 · sandbox only, nothing pushed

## Question

The third repo is the furthest from Aspra yet, and adds a requirement: **one app, several themes**. The shop UI has
a light and a dark appearance (`:root` and `:root[data-theme="dark"]`); the developer panel has its own always-dark
palette scoped to `.developer-panel`. Both must be preserved, and the canvas must support several themes in one app.

| | Aspra | map3d | Paper & Parcel |
|---|---|---|---|
| UI code | React + Tailwind | React + Emotion | **Plain HTML, CSS and JS** (template strings), served by FastAPI |
| Components | exported React components | exported React components | **none**: CSS classes and the markup scripts write |
| Themes | one | one | **two themes, three palettes**: Shop (Light, Dark) and Developer tools |
| Data | in the app | Overpass API | a Python backend and a local model (Ollama) |
| Repo checks | TypeScript, ESLint | TypeScript | **Python tests**, JS syntax |

## What the app could not do, and does now

The React assumption ran deep: previews rendered React components, fixes were `.tsx` copies, ownership came from
React's fibers, and Apply asked Claude to port the copy. A second kind of project was added rather than special-casing
this repo:

- **Page projects** (`"kind": "page"`): each frame runs the app's own page (its HTML, stylesheets and scripts, in
  order; `src/preview/repo-page.tsx`), and its API calls get **recorded responses** captured from the real backend and
  model (`fixtures/`). A component is a **selector** plus the classes its rules use (`config.components`), and ownership
  is by selector. The canvas (entries, views, themes) is **generated from config and scan**
  (`src/project/page-manifest.ts`): the project's manifest, previews and flows are 110 lines in all.
- **File drafts** (`vite.pagedraft.ts`): a fix is a folder of copies of the app's files. Frames get the repo's files with
  the drafts they show merged in (three-way, against the draft's base). **Apply in repo merges the same files, with no AI
  port**, so the branch gets exactly what was approved. Fidelity becomes "every added line is in the branch".
- **Themes as a first-class idea**:
  - The scan reads each theme's variables per scope and appearance. The scope is read from the code, so a fix that
    widens it shows up.
  - Foundations shows every theme side by side.
  - Every frame is **checked in every appearance**, whichever one it shows; a failure says "· in Shop · Dark". This was
    verified with an injected dark-only failure.
  - A **live theme-scope check** reads whether the theme's variables actually reach the component on the page.
  - **AI fix** is told the component's theme and that it may not use another theme's variables.
  - **Autofix** only swaps in the component's own theme's variables, and only where they reach it.
  - The **Fix guide** lets a theme choose its own policy (the developer panel uses WCAG's 24px targets, the shop 44px).
- **Scanner for plain CSS** (`scripts/scan-page.mjs`). It finds:
  - colours that equal the theme's own variables (Autofix replaces them);
  - another theme's colours;
  - loose colours;
  - components that use no variables;
  - CSS left over for markup that no longer exists.
- **Autofix for plain CSS/HTML** (two rules): theme colour → `var(--…)`, and a named scrolling area → `tabindex="0"`
  (scroll-region policy).
- Smaller generalisations:
  - Optional flow steps (`maybe:Show navigation`, for a menu that exists only on phones).
  - Frames wait for a component to appear.
  - Frames re-send the theme after loading.
  - Repo checks can borrow a Python `.venv`.
  - Tailwind-only policies are hidden for CSS projects.
  - Apply works without Claude for direct merges.
  - "Broke after a merge" is not claimed when the canvas changed what a frame shows.

Scanner false positives found here and fixed for every project: screen-reader-only text (`.sr-only`) was
contrast-checked; content inside a closed `<details>` was checked (an "unnamed" button and two "unreachable" scrollers);
"vARIAbles" matched the ARIA issue type.

## Result

- 15 components on the canvas (11 Shop, 3 Developer tools; one turned out to be leftover CSS and was removed),
  7 views, 3 flows with 11 screens. At the end, in **both appearances at phone and desktop**: To do empty,
  **4 verified in main**, 10 nothing open; every flow screen has no failures.
- The shop was already careful (44px targets, AA in light and dark); the findings were where the second theme is:
  - **Developer tools button** (outside `.developer-panel`, copying its colours as hex). Decision: it belongs to the
    Developer tools theme. AI fix widened the theme's scope to `.developer-panel, .developer-peek` and restyled it with
    the theme's variables.
  - **Developer panel**:
    - Autofix: 3 colours that were the theme's own variables.
    - AI fix: the remaining loose colours, and the 13px "Follow" checkbox grown to 24px.
    - Settled: the 8px resize handle has arrow-key support.
  - **Request trace (developer)**: JSON blocks that scroll but could not be reached by keyboard (AI fix).
  - **Shop assistant**: the conversation log scrolls once there is an answer and could not be reached by keyboard
    (Autofix).
  - **Leftover CSS**: `.learning-inspector` (5 rules) has no markup left. Removed with written instructions.
- Five branches, all passing the repo's 42 Python tests, JS syntax and *Matches the approved fix*. Three went in as one
  combined PR; the commits are in `sandbox3/parcel-origin.git`.

## What is still not general

- **Components are named by hand** (selector + classes in config). The scanner checks them but does not discover them.
- One page per project (`page.html`). Multi-page apps would need a page per route.
- Each component frame runs the whole app (heavier, and the component is shown in place, not isolated).
- Recorded API answers make the canvas reproducible but show one answer; streams not recorded are not driven (the
  Learning lab's run).
- Appearances switched by attributes are checked; themes that follow only `prefers-color-scheme` would need the
  browser's colour scheme emulated.
- Autofix for plain CSS has two rules; the rest is AI fix.
- The To do list can show a stale "Broke after a merge" for an Aspra entry until its frame renders again (seen on
  StatusPill: opened, it is verified with no failures).

## Verdict

**Multiple themes: supported.** Any number of themes, each with its scope and appearances, preserved by every fix
route: no fix mixed palettes. The canvas found the one real cross-theme problem and resolved it as a decision about
which theme owns the button.

**The workflow generalises beyond React.** The same finding → fix → approve → apply → combine → merge → verified loop
ran on a plain HTML/CSS/JS app with a Python backend. It needed a second project kind, not a different workflow.
Applying is *more* reliable here than for React (a direct merge instead of an AI port). Onboarding is now mostly a
config file, though choosing the components is still a person's job.
