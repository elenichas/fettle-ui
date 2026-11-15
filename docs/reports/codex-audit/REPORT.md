# Aspra Milos: design engineer workflow audit

13 November 2026 · Isolated investigation · **Not ready for accessibility sign-off**

## Decision

I could inspect screens, trace elements to source components, edit styles, run Autofix and AI repair, approve drafts, and create local commits in the connected Aspra repo. The app supports a useful review and prototyping loop. I could not reliably clear accessibility review or treat the resulting library as an accessible, synchronized source of truth.

The main blockers are substantive: approved Button fixes do not appear in real screens; manual-only fixes cannot be applied; manual edits are omitted from code handoff; Autofix can damage a working component; and “verified” does not depend on passing checks. Library placement and review decisions can advance independently of implementation and accessibility validation.

This report records successful attempts as well as failures. I deliberately retained unresolved examples rather than approving everything to make Review empty.

## Isolation and method

- App starting commit: `17afa9b` (motioncn). Connected Aspra starting commit: `43bdc146f61d9cecbb44330d6c0f53fba299ff34`.
- Separate Git clones: `/Users/Eleni/Downloads/repos/aspra-ui-investigation-20261113/motioncn` and sibling `arden-house-mobile`. Branch for this investigation: `audit/design-engineer-20261113`.
- Copied the app's existing uncommitted `vite.config.ts` patch into the isolated app. Existing drafts, placements and scan data were retained. Gate, Button, Sheet, Segmented and feedback drafts were **already present**; they were not invented during this audit.
- Tested the isolated app on port 5183. Its connected repo, draft writes, watcher and application worktrees all point inside the investigation directory. No changes were pushed or merged into either original repo. The original app acquired other concurrent changes during the session; I did not edit those files.
- Primary tests used exposed UI controls. Browser locator clicks became unreliable; some timed out after succeeding, and the fallback browser host was unavailable. For the remaining canvas actions I activated the same rendered controls or frame pointer handlers through DOM events. I did not write draft source directly to make a failed UI operation appear successful.
- Supplemental test harness used the app's own flow definitions, preview renderer and navigation driver. Independent axe-core **4.14.0**, WCAG 2 A/AA, 2.1 AA and 2.2 AA rules ran against the rendered DOM after navigation settled. This supplements the UI journey; it does not substitute for keyboard tests.
- Coverage: all **7 mapped flows / 33 screen instances** at **390×844, 768×1024 and 1280×800** (99 baseline checks); all 18 curated component specimens plus incoming GuestFeedbackPanel at phone width; five existing draft specimens; five targeted checks with approved fixes. Manual keyboard tests covered original and fixed Segmented, original/existing-draft Sheet, and repaired Sheet.
- TypeScript passed for motioncn and, separately, each of the three generated Aspra branches. The app itself did not run these branch checks. Its TypeScript configuration excludes draft files.

## The Gate journey

1. Open User flows → Book a first stay → Gate. Initially the UI displayed **3 a11y warnings**.
2. Select the screen. The panel correctly explains that these are contrast estimates over a photograph/gradient: **“No failed checks”**, with a manual inspection recommendation. They are not three proven WCAG violations. Repeated settled scans produced two or three warnings, so the exact count is not a stable sign-off metric.
3. Click the paragraph. The ownership trail correctly identified **Gate → Shell → AspraApp**. Open led to Gate on the Components canvas, under Screens.
4. Gate already had a draft with a darker scrim, darker navigation surface, stronger text and focus styling. Its standalone preview includes extra demo text and a fixed-height wrapper, so it is not geometrically identical to the running screen.
5. Run Autofix. It changed the heading from 40px to the configured 38px scale and added disabled styling. It saved a version and reported two changes. These are not proof of solving photographic contrast.
6. Approve fix → See it on the screen. The flow loaded `fixes=screen-gate` and rendered the approved replacement. This round trip **works for Gate**.
7. Apply in repo created `canvas/screen-gate`, commit **5454f77**, changing `components/aspra/entry/gate.tsx`. Props and caller behavior stayed compatible. Independent TypeScript check passed.

**Where should the fix live?** Gate owns its scrim, text styling and hand-written navigation buttons. Fix this screen component, not every Button primitive. The original live ownership trail helped make that distinction.

**Can the warnings be cleared confidently?** No. Approved flow rechecks still produced two warnings on phone and zero on desktop. axe found no definite Gate violation, but photo contrast remains a manual verification task. The UI has no recorded “reviewed by eye” disposition tied to width, image, state and draft version. A darkened image is an improvement, not a demonstrated guarantee for every photo crop, loading state or viewport.

## Attempts and outcomes

| Attempt | Observed result | Assessment |
| --- | --- | --- |
| Trace Gate text from a flow | Correct source ownership and link to Gate draft | Works |
| Gate Autofix, approve, preview in flow, apply | Draft and local repo commit created | Works, with contrast verification limits |
| Inspect and manually recolor Button | Live specimen changed to `rgb(28, 87, 245)` and JSON saved | Works locally |
| Apply Button with those manual edits | Code draft committed and four callers renamed; manual colors/border omitted | Incomplete handoff |
| Preview approved Button in a real screen | Journal small buttons remained `h-9`, **36px**, though draft uses `h-11` | Propagation broken |
| Manual-only IconButton edit → approve → apply | Enabled Apply returned **“There is no draft to apply. Fix it on the canvas first.”** | Blocked |
| Segmented original keyboard test | ArrowRight left focus and selection on During; every radio was tabbable | Real keyboard defect |
| Segmented existing improved draft | ArrowRight selected/focused Evening; one roving Tab stop | Works |
| Autofix that improved Segmented draft | Generic card replaced the track; duplicate className added; two live failures appeared | Regression |
| Undo Segmented Autofix | Prior source restored and live checks returned to passing | Recovery works; result summary remains stale |
| Inspect original/existing Sheet draft | Focus stayed on body; Tab could leave dialog; existing draft also lost modal placement | Real defects |
| AI repair Sheet with explicit behavioral instruction | Working focus management and modal geometry produced | Works in tested case |
| Repaired Sheet keyboard | Focus enters Close; Shift+Tab wraps to Save; Tab wraps to Close; Escape closes; focus restores to Open sheet; background inert clears | Manual check passed |
| Apply repaired Sheet | `canvas/sheet`, commit **0320ed6**, source TypeScript passed | Works locally |
| Review proposal → Approve and add | StatusPill proposal moved to Components › Status | Canvas placement works |
| Apply that promoted proposal | Apply disabled: no draft/source materialized | Missing implementation step |
| Download decisions.json | Four decisions and available TSX drafts exported | Works, but export omits manual edits and live scan evidence |
| Concierge “Fresh towels, please” | Local fallback answered and offered Send to housekeeping | Partial preview works; manifest's blanket “sending fails” note is inaccurate |

The Button branch is **c1c4977**. It changed the Button implementation in `ui.tsx`, added loading/aria-busy/disabled behavior, enlarged small buttons and retained sulphur as a sea alias; four callers were renamed. It explicitly reported that it had not run type-check/build. I ran TypeScript independently and it passed.

## Blocking findings and reproduction

### F01 · Approved Button does not propagate into flows — high

Approve the existing Button draft. Open a real preview with `fixes=button`, go to Journal and inspect “Show the recipe” and “Send me the letter.” Both remained **36px** with the original `h-9` classes. The draft specimen has 44px small buttons.

`canvasSwap` in `vite.canvas.ts` wraps top-level `function Name` declarations. Aspra Button is `export const Button = React.forwardRef(...function Button...)`, which that transform misses. The specimen's Parts context can still replace Button, producing a convincing standalone preview while the running app keeps the old code.

**Needed:** support supported declaration forms using an AST/module-aware transform, test the actual usages, and report which approved replacements were installed rather than assuming all succeeded. Evidence: `evidence/button-flow-propagation.json`.

### F02 · Manual-only fixes cannot reach the repo — high

Select IconButton → Actions → Manual edit → pick Close → Background sea-wash → Approve fix → Apply in repo. The UI calls it Approved and offers an enabled Apply button, then the backend rejects it because no `.tsx` draft exists. The saved `.manual.json` is not accepted as an applyable fix.

**Needed:** materialize style edits into a source draft, or require an explicit conversion step before approval/application. Do not present an enabled operation that cannot consume the saved fix. Evidence: `evidence/manual-only-apply-error.png` and the retained IconButton manual JSON.

### F03 · Approved manual changes disappear during application/export — high

Button's specimen had an existing outline-border adjustment. I added sea background to the first primary specimen. The view changed and two edits were saved. Apply succeeded, but the committed Button still uses bg-ink and the old outline classes. The `/apply` prompt reads the TSX draft, not the manual JSON. The downloaded decisions file also carries only TSX code.

The Manual UI does say edits remain data until an AI fix writes them into code, but approval and application do not enforce that prerequisite. A successful apply can therefore communicate a different design than the reviewer approved.

**Needed:** include manual edits in a versioned, source-aware handoff and show their scope. Current nth-child selectors describe a specimen location, not a stable component variant or source element. Displaying an inspector contrast badge without recalculating it is another problem: after the sea change it still showed the previous 19.56:1 figure.

### F04 · Autofix can damage an accessible component — high

Run Autofix on the existing Segmented draft. It removes the grid/track styling and inline column layout, substitutes the generic card recipe, and inserts a className before an existing expression-valued className. The dark-on-light demo becomes almost unreadable; the UI reported two remaining failures. Undo restores the original draft.

**Needed:** syntax-aware edits, preservation of layout/behavior, compile validation of drafts, and before/after checks that block or roll back a worsening result. Ordinary app typecheck is insufficient because `tsconfig.json` excludes `src/projects/*/drafts`. Evidence: screenshot and both versions in `evidence/segmented-history.json`.

### F05 · “AA pass” and “verified” overstate what was checked — high

The custom scanner checks contrast estimates, target size, simple names/focusability and overflow. It does not test radio/tab keyboard behavior, modal focus trapping, focus restoration, or ARIA parent/child relationships. Both original Segmented and original Sheet could show no automated failures while failing keyboard tests.

Across the baseline flow matrix, axe reported violations on **13/33 phone, 13/33 tablet, and 11/33 desktop** screen instances. **Five, five, and three** respectively had zero failures in the custom scanner. These are repeated screen instances, not unique root-cause counts. Contrast analysis also has incomplete cases; zero axe violations does not certify accessibility.

A direct probe of `statusOf` with `applied.merged=true`, four failed live checks and an unresolved review issue returned **verified**. This is a source/model verification, not an actual merge performed during the audit. The `/applied` endpoint determines merged state through Git ancestry; `statusOf` does not require a fresh scan or passing tests. Several non-library helpers are also described as “In library” when they have warnings but no issue-level note (for example StatusPill in a screen file).

**Needed:** say “No failures in these automated checks”; distinguish manual checks, skipped/unrendered checks and incomplete contrast; bind approval and verification to a particular source/draft hash, width/state matrix and successful validation result.

### F06 · Library promotion is placement, not implementation — high

Review → StatusPill full set → Approve → select Components › Status → Approve and add. The proposal leaves Review and appears in the library, but it still has no source draft, so Apply is disabled. Review can appear more complete without a working implementation handoff. For an existing local component, approval also does not itself extract it into the configured shared `ui.tsx` library.

**Needed:** explicit separate states for canvas placement, approved design, source implemented, branch validated, merged, and verified. Provide a “Create source draft from proposal” action and an extraction/promotion workflow for local helpers.

### F07 · Accessibility findings and review notes cannot be responsibly closed — medium/high

Gate's uncertain contrast needs an evidenced manual disposition, not an arbitrary approval. Static review notes continue to describe the original code below fixed specimens, while live scans and “Still open” apply to a different version. Segmented Undo restored code but left the last Autofix change list visible. The app has no per-finding state for false positive, accepted product rule, manually verified, fixed and rechecked, or inaccessible to this preview.

**Needed:** a finding lifecycle with owner, evidence, criterion, source version and verification method. Review completion must mean those findings were resolved or explicitly scoped out, not just approved/placed.

### F08 · Primitive guidance mixes product requirements and WCAG levels — medium

Aspra's product requires 44px targets. WCAG 2.2 AA 2.5.8 uses 24 CSS pixels with exceptions; 44px is the stronger 2.5.5 enhanced target. A 36px Button or Segmented target is below the product rule but not automatically an AA failure. The 12px minimum is a readability/product rule, not a universal WCAG font-size threshold. Some UI fix guidance says all targets need 44px even where the live scanner uses 24px.

**Needed:** label product rules separately from normative AA failures. Keep the 44px recommendation, but explain why a green live badge and an open product-rule issue can coexist.

### F09 · Repaired modal exposes scanner false positives on hidden background — medium

With the repaired Sheet approved, axe found no violations on the targeted Your stay, Profile and Add-to-day screens, while the canvas still reported Today/AskNefeli contrast failures behind the inert modal. The scanner filters geometry/opacity but does not exclude inert/aria-hidden ancestors. This can keep review red for content that is not currently exposed, while also missing modal behavior.

**Needed:** scan the accessible active surface, and track background-state checks separately. The underlying AskNefeli contrast defects remain real when Today is exposed; this is a context/attribution problem, not permission to ignore them.

### F10 · Repo handoff stops before integration and combined verification — medium/high

Each Apply created a separate branch from origin/main. Button and Sheet both change `ui.tsx`; one branch does not incorporate the other. No UI handles their combined integration, conflicts, PR creation, checks or merge. The app offers shell commands for push/PR creation and an “Open branch” link. That is a useful handoff, but it requires an external engineering step.

**Needed:** a reviewable combined patch/branch workflow or explicit integration queue, source diff, draft compile checks, accessibility regression tests, and a reliable post-merge rescan. No remote PR or merge was attempted here.

### F11 · Coverage and preview limits prevent “all flows” sign-off — medium/high

All mapped happy-path screens were reached, but this is not all product behavior. Nine transitions are explicitly unmapped: after-stay phase switch; return to Today; profile from TopBar; profile from SideNav; back to booking find; concierge rebook; Journal recipe sheet; Plan rebook; and Today 3D tour. The 3D suite tour is stubbed/excluded. `/viewer` and the unused kit are not rendered. Backend concierge replies are not run by Vite; a tested local fallback worked. Loading, errors, empty/invalid forms, offline/retry, all preference combinations and all keyboard routes are not exhaustively modeled.

**Needed:** a state/transition coverage ledger; editable scenarios and fixtures; branch/exit/error states; service mocks and real-app integration tests; and explicit “not tested” status for omitted behavior. Local helpers such as Toast and SideNav can be absent from the chosen preview width/state, so a missing render must not imply a pass.

### F12 · Canvas navigation interferes with review — medium

At the initial 1280×800 viewport, Gate's floating approval bar sat beneath the top toolbar after focusing the frame. Zooming out allowed progress. In the large Components page, fitting/zooming sometimes left the desired frame outside the visible area. Browser automation timeouts compound this, so I am not assigning every failed click to the product. The visible overlap and the lack of a dependable keyboard-selectable component list still made the workflow harder than necessary.

**Needed:** reserve toolbar space, keep selection actions visible in the detail panel, and provide searchable/list navigation plus keyboard access to every frame and review action. Test the canvas editor's own accessibility separately from the embedded app.

## Actual Aspra issues found

- **AskNefeli:** definite insufficient contrast in Today contexts. axe measured approximately **3.55:1** for secondary text and **4.32:1** for prompt buttons where 4.5:1 is required. The live scanner also reports these. Fix the local AskNefeli component's text/surfaces, then verify all Today phases. Its existing draft remained unresolved during this audit.
- **Mobile/tablet TabBar:** `ul role=tablist` retains `li` wrappers without appropriate presentational treatment. axe reports required-child/parent and listitem failures. Fix semantics and the keyboard model together in TabBar, not Button. The custom scanner misses these relationships.
- **Scrollable content:** returning guest trip cards and Today horizontal content produce scrollable-region-focusable failures. Provide keyboard access and a comprehensible scrolling region. Verify at the widths where horizontal scrolling exists.
- **Segmented:** original lacks expected arrow-key selection and roving tabindex. Existing improved draft solves the tested arrow-key case; retain it and avoid the destructive Autofix transformation.
- **Sheet:** original focus management is missing. AI-repaired draft and local branch fix the tested simple modal journey. Nested/modal-switching, dynamic controls, exit animations and assistive-technology behavior still require regression tests.
- **GuestFeedbackPanel:** original has definite contrast and missing image-alt failures, tiny text, clickable non-semantic elements and off-brand styling. The existing draft improves structure, labels, colors and states, but its custom star radios still lack arrow-key/roving focus behavior. Its multi-option demo also produced incomplete duplicate-ID/contrast checks. A visually improved passing specimen is not sufficient approval.

## What can be signed off now?

I can sign off that the tested Gate source round trip and repaired Sheet keyboard demo work, that local application creates reviewable Aspra commits, that Segmented Undo recovers the previous draft, and that library placement/export actions function within the limits above.

I cannot sign off the whole app, clear all Review entries, or certify the library. Before using this as an accessibility remediation tool, prioritize F01–F06: propagation, manual handoff, safe Autofix, honest verification and source-backed library promotion. Then add an explicit manual-check workflow and coverage ledger.

## Deliverables and reproduction

- [Full baseline flow matrix](FLOW-MATRIX.md), [raw flow results](evidence/flow-audit.json), [component results](evidence/component-audit.json), and [approved-flow results](evidence/approved-flow-audit.json).
- [Final downloaded decisions export](evidence/aspra-decisions-final.json) and [application records](evidence/applied-branches.json). The final export includes five decisions, including the failed manual-only IconButton attempt. The earlier four-decision download is also preserved. Neither export carries manual edits.
- Patches for the three local Aspra commits are in `evidence/aspra-gate.patch`, `evidence/aspra-button.patch`, and `evidence/aspra-sheet.patch`. These are separate candidates, not a conflict-resolved combined release.
- Screenshots and version history live in `evidence/`. They document failures, not an accessibility certification.
- [Runner instructions](README.md). The harness is test infrastructure in this isolated repo; it was not added to the original app.

No real screen reader session, physical mobile device, browser engine matrix, full color-theme matrix, 200–400% zoom/reflow matrix, backend integration, remote PR checks, or exhaustive error-state test was completed. All measurements describe the preview environment and scenarios recorded in the evidence.
