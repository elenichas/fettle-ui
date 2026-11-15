# Response to the report, preview and component-audit workflow review

14 November 2026 · branch `canvas-onboarding`

The review was made against `b39bcd6`. Each finding was checked against the code and reproduced; all four were
real. Unit tests: 89 → 95.

| | Finding | Verified | Fix | Tested |
|---|---|---|---|---|
| F01 | A real project's export fails | Yes: ids of components shown in place hold `~`, which the path check refuses, and one such ticket failed the whole export | A ticket's file name keeps the id's safe characters; when anything changed it ends in a short hash of the real id, so two ids never share a file. The ticket still says the real id. Export errors are said in plain words | Round-trip tests with in-place ids, Unicode, slashes, long names and near-collisions; a whole export with in-place ids is accepted and every index row resolves. The real aspra export from the Audit page: 19 files, downloadable |
| F02 | A missing onboarding job traps Add a project | Yes: the server answers `null` for an unknown job, which the panel treated as an outage | "No such job" goes back to the form with the link kept, and says why. An unreachable server keeps being asked, with "Stop waiting and start again". Messages are announced (aria-live) | Browser: a remembered unknown job shows the form with the link; a server that stops answering offers Stop waiting, which shows the form |
| F03 | Export treats an unsaved decision as saved | Yes | Export waits for saves in progress. With a failed save (or unreadable state) it says what is not saved and offers Retry saving, or Export anyway: that export says `state: "local-unsaved"` with what was not saved, in issues.json, README.md and llms.txt | Browser: a 503 on saving a Filed triage; export asked first; "Export anyway" wrote a version marked local-unsaved. Unit tests on both states |
| F04 | Coverage does not add up | Yes, all three: results saved before widths were recorded counted as checked but at no width; screens were in the total but never queued; a background check counted as done even when its result was not saved | Such results are counted as "width not recorded" (and measured again in the background); screens are queued, last; a check whose result could not be saved is not counted, and "N could not be saved · Retry" says so | Browser: with every save failing, the notice and Retry appear. aspra's export coverage now adds up, with "width not recorded" going down as the background checks run |

## The suggested UX improvements

- **Report provenance:** the Audit heading says the code's commit, when it was scanned, and when the checks last
  measured it.
- **Action names:** a row's "Open" is "View" (named "View <component> on the Components canvas" for screen readers);
  Map says which screen.
- **Deep-linked issues:** the row lands below the sticky filter bar; on a phone the filters scroll away instead.
- **Groups and filters:** a pattern says "2 of its 7 issues match" when the filters hide some.
- **Data provenance in previews:** already shown for page projects (Recorded data / calls not recorded) and for
  specimens (an info icon with their assumptions).
- **An explicit primary path** (connect → preview → coverage → triage → export): not done as a wizard. The pieces each
  say where they stand now (connection in the sidebar, coverage and provenance on the Audit, export state); a guided
  path is a larger design question worth deciding with the team.
