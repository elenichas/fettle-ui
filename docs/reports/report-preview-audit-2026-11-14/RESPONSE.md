# Response to the report preview and component-audit assessment

14 November 2026 · branch `canvas-onboarding`

Every finding was checked against the code and, where possible, reproduced the way the report did. All thirteen were
real. Each is fixed below, with how the fix was tested. Unit tests went from 47 to 66; the browser and API checks ran
against a sandbox canvas and sandbox repos.

| | Finding | Verified | Fix | Tested |
|---|---|---|---|---|
| F01 | Desktop check removes phone evidence | Yes: one aggregate per entry, overwritten | Results are kept per width; a frame says which widths it covered; the result is all of them. A "not on any screen" result never erases measured widths. What-if palettes (vars-only themes) are not saved. The canvas shows the merged result, not only the widths on screen. | Wide-page fixture: phone → 1 P1; desktop → still 1 P1, result covers Phone and Desktop |
| F02 | Save rejection is invisible | Yes: unawaited, unchecked PUT | Saves are acknowledged. A failure shows a bar with Retry and Discard and keeps the change marked unsaved; leaving the page with one asks first. Saved state that could not be read is never written over. The legacy backup is removed only after the server confirms. | Injected 500: alert shown, nothing on disk; Retry saved it; it survived a reload |
| F03 | Plain-page previews inaccurate, self-check passes | Yes, on the report's fixture | Relative files resolve next to the page. Scripts keep their type (modules stay modules). Body inline scripts run. A file that fails to load, or an error thrown while the app starts, fails the frame and the self-check. Onboarding without AI checks that the page starts. The self-check survives the dev server reloading its page. | Fixture as-is and as a module: render, styles load, "Run audit" works. Missing app.js: onboarding fails with "app.js could not be loaded" |
| F04 | Settling one element hides another component's failure | Yes: one project-wide `*` bucket, keys without owner | Live settlements are shared under their owner (`*@Button`), never across owners. Each remembers what was measured; a clearly worse result (contrast 0.25 lower, a target 2px smaller) reopens it. Existing `*` settlements are moved to their owner where saved results show exactly one (`scripts/migrate-settlements.mjs`); the rest are listed to settle again. | Unit tests: Alpha's acceptance does not cover Beta's; a worse ratio reopens; screens of the same owner share it |
| F05 | No conflict protection | Yes: whole-map PUT | Changes are sent as per-record operations, applied by the server to what it has, written atomically. Different records from two people both stay. | API: two clients from the same empty snapshot both kept; unit tests at two levels |
| F06 | Invalid state crashes the review | Yes | The server validates each review file on write (400 with details) and on read (422). The canvas sets a bad file aside, says which and why, and stops writing to it. An error boundary replaces a blank page. | The report's `{ "broken": null }`: refused on write; on disk, both canvases stay up with the explanation |
| F07 | Issue ids depend on entry order | Yes | A name used once is the id; a name shared by several entries adds the entry's own id. | Unit test: reversing entries leaves every id on its entry |
| F08 | One unreachable flow damages others | Yes | The index is computed once; -1 keeps the flow whole. | Unit tests on the generated flows.ts: healthy, partial, first-screen-fails, one-screen |
| F09 | Phone layout needs the sidebar closed | Yes | The sidebar starts closed below 900px. Canvas tabs show icons on narrow screens (names for screen readers and in tooltips). The Flows and Map toolbars wrap. | 390px: all four canvases, no overflow, no control past the edge |
| F10 | Recordings ignore the request | Yes | A recording's name includes the sorted query (cache-busting parameters ignored); an unrecorded query gets "no recorded answer" with the query. A response says which recording answered it (`X-Canvas-Recording`). | Unit tests: different queries, parameter order, cache-busters, old names unchanged |
| F11 | Connection network failure is silent | Yes | "Starting…" and no second start; network and server errors are shown with Try again, keeping the link; the running job is remembered across closing the panel or reloading. | Aborted POST: message shown, link kept |
| F12 | "Nothing found" before anything was checked | Yes | Separate texts for nothing checked yet, partly checked, and fully checked; export works with zero issues and records how many components were checked and at which widths. | Fresh project: "nothing passed yet", then partial, then complete |
| F13 | Review controls' own accessibility | Yes | P2 label on orange-700 (5.2:1). Status filters are toggle buttons (aria-pressed); the real tab lists (canvas switch, component panel, To do) have arrow keys, Home and End, one tab stop. The literal "0" next to Open is gone. | P2 recomputed; ArrowLeft moved Audit → Map with one tab stop |

## Not done in this round

- **Navigation in the URL** (selected issue, filters, browser Back): source-reviewed in the report, not addressed here.
- **A project summary of connection, scan, coverage and export freshness**: partly covered by the Audit's coverage line
  and the export's metadata; no single summary yet.
- **Timestamped exports and a download action**: exports still replace the last one.
- **Rationale required for accepted exceptions**: Intentional and Accepted still allow an empty reason.
- **An indicator in the frame when the preview uses recordings**: the server marks responses, but the canvas does not show it yet.
