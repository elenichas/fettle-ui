# Report, preview and component-audit workflow review

**Date:** 14 November 2026  
**Report branch:** `audit/report-workflows-report-2026-11-14`  
**Isolated report worktree:** `../motioncn-workflow-audit-report` (relative to the original app checkout). Report and evidence are uncommitted; no application files were changed in this worktree.  
**Verdict:** Useful for interactive investigation, but not yet reliable enough for an unattended audit-to-agent handoff. The main blockers are a real export failure, onboarding recovery, and exports that do not distinguish unsaved decisions from confirmed state.

## Scope and provenance

Reviewed the repository/project connection → component preview → audit → triage → export workflow: UX, UI, functionality, logical consistency and data I/O. The animated-component playground and animation quality are excluded. Project component frames were used only to verify preview/checks integration.

The working tree was already dirty. No application fixes, commits, pushes, real-project triage changes, or Apply/Combine operations were made by this audit. Initial browsing can trigger the application's normal background result collection. Subsequent writes, corruption tests and exports used a disposable app copy and a local clone of the Aspra source repository, with its remote removed to prevent pulls or pushes.

Development continued during this audit, including a switch of the shared checkout and new commits. The original audit branch was created at `e927400`; the final report branch was created from `b39bcd6ec2e16708b42a95b815d98fef9dccdd57`, preserving the current uncommitted work. Latest findings were rechecked against a second frozen copy of that commit plus the working-tree changes. Initial evidence is retained, but superseded observations are **not** presented as current defects.

- Latest source delta: [latest-source-at-freeze.patch](evidence/latest-source-at-freeze.patch); source identity: [latest-source-hashes.txt](evidence/latest-source-hashes.txt).
- Latest browser checks used Chrome/Playwright at 1440×1000 and 390×844. The shared preview browser could evaluate the app, but repeated screenshot timeouts required a Playwright fallback.
- The configured Aspra project supplied real review data, previews and flows. Its intentionally disconnected sandbox remote is a test condition, not a product connection failure.
- Existing reports were read for context; findings below have new evidence or are explicitly marked source-review risks.

## What works well

1. **The audit has useful information architecture.** Priority, impact, kind, component/file search, patterns and issue details make a large findings list navigable. A no-match search produces an explicit empty state, not an apparent clean audit. New URL-backed search survives reload.
2. **Findings link to implementation and context.** Issue details expose the source location, affected screens, reproduction steps and acceptance criteria. Opening the Sheet finding reached its preview and Checks panel, with the draft clearly labelled “Fix drafted · not approved” and “LIVE CHECKS · THE FIX.” The three-width action produced three preview frames.
3. **The UI distinguishes important kinds of evidence.** Review notes, automated failures, manual visual checks, draft fixes and non-rendered entries are not simply presented as equivalent passes. The Checks panel explicitly says automated checks are not an accessibility sign-off.
4. **Review storage has meaningful protections.** Invalid shapes and invalid operations return 400. Corrupted stored JSON returns 422 on read and 409 on PATCH without overwriting the corrupt file. Two simultaneous updates to different triage records both survived.
5. **Save failures are visible and recoverable.** A simulated 503 produced an explicit unsaved warning with Retry and Discard. Discard restored the saved state. Empty intentional-exception rationales are blocked. A real intentional decision persisted through reload in the first sandbox.
6. **The export transport works for valid paths.** A simple export wrote two files, created a version, and downloaded a nonempty gzip archive with the expected attachment header. Traversal paths were correctly refused. This is a transport pass, not a pass for the real generated report—see F01.
7. **Recent UI improvements are worthwhile.** Mobile issue details remain readable, the export popover now fits the viewport, filters persist in the URL, and remote-sync errors explain that the local copy remains available. These supersede problems seen at the start of testing.

## Main issues

### F01 — High: a real project report cannot be exported

**Category:** feature functionality / data output. **Status:** reproduced in both frozen versions, including the latest.

**Steps:** Open Aspra → Audit → Export for agents. The server responds with:

```text
refused path: tickets/field~place-components-aspra-shared-tsx-field.keyboard.md
```

The audit generates issue IDs containing `~` for in-place components. `ticketPath()` in `src/project/agent-export.ts:27` puts the ID directly into a filename, while `safeExportPath()` in `src/project/export-paths.ts:8` rejects that character. One such issue rejects the entire report. The error is shown, but its raw internal filename does not give the reviewer a useful recovery action.

**Evidence:** [latest-export.txt](evidence/latest-export.txt), [latest-mobile-export.png](evidence/latest-mobile-export.png), [latest-api-probes.json](evidence/latest-api-probes.json). A separate API request using the actual generated filename returned 400; ordinary filenames returned 200.

**Improve:** Define one collision-safe filename encoding shared by the producer and validator, retaining the original issue ID inside the documents. Validate the generated bundle before submission and explain failures in user terms. Do not remove traversal protections.

**Acceptance:** A populated Aspra export succeeds; every index ticket resolves; IDs containing placement delimiters, Unicode, long names and punctuation are covered by round-trip tests; unsafe paths remain rejected. Add a fixture with a real in-place component ID—the current export tests miss this case despite passing.

### F02 — High: a missing onboarding job traps “Add a project”

**Category:** connection UX / logical recovery / input state. **Status:** reproduced on latest source.

**Steps:** Store an onboarding reference in the browser whose job no longer exists, reload/open Add a project, and wait through eight polling attempts. The endpoint returns HTTP 200 with `null`, but the UI says:

```text
The dev server is not answering. It may be restarting; this keeps checking.
```

There is no repo input and no Start again button. Closing and reopening the panel reads the same saved job. This can arise after state cleanup, changing server environments, or losing job files—not only through manual fault injection.

`src/project/add-project.tsx:34` treats missing jobs like transport failures and keeps polling. The input is hidden whenever an ID exists; reset is offered only for a returned failed job. The healthy server is incorrectly blamed.

**Evidence:** [latest-stale-onboarding.txt](evidence/latest-stale-onboarding.txt), [latest-stale-onboarding.png](evidence/latest-stale-onboarding.png), [latest-browser-observations.json](evidence/latest-browser-observations.json). The test found zero repo inputs and zero Start again buttons.

**Improve:** Distinguish missing/expired jobs, unavailable servers and running jobs. Always offer “Forget this job / start again”; retain the URL for retry. Add bounded polling or an explicit paused state, and announce status changes accessibly.

**Acceptance:** A missing job explains what happened and allows a fresh connection without clearing browser storage manually. A temporary server outage still resumes a real job correctly.

### F03 — High: export treats failed-to-save triage as confirmed evidence

**Category:** logical consistency / data integrity. **Status:** latest payload reproduced with injected save failure; actual publishing remains blocked by F01 for this dataset.

**Steps:** Mark the Sheet issue intentional while PATCH to the review store returns 503. The UI correctly warns that the decision is unsaved. Click Export for agents. Export remains available and the outgoing report says that issue is `intentional`, includes the new reason, and reduces the open count. Its metadata contains no unsaved/pending state warning.

The issue is not optimistic editing itself: the warning works. The problem is using optimistic browser state as a durable report without qualifying it. Another reviewer or a reloaded page can disagree with the report. `src/project/agent-export-button.tsx:23` builds from the current audit without consulting store save/load status.

**Evidence:** [latest-unsaved-export-summary.json](evidence/latest-unsaved-export-summary.json), [latest-unsaved-export.txt](evidence/latest-unsaved-export.txt). The unsaved reason was “Audit test: failed save must not become durable evidence.” The latest real export response was still F01's 400, so this test does **not** claim an invalid report was successfully published.

**Improve:** Wait for confirmed writes before exporting, or require an explicit “Export local unsaved snapshot” choice and include durable provenance/warnings in every format. Block or qualify export when shared review state failed to load as well.

**Acceptance:** With a failed or pending save, an ordinary export cannot silently present the tentative decision as saved. Retry, Discard and successful export all produce consistent counts and decision states.

### F04 — Medium: coverage and background progress are not a dependable completion signal

**Category:** audit confidence / UX / data input. **Status:** coverage ambiguity observed; background write handling is a source-review risk, not a completed fault-injection test.

The latest summary reported **51 of 59** components checked, but width counts accounted for only **18** components: Frame 4, Phone 13 and Desktop 1. Theme coverage likewise named only 18. Existing results without width/theme metadata still count toward the headline; the UI does not identify them as “legacy/unknown coverage.” It also says the remaining components are being checked in the background without distinguishing queued, excluded, failed or timed-out work.

Source review adds two concerns:

- `src/project/audit-data.ts:108` includes screen entries in its checkable denominator, while `src/project/background-checks.tsx:101` excludes IDs beginning `screen-` from its queue. An unvisited screen need not be picked up by that background process.
- `src/project/background-checks.tsx:135` does not check the result-save response's `ok` status. Progress advances before persistence, and network errors are swallowed. The UI can finish a check without having retained its evidence.

**Evidence:** [latest-audit.txt](evidence/latest-audit.txt), [latest-unsaved-export-summary.json](evidence/latest-unsaved-export-summary.json), source snapshot. The observed summary alone is not proof that every queued check stalled.

**Improve:** Show a coverage matrix by component, state, width, theme and version, including unknown historical coverage. Separate measured, persisted, queued, failed, unseen and manually required states. Make all denominators match the actual queue or explain exclusions. Treat failed result saves as retryable failures rather than completion.

**Acceptance:** Coverage totals reconcile; every unchecked entry has a reason/action; a 500 on result persistence is visible and retryable; “complete” means evidence was actually retained.

## UI and UX improvements, in priority order

- **Make the primary path explicit:** Connect repo → verify preview → inspect coverage → triage → export. The current feature set is powerful, but it asks users to infer that sequence from several surfaces.
- **Keep report provenance visible:** show the reviewed commit, measurement timestamp, local changes, preview/draft mode and data source near the report heading—not only deep in exported metadata or tooltips.
- **Use clear action names:** list-row “Open” can read like the adjacent Open status. Prefer “View component” or “Inspect,” with accessible names including the component. This also helps keyboard and screen-reader navigation.
- **Keep deep-linked issue headings visible:** the latest mobile expanded-issue screenshot lands in the description beneath a tall sticky filter bar. Use a scroll offset/anchor that preserves the issue title and priority; provide a compact/collapsible filter strip on small screens.
- **Make grouping reflect the filtered result:** an earlier search showed a pattern title mentioning six components while only one issue matched. Latest wording similarly names a first component in the group heading. Prefer “Keyboard access — 1 of 7 matching components” and a group-level description.
- **Clarify coverage rather than simply shrinking counts:** excluding unseen components from the checked denominator is reasonable only if unresolved/unseen coverage remains prominent and carries into exports.
- **Offer a clear data provenance indicator in previews:** real backend, recorded response, fixture or generated sample data; do not imply that rendering a specimen certifies real application transactions.

These are usability recommendations, not claims of a completed WCAG or assistive-technology audit. The latest mobile popover overflow and search-refresh issues seen earlier are resolved and should not be reopened from the older screenshots.

## Validation results

| Area | Outcome | Evidence / qualification |
| --- | --- | --- |
| Latest automated logic suite | PASS: 86 tests, 12 files | `latest-unit-tests.log` |
| Latest TypeScript check | PASS | `latest-typecheck.log` |
| Latest full build | PASS with bundling warnings | `latest-build.log`; warnings include chunk sizing/dynamic imports |
| Initial automated suite | PASS: 71 tests, 10 files | Historical baseline only |
| Invalid repo input | PASS: 400, actionable message | `latest-invalid-repo.txt`, `latest-api-probes.json` |
| Existing project preview → Checks | PASS | `component-checks.png`; first frozen version |
| Three-width preview action | PASS: three specimen frames | `component-multiwidth.png`; first frozen version, not a full visual audit at every width |
| Search survives reload | PASS on latest | `latest-browser-observations.json` |
| Real generated report export | FAIL | F01 |
| Valid simple export + version download | PASS | `latest-api-probes.json`; synthetic transport payload, not the full report |
| Invalid review shapes / operations | PASS: 400 | `latest-api-probes.json` |
| Concurrent different-record saves | PASS: both retained | `latest-store-integrity.json` |
| Corrupted saved JSON | PASS: 422 read, 409 PATCH, original preserved | `latest-store-integrity.json` |
| Save failure warning / Discard | PASS | `latest-unsaved-export.txt`; report payload consistency fails separately |
| Intentional rationale / reload persistence | PASS | Latest rationale guard; persistence in first sandbox: `persisted-triage.txt` |
| Missing onboarding job | FAIL | F02 |
| Latest mobile export popover | PASS: contained in viewport | `latest-mobile-export.png`, `latest-browser-observations.json` |

## What was not certified

- A fresh remote repository's complete clone/install/AI-generated-preview onboarding; private authentication; monorepo selection end to end.
- Production deployment of project workflows. The build passing is not proof that dev-server APIs are available in a hosted static build.
- Full user-flow playback, every component/theme/width combination, the Map's complete graph, or pixel equivalence with the real app.
- Real backend writes, recording/replay equivalence, API response fidelity, credential handling, or security hardening beyond the listed input/path probes.
- Apply/Combine, generated fixes, branch merges/pushes, and a real screen-reader session.
- Same-record concurrent-write conflict resolution, server interruption during an export, or result-save failure recovery end to end.

## Recommended next work

1. Fix F01 and add real-ID export contract tests; this directly blocks the core handoff.
2. Fix F02 and F03 before treating onboarding/report generation as robust workflows.
3. Reconcile coverage and persist-result errors (F04), then add end-to-end regression coverage spanning connect → preview → triage → export → reload.
4. Test a fresh React repo and a plain-page/API-backed repo with disposable data; verify fixtures/recordings are visibly labelled and source-equivalent.
5. Run a focused keyboard, screen-reader and mobile usability pass on the workflow UI, not the animated playground.

The deliverable is this report and supporting evidence. Application changes already present or arriving during the audit belong to the ongoing development work and were left intact.
