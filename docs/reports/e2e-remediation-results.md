# Project canvas: end-to-end remediation results

13–14 November 2026 · follows `docs/plans/e2e-remediation-plan.md`

## Outcome

I worked through the whole Aspra canvas as a user, only through the UI, against a sandbox copy of the repo (its own
`origin`, so pushes and merges were real git merges, but nothing touched the real repo or GitHub).

| | Start | End |
|---|---|---|
| Verified in main (merged, rescanned, nothing open) | 0 | 26 |
| Needs fix / broke after a merge | 31 waiting | 0 |
| Flow screens with failing checks (33 screens) | 8 (claude audit) / 13 (codex, axe) | 0 |
| Removed in main (decided) | 0 | 2 (`/viewer`, unused shadcn kit) |
| Settled by a reviewer, with a reason | not possible | 9 (photo text by eye, specimen artefacts, backend note) |

Everything still on the canvas is either verified, has nothing open, or carries an honest label: *Kept · not
checked here* (3D tour, Step), *Not on a mapped screen* (helpers no mapped flow shows), *Proposal dropped*.
About 35 fixes went to the repo, as 9 combined pull requests.

The fixes are the test, not the goal: what matters is what the run showed about the app. Every problem I hit as a
user is listed below with what changed.

## The workflow now

1. **Find**: the *To do* list (toolbar, or press `/`) lists everything waiting, with its status and the next step. It
   doubles as search. Every page knows its statuses (live results are saved per scanned commit).
2. **Understand**: Checks groups findings by issue type, each with one route (Autofix, AI fix, Consolidate, Check by
   eye). A finding a merge caused is tagged *New in &lt;commit&gt;* and the component reads *Broke after a merge*.
3. **Fix**: Autofix first, when its dry run shows its rules would change something; AI fix for the rest; Settle
   for what a fix should not change (with a reason, shared by both canvases).
4. **Approve**: only the exact version you saw (approval is tied to the draft's hash), with a warning when the fix
   still fails a check. Manual edits must be written into the code first.
5. **Apply**: *Apply in repo* on the decision bar, or *Apply all* in Branches. Claude edits a branch; the repo's
   checks run (TypeScript, ESLint) plus *Matches the approved fix*; one automatic repair round.
6. **Merge**: *Combine* makes one branch for one pull request, rebuilding branches that conflict on top of the
   others. The canvas notices the merge, pulls, rescans, retires the draft and marks it *Verified in main*.

## Fix guide: what the canvas fixes, and how

The *Fix guide* (toolbar) lists the issue types the canvas handles and their route, then the project's policies.
Policies are the answer to "several fixes would be valid": they are chosen once, saved in
`src/projects/<id>/review/policies.json`, applied by Autofix's rules, and given to Claude for AI fix and Apply.

| Issue type | Route | Policies |
|---|---|---|
| Contrast (solid tokens, faded text, light text on glass) | Autofix | text contrast, faded text, glass surface |
| Text or icons over photos | Check by eye; Autofix strengthens scrims and whitens text | photo text |
| Touch targets | Autofix | touch target (grow, or enlarge the hit area) |
| Type sizes | Autofix | type size |
| Colours, radii, spacing off the theme | Autofix | colour tokens, shape, theme alignment |
| Images and clickable divs | Autofix | images |
| Scrolling areas the keyboard cannot reach | Autofix | scroll region |
| Keyboard behaviour and names | AI fix | keyboard (ARIA patterns, library OptionGroup) |
| Missing states | AI fix | disabled state |
| Duplicates | Consolidate | consolidation (library first, variants, new component) |

Anything outside this list is a note to settle, or a change described in writing (*change it in the repo with
written instructions*). I removed what made the workflow loose: Manual edit's move/scale/rotate, AI "show 3
options" redesigns, and "replace them all with a new one".

What Autofix achieved in this run, without AI: AskNefeli's two contrast failures (faded caption, glass chips), the
Returning guest screen (text over the photo, its scrim, the trip-card scroller). AI fix was right for keyboard
patterns (Sheet focus trap, Segmented, TabBar, radio groups), missing states and judgement calls.

## Report findings: what was done

| # | Finding | Real? | Done |
|---|---|---|---|
| F01 | Approved Button never reached real screens | Yes | Swap transform handles `const X = forwardRef/memo/arrow`; frames say which fixes they could not install. Verified: every library Button in a real screen took the fix |
| F02/F03/C2 | Manual edits dropped by Apply/export | Yes | Manual edits are a sketch until *Write edits into the code*; approval is blocked until then; export carries them |
| F04/C1 | Autofix wrecked Sheet/Segmented | Yes | No restyle of layout, the outer frame or computed classes; classes are added without ever writing a second `className`; drafts must parse; a result with more failures is undone automatically |
| C3 | "Autofix can fix" contrast it could not | Yes | Routes come from a dry run: Autofix is offered only when its rules would change something |
| F05/C5 | "AA pass" and "verified" overstated | Yes | "No failures in the automated checks"; *Verified* needs merged + rescanned + nothing open; keyboard checks added (roving tab stops, tab list children, dialog focus, unreachable scrollers) |
| F06/C8 | Promotion was placement only | Yes | Proposals get code through AI fix and *Add it to the library*; Apply keeps old exports importable; new library components arrive as *New from main* and are approved into a section |
| F07/C4 | Warnings could not be closed | Yes | Settle: checked by eye / accepted / not an issue, with reasons, shared across entries and both canvases |
| F08 | Product rule vs WCAG mixed | Yes | Findings are tagged *WCAG* or *Product rule* |
| F09 | Scans read content behind modals | Yes | Inert/aria-hidden content skipped; with a modal open only the dialog is scanned |
| F10/C7 | One PR per fix, no repo checks | Yes | Repo checks + fidelity check on every Apply; Combine with automatic conflict rebuild; Apply all |
| F11 | Coverage | Partly | Components no mapped screen shows say so (*Not on a mapped screen*) instead of passing; flows unchanged |
| F12/C13 | Bars under the toolbar; hard to find things | Yes | Toolbar height drives the layout; the canvas never scrolls (frames calling `scrollIntoView` shifted it); *To do* search |
| C6 | AI fix said "0 findings" | Yes | AI fix sends what is open on the version on screen |
| C9 | Consolidation had no Apply | Yes | *Apply the plan in the repo*; keep-all plans need no apply |
| C10 | Decisions in localStorage | Yes | Decisions, settlements, consolidation and policies are project files (`review/`), live across tabs |
| C11 | Merged drafts kept overlaying main | Yes | Retired automatically after merge + rescan |
| C12 | Unstable counts, mid-animation targets | Yes | Scans wait for images and animations; re-scan after you interact in a frame |

## Problems the run found that the reports did not

- A merge shifted `ui.tsx`, and every manifest entry below Button pointed at the wrong line (wrong source for AI fix
  and Apply). The scanner now records where components moved.
- Approving, then changing the draft, kept the approval: an older version could be applied.
- A Vite restart (config edit) killed AI fixes silently, or left them "running" forever. Jobs survive in-process
  restarts and say *interrupted* otherwise; AI fix stops waiting after 90s with an explanation.
- *Apply all* collided on git's config lock; worktree setup is now serialised.
- Claude introduced a class typo while applying an approved fix (`h-11items-center`): checks passed, the button
  collapsed to 21px. *Matches the approved fix* now catches dropped or mistyped classes.
- A type-scale refactor made `cn()` drop `text-white` (tailwind-merge took `text-small` for a colour): five
  components fell to 3.48:1. This is why *New in &lt;commit&gt;* exists.
- Sheets rendered through a portal were invisible to the canvas; screen components (StaySheet) had no entry, so a
  failure on a sheet screen had nowhere to go. Both fixed; the StaySheet button was 23px on phones (the claude audit
  had called this a false alarm).
- Dialog focus was reported as failing in frames that were not the focused window.
- Two dev servers on one motioncn checkout (one per repo) overwrite each other's `scan.json`. Run one canvas per
  checkout; `CANVAS_REPO_<ID>` and `CANVAS_STATE` exist for sandboxes.

## Known limits

- A branch cannot be previewed on the canvas before it merges; the fidelity check and repo checks are the guard,
  and regressions are caught right after the merge.
- Contrast over photos is an estimate; *Check by eye* plus scrim policy is the workflow.
- Specimens are hand-written (`previews.tsx`): a new state (Button `loading`) only shows once a preview renders it.
- Manual edit cannot pick elements inside portals (its selectors start at `#root`).
- Live results are per scanned commit: after a merge, statuses read *Checking…* until each page has been viewed.

## Trying it

Your canvas is unchanged in content (the real repo was never touched). To repeat the sandbox run:

```sh
S=<scratchpad>/sandbox           # bare origin + clone of arden-house-mobile, and a motioncn copy
$S/start.sh                      # dev server on :5199 pointed at the sandbox
open http://localhost:5199/project.html
$S/merge.sh canvas/combined      # stands in for merging a pull request
```

Or run the canvas as usual against the real repo: the two approvals from the old browser storage (Button,
Segmented) now live in `src/projects/aspra/review/decisions.json` and show as *Fix drafted · not approved* until
approved again, because an approval now belongs to a specific version of the fix.
