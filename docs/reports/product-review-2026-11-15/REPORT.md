# Product review: does the canvas do what it promises?

**Date:** 15 November 2026 · **Branch:** `audit/product-review-2026-11-15` · **Code reviewed:** `6ff9a3b` (same tree as local `main` at `00d8135`)

This is a review only. No application code was changed. Screenshots are in [evidence/](evidence/).

## Verdict

**Partly.** The canvas delivers the first half of its promise well and the second half only in a narrow lane.

- **Connect, extract, check: yes.** A repo I had never seen (nextjs/saas-starter) went from a link to components, screens, flows and an audit in a few minutes, with no AI. This is the strongest part of the product.
- **Fix and send back to the repo: yes, for library components, and only with Claude installed.** I took one fix from Autofix to a merged commit, and the canvas saw the merge and closed the issue by itself. That loop is real.
- **Fix everything else: no.** Problems found in pages and screens cannot be fixed on the canvas, and on a typical app that is most of the findings.
- **Consolidate and promote to the library: not reachable.** On a project set up by onboarding, the consolidation screens never appear, and I found no working way to promote a component into the library.
- **Trust in the numbers: fragile.** Twice the canvas showed a cleaner picture than the truth without saying why.

The three things I would fix first are in [What to do first](#what-to-do-first).

## How I tested

| | |
|---|---|
| App | A fresh clone from GitHub, `npm install`, `npm run dev` on port 5199. Your checkout and its server on 5173 were not touched. |
| Project repo | A copy of `arden-house-mobile` with a local bare repo as its remote, so nothing could reach your real repo or GitHub. |
| Second project | `nextjs/saas-starter`, added through **Add a project** with AI switched off. |
| Browser | Chrome at 1440×900 and 390×844, driven by script, plus reading the code where the UI did not explain itself. |
| AI use | One **Apply the fix** (Chip), which runs Claude Code on your account for about 30 seconds. I did not run AI fix or AI onboarding. |
| Baseline | 140 unit tests pass and the typecheck passes on the fresh clone. |

## The promise, point by point

| Promise | Result | Notes |
|---|---|---|
| Connect a repo | Works | No-AI onboarding of saas-starter finished all 9 steps: 22 of 22 specimens render, 12 of 12 screens reached. |
| Extract components | Works, noisy | Arden House lists 97 components; about 35 are 3D scene objects (Bed, Jug, Lantern) and one is a constant (`EASE`). |
| Extract screens and user flows | Works | Flows and Map show the real app, driven step by step. Arden House: 7 of 24 transitions traced. |
| Accessibility checks | Works on what renders | More than half of Arden House's entries and 17 of 33 in saas-starter were **Not checked** during my session. |
| Theming and consistency checks | Works, with false positives | Needs an optional linter that the README does not mention (finding 1). |
| Fix by policy (Autofix) | Works for library components | Deterministic and undoable. Cannot fix pages. Quality is uneven outside Arden House (findings 3, 5). |
| Fix with AI | Not tested by me | Your own AI log shows it working on Segmented and OptionRow. |
| Badges show the state | Mostly | Draft, Applying, In branch and the return to **No issues** all showed correctly. Consolidation decisions do not show (finding 7). |
| Extract what needs attention | Partly | The Audit does this well. The Components canvas has no filter or list for it. |
| Consolidate | Not reachable | Finding 6. |
| Promote to the project library | Not reachable | Finding 6. |
| Send changes back to the repo | Works, needs Claude, ends at a local branch | Push and pull request are commands to copy (finding 4). |

## What works well

1. **Onboarding without AI.** One link, nine visible steps, an honest summary of what it could and could not do ("2 pages need the server or a parameter"). This is rare and worth protecting.
2. **The fix loop closes.** Autofix on Chip → compare → apply → branch `canvas/chip` with TypeScript and ESLint passing → merged → the canvas pulled it within seconds, rescanned, removed the draft and wrote "The review's notes were closed in 69fbe3e" on the card.
3. **Flows and Map show the real app**, not drawings, and say which flows were traced by AI.
4. **The Audit is the best screen.** Priority, pattern grouping, a plain sentence on what Autofix will do, reach ("33 uses, on 6 screens"), and a link to the policy behind each fix.
5. **The agent export is good.** 57 tickets, each with evidence, steps to reproduce, acceptance criteria and a dedupe key.
6. **Honest labels.** "Uses AI" before it runs, "Not checked" kept apart from "No issues", "not an accessibility sign-off" in Checks.
7. **History per component.** I stepped Chip back to its original and forward again; Autofix reproduced the same draft byte for byte.

## Findings

Ordered by how much they undermine the promise. Each was reproduced unless marked "from the code".

### 1. A missing linter silently removes half the Audit

**What happened.** On the fresh clone the Audit showed 52 open issues. After the first rescan (triggered by my merged commit) it showed 23. All 147 "Arbitrary values", 77 "Inline styles" and 13 "Raw palette colours" had gone. The cause: the linter lives in `tools/ui-lint` and needs `npm run setup:ui-lint`, which the README quick start does not mention. The scan records `"ran": false, "reason": "not installed"`, but no screen shows it.

**Why it matters.** A reviewer would conclude that their merge fixed 29 issues. The Audit must never look cleaner because a detector did not run.

**Evidence.** [07-audit.png](evidence/07-audit.png) (52 open) against [16-audit-after-rescan-no-lint.png](evidence/16-audit-after-rescan-no-lint.png) (23 open).

**Suggestion.** Show each detector's state in the Audit header ("Lint: did not run, not installed"). Keep the last findings marked stale instead of dropping them. Install the linter in `npm install` (a workspace or `postinstall`), or stop calling it optional.

### 2. A project with no packages installed looks healthy

**What happened.** Before I installed the project repo's packages, the sidebar showed a green dot, every frame printed a small red "Sample content did not load", and most cards still read **No issues**. The background checks then saved "does not render" findings for seven components. The app did recover by itself once the packages were installed, with no restart.

**Why it matters.** Anyone who clones motioncn and a project repo on a new machine meets this first. The canvas knows the cause (the server log says so) and does not say it.

**Evidence.** [02-components-no-deps.png](evidence/02-components-no-deps.png), [03-components-after-install-no-restart.png](evidence/03-components-after-install-no-restart.png).

**Suggestion.** A project-level banner: "This project's packages are not installed. Run `pnpm install` in ../arden-house-mobile", with the dot amber. A card whose sample content failed must not say No issues.

### 3. Problems in pages and screens cannot be fixed on the canvas

**What happened.** In saas-starter, "Raw palette colours" covers 72 places in 5 components. **Autofix all 5** drafted one fix and refused four: "Home: Autofix needs the component's source location", and the same for `/dashboard`, `/dashboard/security` and `/dashboard/general`. In Arden House the one remaining "Arbitrary values" target is `/themes` (36 places), refused the same way. The button still reads "Autofix all 1" after it fails.

**Why it matters.** In most apps the page files hold most of the one-off styling. The canvas finds these problems, counts them, offers a button, and then cannot act. This is the largest gap between promise and behaviour.

**Evidence.** [30-saas-autofix-all.png](evidence/30-saas-autofix-all.png).

**Suggestion.** Autofix's class swaps do not need a rendered specimen; they need a file and a line, which the scan already has. Apply them to page files as a source patch (see finding 4). Until then, do not count pages in "Autofix all N", and route them to the export instead.

### 4. Sending a fix to the repo needs Claude, even for a mechanical change

**What happened.** **Apply the fix (uses AI)** is the only way to reach the repo for a React project; without the Claude CLI the server answers "claude-cli-missing" and the fallback is **Copy brief**. The Chip change was three lines that Autofix had already computed exactly (`text-[14px]` → `text-sm`, plus classes).

The reason is structural: a draft is a standalone copy of the component (`drafts/chip.tsx`), not a change to the original file, so something has to write it back into `ui.tsx`, and that something is Claude.

After the branch is made, the rest is manual: copy three commands, push, open a pull request. Each component is its own branch, so the 22 drafts in Arden House mean 22 branches.

**Why it matters.** This is the step your "works without AI" principle cares about most, and it is the one step with no deterministic path.

**Evidence.** [14-chip-applied.png](evidence/14-chip-applied.png).

**Suggestion.**
- Have Autofix record its edits as source edits (file, range, old, new). Applying them is then a patch: no AI, and it works on pages too. Keep Claude for AI-written drafts.
- Add **Apply all approved** into one branch, and a **Push and open PR** button when `gh` is available, with the pull request's state on the card.

### 5. Autofix can report success while fixing nothing, or the wrong thing

**What happened.**
- **Login (saas-starter).** The "Raw palette colours" batch reported "1 fix drafted". The draft still has all 24 palette classes (`bg-orange-600`, `text-gray-700`, …). Its only code change is `aria-label="Your answer"` on three hidden inputs, which is wrong: hidden inputs need no label.
- **Chip (Arden House).** The "missing disabled state" fix added `disabled:` classes to a component that has no `disabled` prop, so they can never apply, and it added them in a template string outside `cn()`. The finding closed and the badge turned green.
- **Small mismatches.** Checks lists 1 change for Chip while Actions says "Autofix would make 2 changes". After a fix that passes everything, the "start here" tag moves to AI fix.

**Why it matters.** Autofix is the trustworthy, no-AI route. If it closes findings without resolving them, the green badge stops meaning anything.

**Suggestion.** Report per pattern what changed ("0 of 24 palette classes could be mapped to a token"), and do not count a draft as a fix for a pattern it did not touch. Skip hidden inputs. Add the disabled look only where a `disabled` prop or attribute exists; otherwise send it to AI fix. Put added classes inside the existing `cn()` call.

### 6. Consolidation and promotion to the library are unreachable

**What happened.** The scan of Arden House found 28 hand-written buttons, one duplicate pair (`Row` and `Line`) and 57 unused kit files. None of this appears anywhere in the UI.

From the code: the button groups, new components from `main`, and the "where it goes in the library" placement all live on a **Review** page. A React project set up by onboarding gets only Foundations, Components and Screens (`react-manifest.ts`), so that page does not exist. Three places still point to it:
- the sidebar says new commits are "shown under Review";
- the **Review** button on the "New commit on main" banner lands on Foundations;
- the Fix guide lists a "Consolidate: Duplicates" route.

**Why it matters.** "Consolidate them and make them part of the official library" is half of the product's pitch, and for the kind of project the app now creates, it is not there.

**Evidence.** [17-multiselect.png](evidence/17-multiselect.png) (the banner).

**Suggestion.** Give onboarded projects a Review page, or better, make consolidation a section of the Audit, which is already where people look for work. Add a **Promote to library** action on components found in screens: choose the library file, name it, and send the move to the repo.

### 7. A "keep as variants" decision is saved but invisible

**What happened.** I selected OptionRow and Segmented and chose **Keep all as variants**. `decisions.json` recorded Segmented as a variant of OptionRow. On the canvas, OptionRow still read **Draft**, Segmented read **Approved** (not **Variant**), and Segmented's Actions still offered "Apply the fix" with no mention of the decision. The compare bar itself appeared off screen, because selecting does not move the view.

**Evidence.** [21-variants.png](evidence/21-variants.png).

**Suggestion.** Show the decision badge whenever a decision exists, next to the fix state. In Actions, say what Apply will now do ("make Segmented a variant of OptionRow") and ask which wins when a draft and a decision disagree.

### 8. Too much of the inventory is noise or unchecked

**What happened.**
- Arden House's 97 components include about 35 three.js scene objects and a constant. All are **Not checked**, and the background checker keeps looking for each on four screens ("now Banquette, looking for it on…").
- saas-starter shows Card, CardHeader, CardFooter, CardTitle, CardAction as five frames with the same specimen.
- The progress line restarts at "0 of N" on every page load, and N changed between loads (65, 54, 49, 61), so it never reads as progress.
- **No issues** gives no list of what was checked.

**Evidence.** [29-saas-components.png](evidence/29-saas-components.png), [05-select-iconbutton.png](evidence/05-select-iconbutton.png).

**Suggestion.** Classify entries at scan time: UI component, compound part (shown under its parent), scene object, constant. Hide the last two by default and never queue them. Show checked/total as a stable number per commit. Under **No issues**, list the checks that ran and the widths and themes they ran at.

### 9. Lint findings with no possible fix inflate the count

**What happened.** "Arbitrary values" (146 places) includes `z-[var(--z-sheet)]`, `max-h-[90svh]`, `transition-[background-color,color,transform,opacity]`, `active:scale-[0.98]` and `pb-[max(env(safe-area-inset-bottom),16px)]`. The message says "use a theme token or scale value instead", and none exists. Sheet has 10 such "review notes to confirm", each with its own **Settle** button, while its badge says only "Draft · 2 a11y".

**Evidence.** [06-sheet-checks.png](evidence/06-sheet-checks.png).

**Suggestion.** Allow a project-level allow-list by pattern (variables, viewport units, `env()`, transition lists) in the Fix guide, so one decision settles the class of finding everywhere. Count review notes in the badge, or do not ask for them to be settled.

## UX and UI

**The overall impression is good.** Typography, spacing and tone are consistent; copy is plain and specific; states are named clearly. The problems are about finding your way and about the canvas as a workspace.

| # | Problem | Evidence | Suggestion |
|---|---|---|---|
| U1 | **The progress notice blocks the zoom controls.** At 1440px the "Checking components…" pill sits on the zoom widget, and **Fit page** cannot be clicked. | Script log: "canvas-notices … intercepts pointer events"; visible in most screenshots | Move the notice to the top right or into the sidebar; never over controls. |
| U2 | **No "what needs me" view on the Components canvas.** The To do list is off the toolbar, yet messages still say "Check and approve each in To do". There is no filter by badge. | [30-saas-autofix-all.png](evidence/30-saas-autofix-all.png) | Badge filters in the toolbar (Needs fix · Draft · Approved · In branch), and bring back a work list. |
| U3 | **Selecting a component does not keep it in view.** The side panel covers the frame and clips the action bar. | [05-select-iconbutton.png](evidence/05-select-iconbutton.png) | Pan so the selection sits left of the panel. |
| U4 | **Fit page is unreadable.** 97 components become a thin vertical strip; each section is one long row. | [21-variants.png](evidence/21-variants.png) | Wrap rows to the viewport; at low zoom draw cards as name plus badge colour. |
| U5 | **The workflow has to be inferred.** The panel has two steps, the badge guide describes three ("Apply it, step 3"), Approve sits on the canvas while Apply sits in the panel and works straight from a Draft, and its help text says "with the approved fix". | [06-sheet-actions.png](evidence/06-sheet-actions.png) | One visible path per component: Fix → Review → Approve → In repo → Merged, with the current step marked. Decide whether Approve is required and say so once. |
| U6 | **The toolbar changes per canvas and uses icons without labels** for Fix guide, Branches and Decisions. | [04-toolbar-fix-guide.png](evidence/04-toolbar-fix-guide.png) | Labels at wide widths; the same right-hand tool group on every canvas. |
| U7 | **The Fix guide is a popover.** Fifteen policies with options scroll inside about 540px. It is the project's rulebook and deserves a page. | [04-toolbar-fix-guide.png](evidence/04-toolbar-fix-guide.png) | A full panel or its own canvas, with each policy linking to the issues it governs. |
| U8 | **"Settle" is unexplained** and **Settle all** sits before the fix action on every Audit row. | [07-audit.png](evidence/07-audit.png) | Call it "Accept as it is"; put it in a menu after the fix action. |
| U9 | **The canvas cannot be used by keyboard.** Tab enters the previews first and walks every control in every component; a frame cannot be focused or selected. One button's name reads "start hereAutofix". | Tab-order log | Make frames focusable with Enter to select; skip preview contents until a frame is entered. |
| U10 | **Foundations shows only colour variables.** The scan already holds 30 type sizes, 20 radii and 31 surface styles. | [23-foundations.png](evidence/23-foundations.png) | Show type scale, radii, spacing and surfaces, each with its use count and off-scale values. |
| U11 | **On a phone the notice covers the bottom of the canvas** and the toolbar takes three rows. Usable, not comfortable. | [31-mobile-components.png](evidence/31-mobile-components.png) | Low priority; this is a desktop tool. |
| U12 | **The README describes another product.** It leads with 38 animated components and an install registry; the canvas is one line. Quick start omits the linter, the Claude CLI and the project repo's own install. | `README.md` | Rewrite the README around the canvas, with a real first-run checklist. |

## Usefulness and ease of the tasks

| Task | How hard today | What gets in the way |
|---|---|---|
| Add a repo and see it | Easy | Nothing notable. |
| See what is wrong | Easy in the Audit; hard on the Components canvas | No filter; about half the cards are Not checked. |
| Fix one library component with rules | Easy: two clicks | You must judge the result yourself; Autofix can close a finding without resolving it. |
| Fix a pattern everywhere | Works only for library components | Pages are refused. |
| Get a fix into the repo | Medium: one click, then terminal commands | Needs Claude; one branch per component. |
| Know when you are done | Hard | No project-level progress; the checker never reports completion. |
| Consolidate duplicates, promote to library | Not possible | The screens are not reachable. |

**Who it is useful for today:** a designer or front-end lead who wants a fast, honest picture of a React and Tailwind app's components, flows and accessibility problems, and a well-formed backlog to hand to engineers or agents. For that job it is already valuable.

**Who it does not serve yet:** someone who wants to clean up a codebase end to end from the canvas. They will stall at pages, at consolidation, and at 22 separate branches.

## What to do first

**1. Make the numbers trustworthy (findings 1, 2, 5, 8).** Detector status in the Audit header; a banner when a project's packages or the linter are missing; no green badge on a card that failed to load; Autofix reports what it changed per pattern. Small changes, and they protect everything else.

**2. Make Autofix a source patch (findings 3, 4).** One change that removes two limits at once: pages become fixable, and applying a rule-based fix no longer needs AI. Then add "Apply all approved" into one branch and a push/PR button.

**3. Put consolidation where people will find it (findings 6, 7).** Surface button groups and duplicates in the Audit, show decision badges, and add Promote to library.

## Next

- A work list and badge filters on the Components canvas (U2), with selection kept in view (U3) and a readable fit (U4).
- Component classification at scan time, compound parts grouped under their parent (finding 8).
- A lint allow-list in the Fix guide (finding 9), and the Fix guide as a page (U7).
- One named path per component, with docs and copy brought in line with it (U5, U12).
- Move the progress notice (U1). This is a ten-minute fix with a large effect.

## Later

- A project home page: connection, detectors, coverage, counts by state, what changed since the last visit. Today `/` jumps straight into a canvas.
- Foundations as a real page (U10), which is also where theming inconsistencies become visible at a glance.
- Before-and-after for a whole flow, so a reviewer sees a fix on the screens it touches before approving.
- Keyboard access to the canvas (U9). A tool that audits keyboard access should pass its own check.

## Not tested

- AI fix and AI onboarding (to limit use of your Claude account).
- "Combine", the Decisions export and brief, manual edit, and Apply for a variant or removal decision.
- Page-kind projects (plain HTML and CSS), monorepos, private repos, multi-theme projects.
- A real GitHub push and pull request; I merged on a local bare remote.
- Screen readers. The keyboard finding is from tab order only.
- Whether the "does not render" results saved during finding 2 clear by themselves in every case.

## State left behind

Everything I created is in the session scratchpad (the app clone, the sandbox repos, one branch `canvas/chip` in the sandbox). Your checkout, your `arden-house-mobile` and GitHub were not changed. The audit branch holds this report and its evidence only.
