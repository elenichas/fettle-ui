# Report connection, preview and component-audit assessment

14 November 2026 · branch `audit/report-preview-ux-2026-11-14` · baseline `28505d0`

The existing React review workflow is useful: it connects findings to live components, affected screens, source locations and actionable exports. Its main weakness is trust in the results. An unchanged phone failure can disappear after a desktop check; a rejected save looks successful; and a settlement can suppress a different component's failure. New plain-page connections also have preview-fidelity problems that the existing self-check misses.

I would address result retention, persistence and preview fidelity before expanding automated fixing or treating an exported audit as a reliable project-wide backlog.

## Scope and method

This assessment covers repository connection/onboarding, project setup, component and screen previews, finding generation and triage, review-state persistence, and agent export. “Report connection” is interpreted as the connected-project workflow that supplies the review and scan findings. The animated component playground is excluded.

The initial workspace was on `canvas-onboarding`, with only two untracked `.DS_Store` files. I created the audit branch, then made a disposable application copy and a local clone of the connected Aspra repository for mutation and fault-injection tests. No fixes, commits, pushes or merges were applied to the connected product repository. Application source was not edited by this audit.

Concurrent application edits appeared during testing, including background checks and changes to Intentional/Settle synchronization. They were preserved and are excluded from this assessment. Findings describe the isolated baseline, not a verification of those unfinished edits. [Baseline hashes](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/baseline.json) confirm that the tested core files match `28505d0`.

Browser actions and DOM evaluation worked. Screenshot capture repeatedly timed out, and the native-browser fallback was unavailable. UI conclusions therefore use browser interaction, computed contrast and measured layout geometry; this is not a complete visual review of typography, spacing or polish by screenshot. Phone dimensions were tested at 390px; desktop at 1280px.

| Check | Result and meaning |
|---|---|
| Baseline unit suite | 47 tests passed across 5 files. Pure map, flow, audit and export logic. |
| TypeScript | Passed. |
| Production build | Passed, with bundle-size and ineffective dynamic-import warnings. |
| Existing Aspra flow self-check | All 66 screen/width combinations passed: 33 flow screens at phone and desktop widths. This checks reachability/rendering, not complete business behavior or accessibility. |
| Component preview smoke check | Button, Sheet, Segmented and Gate at phone/desktop rendered. Existing drafts were present; this does not mean their findings were resolved. |
| Fresh local page-project onboarding | Completed without AI, produced a project, setup metadata and a view. Its preview exposed the asset-loading defects below. |
| Data and failure scenarios | Successful triage persistence; rejected-save simulation; stale-client writes; malformed state; viewport retention; export consistency and invalid-input rejection. |

Evidence: [unit tests](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/unit-tests.log), [typecheck](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/typecheck.log), [build](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/build.log), [flow results](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/flow-checks.json), [onboarding](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/onboard.log).

## What works well

- **Findings have useful context.** The Audit lists impact, priority, fix route, reach and component status. Expanded issues include evidence, ownership, reproduction steps and acceptance criteria. Opening Sheet from the Audit correctly selected its isolated preview and Checks panel.
- **The existing React flows are reachable.** All tested flow steps reached visible screens at both widths, including booking, returning guests, stay management and concierge. This is a strong starting point for regression testing.
- **Filtering behaves predictably.** Selecting P1 showed the 14 P1 findings in the initial connected-project state. Counts, patterns and the issue list were coherent for that selection.
- **Successful review saves survive navigation.** Marking a finding Intentional updated the counts and wrote the expected record to the project store. It remained after a full document navigation. Persistence failures need a different treatment, as F02 explains.
- **Agent output is well structured.** A tested export produced 45 files: 36 issues in the JSON, index and JSONL, 36 matching tickets, and the supporting metadata/graph/decision files. It preserved the distinction between 35 open issues and one intentional issue. Every indexed ticket existed. Commit, scan time, export time and partial live-check coverage were included.
- **Some input boundaries are handled well.** Invalid repository links returned 400, duplicate project names returned 409, and exports rejected traversal paths, non-text files, empty input and unknown projects. The export path checks are a useful model for the review-state endpoints.
- **The component Checks copy sets appropriate expectations.** It states that automated passes are not accessibility sign-off and that screen-reader and full keyboard journeys need a person.

[Export evidence](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/export-summary.json) and [browser evidence](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/browser-scenarios.json) contain the observed outputs.

## Main issues

P1 means the core review can lose decisions, conceal failures or assess an inaccurate preview. P2 means a significant supported workflow or usability problem. These are priorities for this assessment, separate from priorities assigned to findings inside the application.

| ID | Priority | Area | Finding |
|---|---|---|---|
| F01 | P1 | Logic / data I/O | A desktop check replaces a saved phone failure. |
| F02 | P1 | Persistence / UX | Failed saves look successful and decisions are lost. |
| F03 | P1 | Preview / onboarding | Page previews lose required assets or module-script behavior; self-check still passes. |
| F04 | P1 | Logic | Settlements can suppress unrelated components and worse failures. |
| F05 | P2 | Shared data | Stale clients overwrite each other's review changes. |
| F06 | P2 | Data validation | Malformed saved review data blanks the workspace. |
| F07 | P2 | Identity / export | Issue IDs and triage associations change with entry order. |
| F08 | P2 | Onboarding logic | Failure in one flow truncates healthy flows too. |
| F09 | P2 | Responsive UI | An open sidebar makes the phone Audit largely unusable. |
| F10 | P2 | Preview data I/O | Recorded API responses ignore query parameters. |
| F11 | P2 | Connection UX | Network failure while adding a project is silent. |
| F12 | P2 | Audit confidence | An unchecked empty audit claims the checks found nothing. |
| F13 | P2 | Review UI accessibility | Priority labels fail contrast; status tabs lack expected keyboard behavior. |

### F01 — Desktop checking removes phone evidence

**Reproduced through the UI with unchanged source.** A disposable page contained a 600px-wide `main`. At phone width, the stored result reported `Fits the screen: 220px too wide`, and the Audit showed one P1 issue. After visiting the screen at desktop width, the saved result became `issues: 0, findings: []`; the Audit showed zero issues. The phone layout remained broken.

The result store retains one aggregate per entry and scanned commit. A later preview writes over that entry without preserving its other viewport observations. It also lacks a complete result identity for theme, source/draft version and driven state. Counting a component as “checked” therefore says little about its coverage.

**Reproduce:** connect a page with `main { width:600px }`; inspect Screens at Phone; open Audit; inspect the same screen at Desktop; return to Audit. No product-code change is required.

**Improve:** store measurements by entry, viewport, theme, driven state and code version, then derive the issue list from the applicable measurements. Rechecking desktop must not delete a current phone failure. Show which dimensions are pending or stale.

**Acceptance:** the phone issue remains open after desktop passes, after navigating away, and after reload. An export retains the phone evidence and accurately describes checked dimensions.

Sources: [result persistence](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/vite.canvas.ts:1201), [client save](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/project-canvas.tsx:337). Evidence keys: `phoneResultConfirmed`, `phoneAudit`, `desktopResultConfirmed`, `desktopAudit` in the browser evidence.

### F02 — Save rejection is invisible

**Reproduced with an injected HTTP 500 on the review-store PUT.** Marking Sheet Intentional removed its finding and changed the audit from 35 to 34 open issues. The UI displayed two intentional issues. The server still had only the earlier, successfully saved Button decision. No alert or save-error status appeared. A full navigation restored the unsaved finding.

The shared store updates its cache and React state before firing a save that is neither awaited nor checked for HTTP failure. Other review features use this same mechanism. Legacy migration also deletes its local backup before save success is confirmed.

**Improve:** provide explicit saving/saved/failed state, handle both network and HTTP errors, retain a retryable local change, and acknowledge persistence before discarding a migration backup. A failed read must not silently become an apparently empty review that can later overwrite existing state.

**Acceptance:** disconnect or return 500 while triaging; the user sees the failure, can retry, and cannot mistake the action for a persisted decision.

Source: [shared review store](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/store.ts:18). Evidence: `triageSaved` and `failedSave`.

### F03 — Plain-page previews can be inaccurate while self-check says success

**Two fixture variants reproduced.**

1. A normal `index.html` referenced `styles.css` and `app.js` by bare relative paths. Onboarding found both files but generated an empty mount map. The preview loaded its HTML while both resources returned 404. Its Run audit button had no handler. Calling the existing self-check returned `ok: true`.
2. After adding a test-only root mount to isolate script behavior, both resources returned 200. Changing the source to `<script type="module" src="app.js">` with a valid `export` still left the button inert: the preview recreated the script with an empty `type`. Self-check again returned `ok: true`. Restoring a classic script and reloading made the button work.

The asset detector only adds a mount when the original reference has a nonempty directory prefix. The preview script loader drops module semantics and resolves load errors as completion. The self-check primarily requires visible content, so static HTML can conceal failed application initialization. The no-AI page path also skips the page component/view self-check during onboarding.

**Improve:** resolve assets relative to the source document, preserve script types and execution semantics, fail explicitly on required resource errors, and require a readiness signal or meaningful interaction assertion in self-checks. Preserve known framework limitations in the setup summary.

**Acceptance:** bare relative assets and module scripts render and behave as they do in the source app. A missing required script or a runtime initialization failure produces an actionable preview error and a failed self-check.

Sources: [asset detection](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/scripts/onboard/detect.mjs:246), [file routing](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/vite.pagedraft.ts:218), [script mounting](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/preview/repo-page.tsx:64), [self-check](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/scripts/onboard/selfcheck.mjs:56). Evidence: `pageAssetsBroken`, `moduleScript`, and [page-check outputs](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/page-checks.json).

### F04 — Settling one element can hide another component's failure

**Reproduced with seeded saved findings and the real Audit UI.** Two independent owners, Alpha and Beta, each had a contrast failure on a button named Save. One was 3.1:1; the other was a worse 1.2:1. A settlement for `Contrast on button “Save”`, intended for Alpha, made the Audit show `0 open issues. Live checks from all 2 components.` Both failures remained in saved results.

Live settlements are copied into a project-wide `*` bucket. Their keys omit owner/source identity and normalize away measured values. Thus common labels collide, and a later worsening of an accepted finding also retains the acceptance.

**Improve:** identify the owning component, element/usage and check explicitly. Share a settlement across confirmed instances of that same owner; require an explicit scope choice for broader exceptions. Reopen or request review when relevant evidence or severity changes.

**Acceptance:** accepting Alpha's Save button does not accept Beta's. A materially worse failure cannot silently inherit an old waiver.

Source: [settlement identity and sharing](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/decisions.ts:47). Evidence: [owner-collision scenario](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/settlement-owner-collision.json).

## Other significant issues

### F05 — Shared review writes have no conflict protection

**API reproduction:** two clients read the same empty map. Client A saved issue A; client B saved issue B from its older snapshot. Both writes returned 200, but only B remained. The client writes whole maps, and the server replaces the whole file. Websocket updates reduce the time window but do not prevent overlapping edits or reordered requests.

Use per-record operations or revision-checked writes with a visible conflict/retry path. Verify that overlapping changes to different issues both survive. Sources: [client](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/store.ts:73), [server](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/vite.canvas.ts:1176). [Evidence](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/stale-client-writes.json).

### F06 — Invalid persisted state crashes the whole review

**API and UI reproduction:** PUT `{ "value": { "broken": null } }` to the disposable project's `dispositions` key returned 200. The workspace subsequently had an empty body and zero children in its React root. Correcting the saved value and fully reloading restored it. No recovery UI appeared.

Validate each review document on read and write, version its schema, preserve the last valid state, and add a recoverable error boundary. A bad record should return 400 with field details or quarantine that record, rather than destroy access to the project. Sources: [unchecked write](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/vite.canvas.ts:1176), [unchecked consumption](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/decisions.ts:82). Evidence: `malformedSavedState` in browser evidence.

### F07 — Issue identity depends on entry ordering

**Deterministic fixture reproduction:** two entries that resolve to Card receive `card...` and `card-2...` IDs according to encounter order. Reversing their order transfers the unsuffixed ID, and an Intentional decision attached to it moves to the other entry. Export dedupe keys inherit this instability. Components with the same name in different files create the same risk.

Use a stable source/component identity plus check identity; migrate old associations explicitly. Reordering, placement changes or adding a same-named component must not move triage or create duplicate tracker tickets. Source: [ID assignment](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/audit.ts:191). Evidence: `logicProbes.duplicateIssueOrder`.

### F08 — One unreachable flow damages successful flows

**Deterministic expression reproduction, not a new AI onboarding run:** when any generated flow has a failed screen, the emitted cleanup applies to all flows. It compares `Math.max(0, findIndex(...))` with `-1`, which cannot match. A healthy two-screen flow is sliced at `-1` and loses its last screen. The failing flow is truncated too.

Compute the index once; keep the entire flow when it is `-1`. Verify a mixed set of successful and failed flows, including an empty/one-screen flow. Source: [generated cleanup expression](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/scripts/onboard/onboard.mjs:272). Evidence: `logicProbes.onboardingTruncation`.

### F09 — Phone layout depends on manually closing the sidebar

**Browser geometry reproduction at 390 × 844:** the sidebar occupied 260px, while the audit content kept 284px left padding. The content header had only 74px width. Status controls extended to x=578; the search field extended to x=498, beyond the 390px viewport. Closing the sidebar restored a 346px content column and removed the measured overflow after the transition.

Use a collapsed or overlay sidebar by default on narrow viewports and make the content/panels adapt to available width. Test the initial experience, not only the state after a user discovers Hide canvases. Source: [Audit layout](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/audit-canvas.tsx:69). Evidence: `mobileGeometry` and `badgeContrast` (the latter also records the settled sidebar-hidden geometry).

### F10 — API recordings erase request distinctions

**API reproduction:** the same recorded `GET_api_items.json` answered both `?status=active` and `?status=archived` with the active item. Fixture selection uses the method and sanitized path, ignoring the query. Different paths can also collapse into the same sanitized filename. This can make a data filter appear implemented while previewing the wrong state.

Give fixtures an explicit request signature, including normalized query parameters and relevant body inputs, and display whether the preview uses recordings or a live backend. Return a visible “no matching recording” result for an unrecorded request. Source: [fixture lookup](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/vite.pagedraft.ts:238). [Evidence](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/fixture-query.json).

### F11 — Project connection has silent network failure

**Browser fault injection:** rejecting the onboarding POST produced an unhandled promise rejection. The panel kept its filled input and enabled Add button, with no visible failure or pending state. HTTP validation errors do display correctly; transport failure takes a different path. The start function has no catch/finally, and polling also lacks robust handling of a non-JSON response.

Show immediate pending feedback, prevent duplicate starts, catch transport/parse failures, and offer retry with the original input retained. Persist/recover a job ID so closing the panel or reloading does not hide an in-progress connection. Source: [AddProject](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/add-project.tsx:19). Evidence: `onboardingOffline`.

### F12 — “Nothing found” is shown before anything was checked

**UI reproduction:** the fresh fixture's Audit said both “No live checks yet” and “No open issues. The checks the canvas runs find nothing to fix.” Export was disabled. The green-style empty result conflates unmeasured, incomplete and complete states. Baseline coverage also counted entries that could not be rendered, so “all checked” was not always attainable.

Use separate loading, no-live-results, partial, complete and failed states. Show checked/checkable/excluded counts with reasons, and make a zero-issue coverage report exportable. The concurrent edits introduce background checking and revise the denominator; these need retesting and do not by themselves prove complete viewport/theme coverage or fix the empty-state wording.

Sources: [empty-state message](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/audit-canvas.tsx:145), [export availability](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/agent-export-button.tsx:53). Evidence: `emptyAudit`.

### F13 — The review controls need accessibility work themselves

**Measured:** P2 uses white 11px text on the orange priority background. The application's own contrast inspector measured 2.89:1, below the 4.5:1 requirement for that text. **Interacted:** the Audit status controls declare tab roles, but ArrowRight left focus and selection on Open; every tab remained a tab stop.

Darken the P2 surface or change its text color, and implement the expected tab keyboard model or use an appropriate filter-button pattern. Check focus indication and target sizes across the outer review UI as a separate test surface. Sources: [priority colors](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/audit.ts:348), [status tabs](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/src/project/audit-canvas.tsx:105). Evidence: `badgeContrast` and [keyboard probe](/Users/Eleni/Downloads/repos/data-center-prototype/motioncn/docs/reports/report-preview-audit-2026-11-14/evidence/keyboard-tabs.json).

## Improvements to the overall workflow

Make the review's lifecycle visible: connected source and scan revision, preview readiness, measurement coverage, persisted triage, and export freshness. These are separate states today, but the user receives several ambiguous “checked” and “no failures” messages. A compact project summary should make the current confidence understandable before the user opens individual components.

Preserve navigation context. Opening an issue currently puts the selected entry in React state, while the URL identifies the project/page rather than that entry. Workspace switching uses `replaceState`. Store the selected issue/component and relevant filters in the URL, preserve scroll/filter state when returning to Audit, and support browser Back. This was source-reviewed; a complete back/forward regression suite was not run.

Unify triage outcomes across Audit, component Checks and To do. At baseline, Intentional lived separately from component settlements. Concurrent work is addressing that mismatch. Retest Intentional, Filed, Settle and Reopen through every entry point, including persistence failure and the owner-collision case in F04. Require a useful rationale for an accepted exception or clearly identify it as an undocumented waiver.

Improve connection recovery and provenance. Show when a local repository has no remote rather than presenting only a raw `git fetch` error. Distinguish local preview availability from remote synchronization. Before expensive onboarding work starts, surface its dependency-install/AI requirements and supported stack assumptions; do not require a user to infer them from a failed job.

Make export a reviewable snapshot. Keep the existing schemas and ticket structure, add measurement/version coverage and unsaved/error state, and write exports atomically. Offer a download/open action alongside copying a local directory. Preserve the ability to export an empty audit as evidence of what was checked. The existing implementation replaces the last export, so timestamped or explicitly versioned output would improve comparison and recovery.

There is also a minor rendering artifact: an issue on a project with no flows shows a literal `0` after Open, caused by rendering the numeric result of a conditional expression. It appeared in the phone fixture's audit row. Use an explicit boolean condition.

## Suggested order of work and verification

1. **Protect trust in evidence:** retain viewport/state results, scope settlements by owner, make saves acknowledged and recoverable, and validate persisted data. Re-run F01, F02, F04 and F06 after each change.
2. **Protect preview fidelity:** fix relative asset mapping and script semantics; fail self-checks on initialization/resource errors. Add request-specific recording tests and the mixed-flow truncation fixture.
3. **Protect shared review state:** use stable identities and conflict-aware writes; test two stale clients changing separate findings and the same finding.
4. **Finish the review experience:** truthful coverage/empty states, narrow-screen defaults, accessible status/priority controls, connection retry and durable navigation.

Keep the 47 existing unit tests and the flow sweep. Add focused integration tests for the failures above: pure unit success did not exercise browser-to-disk saves, malformed documents, real asset loading or result retention across visits. Strengthen the self-check before expanding the number of screens it certifies; this audit demonstrated that its `ok` can coexist with broken application behavior.

## Limits and handoff

Fresh remote cloning/authentication, a new AI-generated specimen/flow run, monorepo selection, real backend writes, branch Apply/Combine, pushes/merges, hosted deployments and full assistive-technology testing were not exercised. The local onboarding fixture used `--no-ai`; existing generated React flows supplied the reachability sweep. API mutation and fault injection used only disposable state.

The production build succeeded, but warnings indicate an opportunity to reduce initial code loading. The original dev server and original connected repository were left in place. Test servers and audit-owned browser tabs are closed at handoff. Only this report and its evidence are committed by the audit; concurrent application changes remain outside the report commit.
