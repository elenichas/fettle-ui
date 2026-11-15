# Response to the retest

14 November 2026 · branch `canvas-onboarding`

All five retest findings were reproduced and fixed. Unit tests: 66 → 71. Browser and API checks ran against the
sandbox canvas.

| | Finding | Fix | Tested |
|---|---|---|---|
| R01 | A passing theme erases another theme's failure | Results are kept per theme and width (`theme::viewport`); old width-only views are replaced; the result is the union, and with several themes a finding says which one | API: Broken fails, Safe passes at Phone and Desktop → Broken's failure stays |
| R02 | Two settlements of a new bucket lose one | A record new on this side is still sent record by record, so the server merges both | Unit test: two clients create the same `*@Owner` bucket with different findings → both kept |
| R03 | Page scripts run out of order; self-check passes the wrong result | Scripts run in document order (blocking head scripts, then body in order, then deferred and module scripts). A project can name a `page.ready` selector; if it never appears, the frame and the self-check fail | Order fixture matches the real page (inline-before, external, inline-after); a missing ready selector fails onboarding |
| R04 | A same-named entry changes an existing issue's id | The plain name is the id only when the entry's own id is that name; otherwise it is `name~entryId`, whatever else exists. Old ids are still read | Unit tests: adding a twin leaves the first id unchanged; legacy triage still found |
| R05 | Map and Flows toolbars clip at 390px | Toolbars and the Pages navigation wrap; selects can shrink | 390px, all four canvases, two projects: no control past the edge |

## Further improvements from the retest

| Suggestion | Done |
|---|---|
| Keyboard focus after a canvas switch | Yes. The new canvas's switch takes the focus. Preview frames the person is not using can no longer take it with `focus()` (the a11y check still sees what the app tried to focus) |
| Recorder handles query URLs | Yes. The recorder and the server share one name (sorted query, cache-busters ignored); a test checks they agree |
| Recorded vs live data shown in the UI | Yes. A chip on each frame: "Recorded data", "Recorded and live data" or "N calls not recorded" |
| Coverage dimensions (themes, widths) | Yes. The Audit says "Checked at … in …" |
| Rationale for accepted exceptions | Yes. Intentional needs a reason |
| Navigation state in the URL | Not yet |
| Versioned exports and a download action | Not yet |
| Connection feedback instead of raw git errors | Not yet (also raised by the UI review) |
| Recordings that differ by request body, and name collisions | Not yet |

Also fixed while retesting: a duplicate React key in "Not mapped yet" when one line has two navigations.
