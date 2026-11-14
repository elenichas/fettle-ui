# Report connection, preview and component-audit retest

14 November 2026 · tested `canvas-onboarding` at `71cb638` · review branch `audit/report-preview-retest-2026-11-14`

**The app has improved materially. My rating is 7.5/10, up from 6/10 for `28505d0`.** This is a qualitative assessment of the connected-project, preview, review and export workflow, not a percentage of tests passed. Saves are more trustworthy, the phone Audit is usable, plain-page assets and module scripts work, and audit coverage is communicated more honestly. Remaining failures still prevent treating the result as a dependable complete audit in every supported configuration.

`git fetch origin` completed. There is no `origin/canvas-onboarding` branch; the latest available local branch commit was `71cb638`, containing the fixes and their response document. I created a new review branch from that commit and tested an isolated archive of it. Application source and connected product repositories were not changed by this retest. The original animated playground remains outside scope.

## What passed

| Check | Earlier audit | Retest |
|---|---|---|
| Unit tests | 47 / 5 files | **67 / 10 files passed** |
| TypeScript | Passed | Passed |
| Production build | Passed with warnings | Passed with warnings |
| Registry verification | Not separately reported | Passed |
| Existing Aspra flow reach/render checks | 66 passed | **66 passed**: 33 screen/width targets at 390px and 1280px |
| Fresh plain-page onboarding without AI | Finished with a broken preview | Finished; required relative CSS/JS loaded, interaction worked |
| Module-script fixture | Inert button; self-check passed incorrectly | Module type retained; button worked; self-check passed |
| Missing required script | Could pass self-check | Self-check now failed with `app.js could not be loaded` |
| Rejected review save | Hidden failure; decision lost | Visible unsaved alert, Retry/Discard; retry persisted and survived later full navigation |
| Malformed dispositions | Accepted, then blank workspace | Write rejected with 400; invalid disk file read rejected with 422; workspace stayed visible with recovery guidance |
| Populated agent export | 36 matching issues/tickets | 45 matching issues, index entries, JSONL records and tickets across 54 files; no missing tickets; 44 open and one intentional |
| Empty audit/export | Implied success without checks; export disabled | Explicitly says nothing passed yet; zero-issue export produced seven files with zero live coverage metadata |

During fixture/configuration changes Vite also emitted a dependency-scan warning for the unavailable Map3d repository and a React DOM deletion warning during HMR. These were not independently diagnosed as product regressions; automatic reload stability remains unverified.

The flow sweep checks reachability and visible rendering, not complete business functionality, accessibility sign-off or preview equivalence. Browser snapshot capture timed out again; interaction, DOM geometry and computed colors supplied UI evidence. This is not a full screenshot-based visual review. The build exercised available connected Aspra sources; missing other local repositories are not certified by it.

Evidence: [automated check summary](evidence/checks.json), [unit tests](evidence/unit-tests.log), [build](evidence/build.log), [flow results](evidence/flow-checks.json), [browser scenarios](evidence/browser-scenarios.json), [API probes](evidence/api-probes.json), [export consistency](evidence/export-summary.json), [onboarding](evidence/onboarding.json).

## Comparison against the original findings

“Fixed” below refers to the reported reproduction, not every possible variant of that feature. “Partial” means the original defect was narrowed but a related failure was independently reproduced.

| ID | Original finding | Retest assessment |
|---|---|---|
| F01 | Desktop removes phone failure | **Partial.** The real UI now preserves the 220px phone overflow after desktop passes; both widths are stored. Real themes still overwrite each other at the same width. |
| F02 | Rejected save looks successful | **Fixed for the tested case.** Injected PATCH 500 produced an unsaved alert; disk stayed unchanged; Retry saved the decision and removed the alert. It survived full navigation. |
| F03 | Page assets/modules break while checks pass | **Partial.** Bare relative assets, module semantics and missing-script detection now work. Mixed inline/external scripts still execute in the wrong order, and self-check passes that broken state. |
| F04 | Settlement hides another owner/worse failure | **Fixed for the reported cases.** The actual lookup function and passing regression tests preserve Alpha/Beta separation, share within Alpha, and reopen materially worse contrast. A full migration of a real historical review store was not run. |
| F05 | Stale clients overwrite decisions | **Partial.** PATCH preserves separate top-level records. Different findings under the same newly created owner bucket can still overwrite one another. |
| F06 | Invalid review state blanks the app | **Fixed for the reported shape.** 400 on malformed write, 422 on malformed disk read, visible workspace and actionable alert. This does not certify all possible schema corruption. |
| F07 | Issue identity follows encounter order | **Partial.** Reversing duplicate entries now preserves their IDs. Introducing a second same-named entry still changes the first issue's ID and tracker dedupe key. |
| F08 | Failed flow truncates healthy flows | **Fixed.** Passing tests execute the generated cleanup: healthy flow retained, failing flow truncated correctly, first-screen failure removed, one-screen flow retained. No fresh AI flow-generation run. |
| F09 | Sidebar destroys phone Audit layout | **Partial across the review workspace.** At 390px Audit starts collapsed, has no measured control overflow and retains a full-width main area. Map and User flows still clip toolbar controls. |
| F10 | API fixtures ignore query | **Fixed for active/archived reproduction.** Active gets its named recording; an unrecorded archived query gets 503 with a useful explanation, rather than the active response. Recording completeness still needs work below. |
| F11 | Connection network failure is silent | **Fixed for the tested failure.** Rejected onboarding POST displays an error and Try again, preserving the repository URL. Job recovery is implemented but was not exercised across a real long-running remote onboarding job. |
| F12 | Unchecked empty audit claims success | **Fixed for the initial-state reproduction.** Honest no-results copy, enabled zero-issue export and explicit checked-width metadata. Coverage remains limited by retained dimensions and background-check selection. |
| F13 | Priority contrast and status-tab keyboard issue | **Original cases fixed.** P2 contrast is now **5.22:1**, up from 2.89:1. Status filters use toggle buttons. Canvas tabs select with arrows and have one tab stop; focus continuity needs a follow-up below. |

## Remaining issues to address first

### R01 · P1 · Passing one real theme erases another theme's failure

The width fix works, but results are still keyed by viewport without theme identity. I configured two real appearances with `data-theme` attributes and applied `:root[data-theme="broken"] main { width:600px }`. At Phone, Broken stored one overflow failure. Switching to Safe at Phone saved zero findings and removed the failure. Audit then said **“0 open issues. Live checks from all 2 components”** and **“nothing in them needs fixing.”** The Broken appearance remained broken; no source changed between these checks.

Exclude neither real theme from results. Key measurements by the actual appearance as well as viewport, source/draft version and relevant driven state. Derive the open issue list from the current applicable measurements. The new guard against saving hypothetical variable-only palettes does not cover real appearances with attributes.

Acceptance: Broken remains an open issue after Safe passes, after desktop checks, after navigation and in an export. Expose coverage by appearance. Source: `vite.canvas.ts:1267`; evidence: `brokenTheme`, `safeTheme`, `themeAudit`.

### R02 · P1 · Two settlements can still lose one client's change

With an empty dispositions map, client A changes `alpha.first`; client B changes `alpha.second` from the same snapshot. `diffOps` emits an operation replacing the entire `alpha` bucket for each client. Both PATCH requests return 200, but only `second` remains. This was reproduced against the real endpoint, not just a pure helper. Different top-level issue records do survive, so the fix is useful but incomplete.

Generate leaf-level operations when creating nested maps, merge them on the current server value, and define conflict behavior for the same finding. Atomic file replacement protects against partial files; it does not protect against replacing an entire stale subtree.

Acceptance: two stale clients settling different findings on a previously unsettled component retain both decisions. Also exercise overlapping saves from one client. Source: `src/project/store-schema.ts:68`; evidence: `newSameOwnerBucket` in API probes and `sameNewBucket` in browser logic probes.

### R03 · P1 · Page preview still changes script execution order

A small fixture uses inline initialization, an external script, then inline finalization. The native HTML page produces **`inline-before,external,inline-after`**. The preview produces **`inline-before,inline-after`**, because it runs external scripts first and the initialization subsequently resets their state. The built-in self-check returns **`ok:true`** for this incorrect result.

The fix preserves module type and reports missing files, but runs external scripts as one group and body inline scripts afterward. Walk scripts in document order with the appropriate classic/module/defer behavior, and add an interaction or explicit readiness assertion to check behavior rather than only startup visibility. Required resource errors alone cannot certify fidelity.

Acceptance: the native and preview fixtures produce identical sequence and state; a violated readiness assertion fails self-check. Sources: `src/preview/repo-page.tsx:69` and `:79`; evidence: `scriptOrder`, `nativeScriptOrder`, [self-check false positive](evidence/script-order-check.json), [reproduction fixture](evidence/fixtures/README.md).

### R04 · P2 · New same-named entries still change issue identity

A single Card issue has ID `card.hard-coded-colours`. Add another Card entry and the existing issue becomes `card~one.hard-coded-colours`. Reversing the pair keeps each new ID stable, so the ordering defect is fixed. However, a previously Filed association under the old ID no longer matches, and the exported tracker dedupe key changes too.

Use a stable identity from the outset and migrate existing triage explicitly. Acceptance: adding, removing or reordering another same-named entry changes neither the existing issue's ID nor its dedupe key. Source: `src/project/audit.ts:201`; evidence: `identitySave.single`, `pair`, `reversed`.

### R05 · P2 · Map and User flows still clip phone toolbar controls

At 390×844, Audit had no offscreen controls and no page overflow. In Map and User flows, the fixed toolbar's Priorities control extended to x≈401, Zoom out to x≈446, Zoom in to x≈530 and Fit to x≈566. The document width still reported 390px, so checking only `scrollWidth` misses the clipping. Offscreen nodes inside a pannable canvas were excluded from this conclusion; these are toolbar controls outside the pannable content.

Wrap or collapse the theme/viewport/zoom group itself, and make detail panels fit available width. Acceptance: all toolbar controls are reachable within 390px with the default sidebar state, and opening details remains usable. Sources: `src/project/flows-canvas.tsx:184`, `src/project/map-canvas.tsx` toolbar; evidence: `mobileAudit`, `mobileFlows`, `mobileMap`.

## Further improvements and limits

- **Keep keyboard focus on the selected canvas tab.** ArrowLeft selected Map from Audit and left exactly one selected tab stop, but the remount moved focus to the document body. The keyboard handler focuses the old tab before switching canvases. Restore focus on the new tab after the canvas mounts; verify consecutive arrow presses work without tabbing back.
- **Complete API recording provenance and identity.** The serving path now matches queries and names the recording in a response header. Source review shows onboarding's recorder still skips literal query URLs and writes its old path-only names. Sanitized path/query filenames can also collide; POST bodies remain outside the signature. The current UI does not say whether it is displaying a recording. These were source-reviewed follow-ups, not a fresh backend-recording integration run.
- **Make coverage dimensions explicit.** Background checks help discover findings without opening every component, but they stop after the first usable in-place result and primarily use the first theme. The flow sweep covers two widths; the background queue is not the same coverage guarantee. Its eventual completion and failure/retry behavior were not certified in this retest. The final populated export was still partial and correctly identified its width counts.
- **Carry over the original workflow improvements:** selected issue/filter/Back state in the URL, export freshness and versioned or downloadable snapshots, useful rationales for accepted exceptions, and a clearer distinction between local preview availability and remote-sync errors. These were not completed by the fixes under review.

The 7.5/10 rating reflects a stronger everyday review experience with fewer silent failures, while retaining material weaknesses in evidence retention, shared decisions and preview equivalence. Prioritize R01–R03 before expanding reliance on an audit's “nothing needs fixing” conclusion.

No remote authentication, new AI-generated project, real backend mutation, Apply/Combine, push/merge, deployment, screen-reader session or full visual screenshot review was performed. Mutation and fault injection used disposable state. Only this report and its evidence are committed on the review branch.
