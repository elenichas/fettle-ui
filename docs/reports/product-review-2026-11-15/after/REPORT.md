# After the fixes: what changed, what was tested, and where it stands

**Date:** 15 November 2026 · **Branch:** `improve/review-fixes-2026-11-15` (three commits on top of the review report) · **Follows:** [the review](../REPORT.md)

## Verdict

**The canvas now does most of what it promises, and it no longer flatters itself.** My overall score moves from 6 to about **7.5 out of 10**.

- The fix loop works end to end **without AI** for rule-based fixes, including on pages. I ran it: two fixes, one branch, pushed from the canvas, merged, verified by the canvas.
- Consolidation and promotion to the library are **reachable and worked** in my tests.
- A missing linter or missing packages is now **said plainly**, with the command to run.

It is not the 8 I estimated, because I did not do everything I recommended. What is left is in [Not done](#not-done).

## What changed, measured

All figures are from the same sandbox as the review (Arden House and nextjs/saas-starter), before and after.

| | Before | After |
|---|---|---|
| Components listed for Arden House | 97, of which 37 were 3D scene parts and one a constant | 60. The 37 are counted in the section's description instead |
| "Not checked" on Arden House | 57 | 13 (components inside screens that no traced flow reaches) |
| Linter missing after a fresh clone | Audit fell from 52 to 23 open issues, silently | `npm install` installs it. If it is still missing: a banner with the command, and the last 972 findings kept and marked as old |
| Project packages missing | Green dot, cards read "No issues" | Amber dot, a notice with `pnpm install`, cards read "Broken" |
| Autofix on a page (`/themes`, 36 places) | Refused | 38 changes drafted, applied with no AI, TypeScript and ESLint pass |
| "Autofix all" on raw colours in saas-starter | 1 of 5 drafted, and that one changed no colours | 5 of 5 drafted. Greys go to theme tokens; hues are left and listed |
| Applying a fix to the repo | Always Claude | No AI for 21 of the 23 drafts across the two projects; the panel says which before you press |
| Push and pull request | Commands to copy | A button that names the remote and asks first |
| Hand-written buttons, duplicates | Not shown anywhere | A Review page with 5 groups (28 buttons); both appear in the Audit |
| "Keep as variants" | Saved, invisible | Badge reads "Approved · Variant"; Apply offers "Make it a variant in the repo" |
| Promote to the library | No way to do it | A step in Actions. StatusPill moved to `ui.tsx` in 46 seconds, repo checks pass |
| Zoom controls | Covered by the progress notice; Fit page could not be clicked | Clear. Fit page shows the whole page |
| Unit tests | 140 | 157, all passing. Typecheck and production build pass |

## The findings, one by one

| # | Finding from the review | Status | What was done |
|---|---|---|---|
| 1 | A missing linter removes half the Audit | **Fixed** | Installed by `npm install`. The Audit names its detectors. Findings are kept as stale, never dropped. |
| 2 | A project with no packages looks healthy | **Fixed** | Server checks for it; sidebar, notice and Audit say so; failed sample content reads Broken. |
| 3 | Pages cannot be fixed | **Fixed for client pages** | Autofix finds the page's component from the setup. Server-rendered (`async`) pages and "the whole app" still cannot be reached. |
| 4 | Reaching the repo needs AI | **Fixed for most fixes** | A fix that only changes code inside what the file declares is written in as it is. Push button added. |
| 5 | Autofix reports success while fixing nothing | **Fixed** | Per-pattern counting; no invented labels; disabled styles only where a button can be disabled; classes go inside `cn()`. |
| 6 | Consolidation unreachable | **Fixed** | Onboarded projects get a Review page. Duplicates become findings. Promote step added. |
| 7 | Variant decision invisible | **Fixed** | Badge shown; Apply carries out the decision, with the drafted fix as the code to keep. |
| 8 | Inventory noise | **Partly** | Scene parts and constants are out. Compound parts (Card, CardHeader…) are still separate frames. |
| 9 | Lint findings with no possible fix | **Fixed** | Values with no scale to move to (`var()`, viewport units, `env()`, transition lists) are not reported. 96 on Arden House, counted in the Audit header. |
| U1 | Notice blocks zoom | **Fixed** | |
| U2 | No "what needs me" view | **Fixed** | A Show filter on the Components toolbar, with counts, kept in the address. |
| U3 | Selection hidden by the panel | **Fixed** | The frame slides clear when selected. |
| U4 | Fit page unreadable | **Improved** | Sections flow side by side; the whole page fits. At 60 components it is still small. |
| U5 | The workflow has to be inferred | **Partly** | One written path ([user guide](../../../user-guide/fixing.md)); badge guide corrected. The panel itself still has two steps and a separate Approve. |
| U9 | No keyboard access | **Partly** | Tab reaches each component's name and Enter selects it; previews leave the Tab order unless selected. Panning by keyboard is not there. |
| U12 | README describes another product | **Partly** | Quick start now covers the canvas and what each feature needs. The headline is unchanged. |
| U6, U7, U8, U10, U11 | Toolbar labels, Fix guide as a page, "Settle" wording, Foundations, phone layout | **Not done** | See below. |

Also fixed along the way: the "Review" button that landed on Foundations, the "start here" tag that pointed at AI fix after everything passed, and stale copy that pointed to a To do list that is off the toolbar.

## How it was tested

- **Logic.** 17 new unit tests: the Autofix rules, raw-colour mapping, the direct-apply planner on a throwaway repo, lint idioms, health messages, badges, duplicates, the filter.
- **In the browser**, on the sandbox:
  - **No-AI loop.** Autofix on `/themes` → apply (the record says `ai: false`) → Wordmark applied the same way from the panel → Combine → Push from the canvas → merged on the sandbox remote → the canvas marked all three merged and removed their drafts within about 20 seconds.
  - **Second project.** "Autofix all 5" on raw colours; the Home page draft shows in the screen's preview and offers "Apply the fix · No AI".
  - **Health.** I moved the linter and the project's `node_modules` aside, read what the canvas said, and put them back.
  - **Consolidation.** Review page and panel open; variant badge; Promote on StatusPill.
- **AI use this round:** one Claude call (the promotion).

Screenshots are in [evidence/](evidence/).

## Where I was wrong in the review

- I wrote that 22 drafts meant 22 branches. **Branches › Combine** already merged unmerged branches into one; I had not opened it. It works, and I used it here.
- I counted about 50 scene objects, then corrected to 35. The exact number is 37.

## Not done

**Recommended in the review and left out:**

- **Compound parts grouped under their parent.** Hiding CardHeader would also hide its lint findings, so this needs a design for merged findings, not a filter.
- **Fix guide as a page, toolbar labels below 1536px, "Settle" renamed.** Design choices worth making with you.
- **Foundations** showing the type scale, radii and surfaces.
- **A project home page** and before-and-after for a whole flow.

**Limits of what was built:**

- **No-AI apply covers code changes only.** A fix that adds an import or a helper, and every decision (variant, merge, remove, promote), still goes through Claude. The panel gives the reason.
- **The packages check is coarse.** It sees "nothing installed", not "one package missing".
- **A drafted component can still read "Draft · No issues" while packages are missing**, because its draft loads separately. The notice is there, but that badge is wrong in that state.
- **Opening a pull request with `gh` is untested.** The sandbox remote is a local folder, so only the push ran.
- **`npm install` now also installs the linter**, which adds a network step to CI. If it fails, install continues and the canvas says the linter is missing.

**Quality problems I saw and did not fix:**

- Autofix on `/themes` changed a white label to `var(--ink-3)` inside a theme showcase. It is the contrast rule doing what its policy says, on a page where it should not. Compare caught it; a rule would not.
- In the consolidation panel, the suggestion for an icon button was `<Splash>`. Matching needs work.
- Once, with about 70 previews open in a headless browser, some frames failed to load. I could not reproduce it in normal use.

**Still untested:** AI fix, AI onboarding, page-kind projects after these changes, monorepos, a screen reader.

## Scores

| Part of the promise | Review | Now | Why not higher |
|---|---|---|---|
| Connect and extract | 8 | 8.5 | Compound parts; in-screen components no flow reaches |
| Find problems | 7 | 8.5 | Coverage is still partial and shown only as a count |
| Fix them | 5 | 7.5 | Rule quality on unfamiliar themes; hues need a person or AI |
| Send to the repo | 5 | 8 | Decisions need AI; `gh` path untested |
| Consolidate and promote | 2 | 6 | Works, but used once each; suggestions are weak; both need AI to apply |
| UX and UI | 7 | 7.5 | Wayfinding improved; toolbar, Fix guide and Foundations untouched |
| **Overall** | **6** | **7.5** | |

## What I would do next

1. **Use it on a third repo and fix what breaks.** Rule quality and consolidation matching are now the weakest parts, and both only show on unfamiliar code.
2. **Decide the three design questions:** Fix guide as a page, compound parts, and whether Approve is a required step.
3. **Carry out decisions without AI where they are mechanical.** "Replace this hand-written button with `<Button variant="dark">`" is a patch, not a judgment.
4. **Coverage as a matrix** (component × width × theme), so "No issues" says exactly what it covers.
