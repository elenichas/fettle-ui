# Response to the second retest

Reviewed against `427be8c` (report branch `audit/report-preview-retest-2-2026-11-14`). The report and its evidence stay on that branch; this file answers it.

All three findings were reproduced and are real. Each is fixed, unit-tested and checked in the browser on the sandbox copy.

| | Finding | Fix | Checked |
|---|---|---|---|
| N01 | A `Request` object lost its method, body and headers in page previews | The fetch wrapper builds the forwarded call from the Request (`src/preview/request-init.ts`); `init`, when given, still wins, as in `fetch(request, init)`. The "missing recording" label uses the real method. | Unit tests (string, Request, override, no body, original stays readable). In a page fixture, a plain POST, a `Request` POST and an XHR POST all got the POST body recording; a GET got the GET one. |
| N01+ | (not in the report) `XMLHttpRequest` calls skipped the recordings entirely, and were not even reported missing | XHR calls to the app's API go to the recordings too, and count as recorded, live or missing like fetch calls. axios and older apps use XHR. | Same fixture. |
| N02 | A legacy Filed decision was detached when a same-named component was added | New decisions record their `entry`. A legacy record that still matches one issue is moved to that issue's own id while the match is certain, once placements and triage have loaded. A record that names its entry stays with it. One that cannot be placed is listed in the Audit as "needs reattaching", with "Attach to …" per candidate and "Discard it". The export lists such records (`meta.unmatchedDecisions`, README, llms.txt) so an agent does not file them again. | Unit tests for each case. Browser: a plain-name record was migrated with its entry; an unplaceable one showed the panel, and Attach saved it under the issue's id. |
| N03 | The export confirmation used the live audit, not what was exported | The confirmation shows the snapshot written: open of total issues, file count, time made, coverage, and whether it was marked unsaved. If the Audit changes after, it says "Newer results arrived since … This export does not include them" with "Export again". | Browser: exported 4 open of 10, then a new failing result was saved. The confirmation kept 4 of 10 (matching the archive's meta) and showed the newer-results note with 5 open. |

## Not changed

- **The transient `removeChild` render errors.** They were not reproduced. The preview's own code adds nodes only to `<head>` and `<body>`, never inside the app's React tree. All three screens passed the focused recheck, and the sweeps after these changes had no errors (aspra 33, map3d 9, parcel 11 unchanged). The report says they happened while fixtures and configuration were being changed. That reloads the app mid-render, which is the likely cause.
- **Background checks cover the first theme and the first usable mapped state.** This is unchanged and is said in the Audit's coverage line. Measuring every theme in the background would multiply the cost. The per-theme results (R01) keep any theme someone views on the canvas.

## Verification

TypeScript and the production build pass. 104 unit tests pass across 14 files, 9 of them new. The console sweep of all four canvases had no errors, and the focus, URL navigation and phone layout checks are unchanged.
