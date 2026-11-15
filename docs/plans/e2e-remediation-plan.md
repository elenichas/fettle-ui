# Project canvas: end-to-end remediation plan

13 November 2026 · status: done, see `docs/reports/e2e-remediation-results.md` · consolidates `docs/reports/codex-audit` and `docs/reports/claude-audit`, plus my own reproduction.

## Goal and definition of done

A person using only the canvas can take every component in the Aspra library from "found a problem" to
"merged in the repo and verified", and at every step the canvas tells them the truth about where the component is
and what to do next. Done means:

1. Every component and screen is either verified in the repo, or carries an explicit, recorded reason it is not
   (accepted, checked by eye, out of scope). Review is empty or every remaining item has a decision.
2. What was approved on the canvas is exactly what lands in the repo (no dropped manual edits, no surprise changes).
3. Status labels mean what they say. "Verified" requires a merge, a fresh scan of main, and no open failures.
4. Decisions are stored in the project (files in git), not in one browser.
5. A fix never damages a working component silently: drafts are compile-checked, and a fix that makes the live
   checks worse is rolled back.

Testing method: a sandbox (bare `origin` + clone of `arden-house-mobile`, `CANVAS_REPO_ASPRA` and `CANVAS_STATE`
point the canvas at it), driven through the UI with Playwright like a person would. Merges to the sandbox
`origin` stand in for merged PRs. The real repo and its GitHub remote are not touched.

## Report findings: are they real?

| # | Finding (report) | Reproduced? | Decision |
|---|---|---|---|
| F01 | Approved Button does not reach real screens (codex) | Yes. `canvasSwap` only rewrites `function Name(`; `Button` is `export const Button = React.forwardRef(...)` | Rewrite `const X = forwardRef/memo/arrow` too; frames report fixes that could not be installed |
| F02 | Manual-only fix shows enabled Apply, then fails (codex) | Yes (`/apply` requires `.tsx`) | One source of truth: the draft. Manual edits must be written into the draft before approval |
| F03 / C2 | Manual edits silently dropped by Apply and export (both) | Yes (`/apply` prompt reads only the `.tsx`) | Same as F02; export carries manual edits; approval blocked while edits are only an overlay |
| F04 / C1 | Autofix replaces layout with the "card" recipe; Sheet draft broken (both) | Yes (`restyleByRole` restyles the first element as a card) | Remove the destructive role restyle; compile-check drafts; auto-undo a fix that makes live checks worse |
| C3 | "Autofix can fix" contrast that it cannot (claude) | Yes (rules only touch hex/inline/px) | Recommend Manual or AI for contrast unless rules apply; Autofix button says what it can do |
| F05 / C5 | "AA pass" / "verified" overstate (both) | Yes (`statusOf`: merged ⇒ verified) | Verified = merged + rescanned + no failing checks + no open findings; "No failures in automated checks" wording |
| F05 / C5 | Keyboard/focus never checked (both) | Yes | Add automated checks for roving tab stops in radio groups/tablists, dialogs without focus inside, tablist children |
| F06 / C8 | Library promotion is placement only; proposals have no draft (both) | Yes | "Draft it" (AI) for proposals; local helpers can be extracted into the library as an explicit decision; "In library" only for library files |
| F07 / C4 | Warnings cannot be closed; static notes never re-checked (both) | Yes | Per-finding disposition (checked by eye OK / accepted / not an issue / real) saved in the project |
| F08 | Product 44px rule mixed with WCAG AA (codex) | Yes | Label product rules separately from WCAG failures |
| F09 | Scanner reports content behind an open modal (both) | Verify in flows | Skip `inert` / `aria-hidden` / covered content |
| F10 / C7 | One branch per fix; no combined branch, no repo checks (both) | Yes | Apply runs the repo's typecheck in the worktree; "Combine into one branch" for every applied fix |
| F11 | Coverage gaps (codex) | Partly (unmapped transitions are listed in flows) | Show "not tested" explicitly; do not count unrendered as passing |
| F12 / C13 | Banner/approval bar overlap toolbar; hard to find a component (both) | Yes (banner covers the Theme row) | Reserve toolbar space; component search |
| C6 | AI fix footer says "0 findings" with issues open (claude) | Yes (counts the original's scan, not the draft's) | Count and send what is open in the current version |
| C9 | Button consolidation has no Apply (claude) | Yes | Apply a consolidation plan as a repo branch like any fix |
| C10 | Decisions in localStorage (claude) | Yes | Decisions saved in `src/projects/<id>/decisions.json` |
| C11 | Merged drafts keep overlaying merged code (claude) | Yes | After a verified merge, the draft and its manual edits are retired automatically |
| C12 | Unstable warning counts, mid-animation false targets (claude) | Verify | Scan after animations settle; repeat until two scans agree |

## Work, in order

1. **Truthful state and shared decisions**: decisions and finding dispositions in project files; honest statuses
   and labels; "next step" line in the panel for every status; retire merged drafts.
2. **One source of truth for a fix**: manual edits are a sketch until written into the draft; approval and Apply
   follow the draft; export and brief carry everything.
3. **Safe fixes**: Autofix without destructive restyle; compile check of drafts; auto-undo on regression; honest
   recommendations; AI fix sends what is open now.
4. **Fixes reach the running app**: swap transform for `const` components; report what was not installed.
5. **Scanner accuracy**: inert/hidden content, settled scans, keyboard checks, product rule vs WCAG.
6. **Repo handoff**: typecheck in the worktree; proposals and consolidation can be applied; combine branches;
   post-merge verification.
7. **UI clarity**: no overlapping bars; component search; clear "what next".

## Fix policies (added on request)

Many problems have more than one valid fix. `src/project/policies.ts` writes them down as **policies**: the problem,
the options, the default, and whether Autofix's rules can carry it out. The project's choices are saved in
`src/projects/<id>/review/policies.json` (toolbar › Policies).

- Autofix applies the policies its rules can carry out, and every change it reports names its policy.
- AI fix, Apply in repo and the copied agent brief include every policy's rule, so Claude fixes the same way.
- Consolidation suggestions (hand-written buttons) follow the consolidation policy.

Current policies: text contrast, faded text (token with opacity), light text on see-through surfaces, touch targets,
type sizes, hard-coded colours, radii and spacing, disabled states, image alt text, keyboard behaviour,
consolidation of duplicates, and components that ignore the theme.

Then the milestone run: fix every component through the UI in the sandbox until the canvas is clean, synced,
and verified, and record what was done in `docs/reports/e2e-remediation-results.md`.
