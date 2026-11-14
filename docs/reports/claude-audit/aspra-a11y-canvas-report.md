# Aspra Milos: accessibility pass through the motioncn project canvas

13 November 2026 · Live doc: https://claude.ai/artifact/5PPURH34N5Yx7i7WgRWEDA

## Verdict

The canvas can carry a single component fix from finding to merged-and-verified in the repo. I took **Gate** and **AskNefeli** all the way, and **Button** to a committed branch. It **cannot** clear Review on its own, and it can't reliably tell a real accessibility failure from a false one.

- **Works:** live scans of 33 driven flow screens, locating the owning component from a click, Manual edit and AI fix on drafts, Approve, Apply in repo (one local branch per component), and the watcher that pulls main, rescans and flips a component to "verified".
- **Broken or missing:** Autofix cannot fix the contrast issues it claims to. Manual edits are silently dropped by Apply. Two existing drafts are wrong: Sheet would break every sheet, and AskNefeli fixed nothing. Photo-contrast warnings cannot be cleared or accepted. Keyboard and focus problems are never scanned. Button consolidation and promoting a component into the library have no path to the repo.
- **Review:** of 13 items, 2 are already clear (Text links, and Button · loading via the Button fix). 4 button groups can only leave as a copied brief, 4 are not rendered at all, and 3 I did not take through (Card, Row and Line, StatusPill).

## Gate: are the warnings true, and where are they fixed?

One of Gate's three warnings is a real AA failure, and the canvas does not count it as one. The fix belongs in the component (`components/aspra/entry/gate.tsx`), not the screen, and it reaches all four flows that open on Gate.

The canvas labels text over the hero photo "check by eye" and never counts it as a failure. I measured it by compositing the real photo, the scrim and the glass pane at phone width (390 px):

| Text | Size | Canvas said | Measured (avg) | Real verdict |
| --- | --- | --- | --- | --- |
| "This app looks after you…" (white/90) | 15 px | warning | 3.28:1 | **Fails AA** (needs 4.5:1) |
| "Seven suites in the white rock…" | 40 px | not flagged | 4.45:1, bright spots ~1.4:1 | Passes large-text 3:1 on average, at risk |
| "I have a booking" button | 17 px | warning | 7.5:1 | Mostly a false alarm |
| "Aspra" wordmark | — | warning | not measured | Still flagged after the fix |

- **The count is unstable.** The same screen showed 3 warnings on first load and 2 on the next, depending on image and animation timing.
- **From User flows there is no fix action.** With only warnings, the screen panel offers nothing but Close. The way through is to click the text inside the selected screen, then **Open**, which jumps to Components › Screens › Gate.
- **A fix already existed.** `drafts/screen-gate.tsx` (darker scrim, solid white text, a focus ring, 44 px targets) was committed in motioncn but never applied to the repo. I measured it at 8.2:1 for the paragraph and 6.29:1 for the heading. I approved it and applied it, and it is now merged and verified in the sandbox.
- **The "Aspra" wordmark warning cannot be closed.** There is no way to mark a warning as checked or accepted, so Gate can never reach a clean pass.

## Fixes taken through to the repo

Three fixes reached the repo through the UI. Two are merged and show **In library · verified**. Typecheck (`tsc`) and ESLint pass on the merged code. The canvas itself runs neither.

| Component | Finding | How it was fixed | Result in the sandbox repo | Canvas status |
| --- | --- | --- | --- | --- |
| Gate (`entry/gate.tsx`) | Body text 3.28:1 over the photo; 12.5 px caption at white/75 | Existing draft → Approve → Apply in repo | `canvas/screen-gate` a74d82a, merged to main | In library · verified |
| AskNefeli (`tabs/today.tsx`) | Caption 3.53:1, chips 4.32:1, failing on all 6 Today screens | Autofix (did nothing) → Manual edit on 2 elements → AI fix with an explicit instruction → Approve → Apply | `canvas/in-ask-nefeli` 1ae7e74, merged to main. Today screens now have 0 issues | In library · verified (still a local helper, not in `ui.tsx`) |
| Button (`ui.tsx`, 30 uses, 28 screens) | Size sm is 36 px; no loading state | Existing draft → Approve → Apply | `canvas/button` b9211e7, not merged | In branch · not merged |

Things that happened along the way:

- **AskNefeli's old draft fixed nothing.** It only added `disabled:` styles, and the canvas still offered it for approval.
- **Apply brought along a change nobody asked for.** The AskNefeli heading went from 28 px to 26 px, a leftover from an earlier type-scale snap in the draft. Nothing flagged it.
- **Button's manual edit was lost.** The canvas showed a 2 px `ink-3` border on the outline variant (`button.manual.json`), but the commit kept `border-white/80`.
- **Each fix is its own branch and its own PR.** There is no way to batch an accessibility pass into one PR. Pushing is copy-the-commands (`git push` + `gh pr create`).

## What the flow scan found (7 flows, 33 screens)

All 33 screens drove to the right state. Before the fixes, 8 screens had hard failures, and every one came from AskNefeli or from content behind an open sheet. After the fixes, no screen has a failure. Warnings remain.

| Finding | Screens | Real? | Note |
| --- | --- | --- | --- |
| AskNefeli caption 3.53:1, chips 4.32:1 | All 6 Today screens | **Yes** (3.54:1 and 4.31:1 by hand) | Fixed and merged |
| Same failures on "Your stay" and "Profile" | 2 sheet screens | Inherited | The scan reads the Today screen behind the open sheet |
| "Set it up in 3D" target 331×23 px | Your stay | **No** | It is a Button at h-12 (48 px). Measured while clipped or mid-animation |
| Text over photo ("Aspra", body text) | 4 Gate screens | 1 real (fixed), 1 can't be closed | See the Gate section |
| "See it in 3D" text over photo | 2 Choose-a-suite screens | Not verified | "Check by eye" only |
| Font warnings on the tab bar | 10 tabbed screens | Brand font choice | No action offered |
| Graphic contrast on Back and Close icons | Welcome, Welcome back | Not verified | Warnings only |

**Not covered by any flow:** the "Leave this booking?" sheet, the 3D suite tour (stubbed), and the Nefeli conversation with replies (`/api/chat` is not run). The scanner checks contrast, target size, names and focusability. It does not check keyboard order, focus trapping or screen-reader output.

## What doesn't work, or is missing

The first five rows can ship a broken or incomplete fix without any warning. Fix those before anyone trusts "verified".

| # | Problem | Evidence | Impact |
| --- | --- | --- | --- |
| 1 | **The Sheet draft breaks every sheet** | Autofix's "card" recipe replaced the `fixed inset-0` overlay with `glass max-w-[360px] p-4`. It renders as an inline card at the top of the page, with a clipped backdrop | Approve → Apply would break every sheet in the app, yet the canvas shows "Fix drafted · AA pass" |
| 2 | **Apply ignores manual edits** | The Apply prompt only passes `drafts/<entry>.tsx`. `button.manual.json` was dropped from the Button commit | What you approved on the canvas is not what lands in the repo |
| 3 | **Autofix can't fix token contrast** | Checks says "Autofix can fix" for AskNefeli, then Autofix answers "Nothing left that the rules can fix". Its rules only rewrite hex values, inline styles, px sizes, labels and alt text, not `text-white/70` or `bg-white/15` | The recommended tool is a dead end for the most common failure |
| 4 | **Text over photos is never a failure** | Gate's body text at 3.28:1 counts as "check by eye". There is no measuring tool and no way to accept a warning | Real failures pass, and warnings can never be closed |
| 5 | **Keyboard and focus aren't checked** | The Sheet has `aria-modal` but no focus trap, no initial focus and no focus return. That is only a written review note, and the badge says "AA pass" | Real WCAG issues (2.1.2, 2.4.3) stay invisible to the scan |
| 6 | AI fix says "0 findings" | With 2 issues still open after manual edits, the AI fix footer said it would send 0 | Claude only knew what to fix because I typed it in |
| 7 | Apply never runs the repo's checks | The worktree has no `node_modules`, and Claude reports "I haven't run the type checker" | I had to run `tsc` and ESLint myself |
| 8 | A local component can't be promoted to the library | Code only moves into `ui.tsx` for brand-new proposals. Approve has no note field, and Placements only move the frame | AskNefeli shows "In library" while still living inside `today.tsx` |
| 9 | Button consolidation has no Apply | The plan lives in `localStorage` and leaves as "Copy brief for the repo" | 4 Review groups need a separate agent session |
| 10 | Decisions are per browser | `localStorage` until you download `decisions.json` | Teammates don't see each other's approvals |
| 11 | Merged drafts are never cleaned up | "With 3 approved fixes" still lays the Gate and AskNefeli drafts over code that is already merged | Previews can drift from the repo |
| 12 | Scan noise | Unstable warning counts; a false 23 px target; Button told it "imports nothing from the library"; Review groups scanned with placeholder content like "(" and "Label" | Hard to trust the counts |
| 13 | Rough edges in the UI | Flow screens need a `pointerdown` to select (a plain click timed out). The contrast readout is stale until you pick again. Long scans disconnected the preview browser | Slows a reviewer down |

## Can Review be cleared?

No. Two of the 13 Review items are already clear. Four have no path to the repo except a copied brief, and four can't be rendered at all. I did not take the remaining three through, so whether the canvas can finish them is unproven.

| Review item | Canvas status | Can the UI clear it? | Why |
| --- | --- | --- | --- |
| Text links (1 hand-written) | In library | Already clear | — |
| Icon buttons (5) | Needs fix · 6 a11y issues | No, brief only | Consolidation has no Apply. Several of the 6 issues are placeholder artefacts (7×44 px targets on "(") |
| Others (6) | Needs fix · 3 a11y issues | No, brief only | Same. "Skip intro" at 24 px and "Preferences" at 36 px look real |
| List rows (9) | Needs fix | No, brief only | Same |
| Pill buttons (5) | Needs fix | No, brief only | Same |
| 28 surface styles (Card draft) | Fix drafted | Untested | It is a new component, so Apply should add it to `ui.tsx`. Review the draft first, given what the Autofix recipe did to Sheet |
| Row and Line | Needs fix | Untested | Needs an AI fix to merge two components |
| Button · loading (proposal) | Proposal | Already done | The Button branch above includes `loading` |
| StatusPill · full set (proposal) | Proposal | Untested | Approve → Apply should add it to the library |
| 3D suite tour | Not rendered | No | Stubbed on the canvas. Its dialog is never scanned |
| /viewer prototype | Not rendered | No | Only Approve or Remove |
| shadcn kit (57 files) | Not rendered | No | Only Approve or Remove |
| Step | Not rendered | No | Only Approve or Remove |

The incoming **GuestFeedbackPanel** (the latest commit) has a redesign draft. A `canvas/new-guest-feedback-panel` branch from 12 November already exists in the real repo, unpushed. I left it alone.

## How I tested

I worked only in an isolated sandbox. Your uncommitted `vite.config.ts` change and the real Aspra repo were never touched.

- **Sandbox** (in the session scratchpad, `sandbox/`): a bare `aspra-origin.git` mirror acting as the remote, a clone of `arden-house-mobile` tracking it, and a clone of `motioncn` with your `vite.config.ts` diff applied and its remote pointed at an invalid URL. The canvas ran on port 5199.
- **Driven through the UI:** User flows (all 33 screens), Components, Screens, Review, the detail panel's Checks and Actions tabs, Manual edit, Autofix, AI fix, Approve, Apply in repo, and Decisions.
- **Checked outside the UI:** contrast composited from the real photo and scrim, `git show` of every canvas commit, and `tsc` and ESLint on the merged result. I also pushed and merged into the sandbox origin to stand in for a merged PR.
- **Real repos afterwards:** `arden-house-mobile` is still at 43bdc14 with a clean tree. `motioncn` still has only your `vite.config.ts` change, plus a `docs/plans/` folder that appeared during the session and was not written by me.
