# Toward 9: two more repos, and what they changed

**Date:** 15 November 2026 · **Branch:** `improve/toward-9-2026-11-15` (six commits on top of `improve/review-fixes-2026-11-15`) · **Follows:** [the review](../REPORT.md) and [the first round of fixes](../after/REPORT.md)

## Rating

**About 8.3 out of 10**, up from 7.5.

The two new repos were the right test. Both broke the no-AI path in ways Arden House never could, and fixing those gaps is most of this round. The canvas now takes four different kinds of app from a link to a merged fix without AI. It is not a 9, because consolidation still needs AI to carry out, coverage still has holes, and three things I proposed are not done.

| Part of the promise | Review | Round 1 | Now | What holds it back |
|---|---|---|---|---|
| Connect and extract | 8 | 8.5 | **9** | Components that need real data; parts that appear only after an action |
| Find problems | 7 | 8.5 | **8.5** | Coverage is now explained, but not yet complete |
| Fix them | 5 | 7.5 | **8.5** | Variant recipes (`cva`), SVG colours, brand hues with no token |
| Send to the repo | 5 | 8 | **8.5** | Opening a pull request with `gh` is still untested |
| Consolidate and promote | 2 | 6 | **6.5** | Suggestions are now sound; applying them still needs AI |
| UX and UI | 7 | 7.5 | **8.5** | Compound parts; one step for Approve; recording a path by hand |

No Claude calls were made in this round. Everything below ran without AI.

## What the two repos showed

Both were onboarded with AI off, in a sandbox with local remotes. Your repos on GitHub were only read.

### paper-and-parcel (plain HTML, CSS and scripts, with a Python backend)

| | Before | After |
|---|---|---|
| Components found without AI | 0 | 14 found on the running page; 10 more named and left out because only a script writes them |
| Views and flows | 1 view, no flow | 6 views, 1 flow, read from the navigation links |
| What the rules could fix in CSS | Only a colour that exactly equals a token | Faint text, near-token colours, small controls, tiny text |

To test the loop on a clean app I pushed a regression to the sandbox (a text button made 28px tall, 11px, pale grey). The canvas pulled it, the rules fixed all three, the fix was applied with no AI, the repo's Python tests and JavaScript checks passed, and the canvas verified the merge.

### landytech-wealth-case-study (React, Vite, React Router, two brand themes)

| | Before | After |
|---|---|---|
| Screens without AI | None ("No preview named screen-app") | 6 routes as screens; 6 more named as needing a parameter |
| Flows without AI | None | Read from the links; 8 of 12 flow screens reached |
| Components rendering | 14 of 26 | 27 of 32. Four failed with "Store unavailable" until they were given the app's own providers |
| "Tap target too small" | No fix from the rules | The three controls the live check measured are fixed |
| Routed pages | "The rules cannot reach this one" | Found by the component their route names |
| Lint false positives | 23 findings for `text-link`, a class the app's own CSS declares | Gone (84 findings became 61) |

Four fixes (two of them routed pages) were applied with no AI, passed the repo's TypeScript check and test suite, were combined into one branch, pushed, merged and verified.

## What was built

**1. Onboarding without AI for two more kinds of app**
- **Plain HTML and CSS.** Components are the classes the stylesheet gives a box of their own and the markup uses. Wrappers, state classes and parts named after another component are left out. Each is then looked for on the running page.
- **React Router.** The app's entry is copied with a memory router in place of the browser's, so routes are screens and links are flows. The same copy gives lone components the app's providers.

**2. Rules that hold on other codebases**
- **By role.** A colour is only replaced by a token doing the same job (text, surface, border), in Tailwind and in plain CSS.
- **By meaning.** A raw hue goes to the theme's token for what it says, or to the brand colour when that is the same hue. Brand orange with no orange token is still left and listed.
- **By measurement.** Touch targets are fixed from what the live check measured, on the control with that name, and only where the component being fixed draws it.
- **Not on showcase pages.** The rules no longer run on `/themes` or a style guide, which is what produced the bad `var(--ink-3)` change last round.

**3. A regression suite of real code.** One file from each of the four repos, with that project's tokens, settings and lint findings, and the expected result. It already caught one change, and showed it as a three-line diff.

**4. A home for each project.** The **Overview** is where a project opens: setup problems, where the work stands, one next step, and a coverage table that says for every component whether it was measured, does not render, is not reached by any flow, or is still waiting.

**5. Smaller things**
- Foundations shows text sizes written by hand and corner radii in use, most used first.
- The Fix guide is a panel down the side, not a small menu.
- Consolidation only suggests components that are buttons. Last round it suggested `<Splash>` for an icon button; that is now `<IconButton>`, and shadcn's `cva` variants are read.

Tests went from 157 to 179. Typecheck and the production build pass.

## Proposed and not done

| Proposed | Status | Why |
|---|---|---|
| Carry out mechanical decisions without AI | **Not done** | I checked the data first. What the scan calls an "exact" match is not strict enough: replacing the profile button with `<IconButton>` would drop its blue fill. A patch built on that would change how things look without saying so. I fixed the matching instead; the patch needs a stricter test of "looks the same" before it is safe. |
| Reach components no flow gets to, by recording a path | **Not done** | 13 Arden House components are still "Not reached". The Overview now names them and says why. |
| Compound parts as one entry | **Not done** | Still needs a design for merged findings. |
| One workflow, with Approve decided | **Not done** | A product decision for you. |
| Before-and-after on whole flows | **Not done** | |
| Three more repos | **Two done** | The two you gave me. With Arden House and saas-starter that is four, of four different kinds. |

## Limits I know of

- **Variant recipes are read but not fixed.** A shadcn `Button` with `size: xs` at 21px is found by the live check; the rules do not edit `cva` sizes.
- **Components that need data still read Broken** without AI (five in landytech). The note says to add sample content or use AI.
- **Page components are assigned to the app's main theme.** One component in a second stylesheet (Developer peek) is reported against the wrong theme.
- **The component finder for plain CSS is a heuristic.** On paper-and-parcel it matched how a person would split the page. A stylesheet built from utility classes, or with no class-per-part structure, would give it little to find.
- **React Router support covers routes declared in one file** with `<Route path>` or `path:`. Nested relative routes and routes built in code are not followed.
- **Text contrast in plain CSS is judged against the theme's page surfaces.** A component on a surface the rule cannot see is skipped, not guessed.
- **Still untested:** AI fix and AI onboarding after these changes, `gh pr create`, monorepos, a screen reader.

## What would take it to 9

1. **A strict "looks the same" test for consolidation**, then mechanical replacement on top of it. This is the largest remaining gap.
2. **Editing variant recipes**: the commonest button in React apps is a `cva` recipe, and the rules cannot yet touch it.
3. **Sample data without AI** for components that take domain objects: read a fixture from the app's own mock data or tests.
4. **Record a path by clicking**, to close the "Not reached" list.
5. **Two more repos of new kinds**: a monorepo and a non-shadcn Tailwind app.
