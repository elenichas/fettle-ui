# Plan 3: Change over time and variants

**Outcome.** The map shows **when** the app changed as well as what it is. Screens and transitions touched
since the last review are badged, and a commit-by-commit history lets you scrub back to see what existed
when. A screen can be compared before and after a change. Later, experiment or flag variants show side by
side with metrics on each step. Inspired by @derlukasg's map of the experience across a git repo and
Amplitude experiments: "which screens changed against control, metrics and when they got added".

**Scope.** `scripts/scan-project.mjs` (history, files per commit, flag reads), `src/projects/<id>/scans/`,
`flows.ts` / `issues.ts` (reach of a change), Map and Flows overlays, a new history panel, `vite.canvas.ts`
(before/after), `config.json` (flag patterns), and docs.
**Out of scope:** writing analytics adapters before a real repo needs them, and changing Aspra's code.

## What exists (inspected)

- `changes.json` (written by `scan-project.mjs`) works as an **inbox that accumulates**.
  - It holds `from`, `to`, `commits[]` (sha, author, date, subject), `changedFiles[]` (accumulated across
    pushes, not per commit), `added[]` (with findings) and `removed[]`.
  - `UpdateBanner` and `newFromMain()` (`project-canvas.tsx:232`) show new components as **Incoming**.
- `scan.json` is overwritten on each scan. No history is kept.
- `reachOf()` / `builtFrom()` (`flows.ts`) can turn a changed component into the screens built from it.
- `vite.canvas.ts` already makes git worktrees under `.canvas/worktrees/` for Apply in repo (lines 654-681).
  It watches `main` and rescans when it moves (lines 435-450).
- `externalRepos()` resolves `@/` inside a project root and aliases `@repo/<id>`. The projects are loaded
  once, at startup (`loadProjects()`).
- The `config.stubs` mechanism already swaps a repo file for a local stub (Aspra stubs `suite-tour.tsx`). It
  can stand in for a flag module.
- **Aspra has no feature flags and no analytics.** A grep for `useFlag`, `experiment`, `posthog`, `amplitude`
  and `track(` in `components/` found nothing relevant.
- `src/components/motion/timeline-scrubber.tsx` exists (a motioncn component) and can drive the history panel.

**Not established by inspection:**
- Whether the preview module can render a second copy of the repo, from a worktree at an older commit, in
  the same dev server. The aliases are fixed at startup, so this is the 3c spike.
- What the flag and metrics formats of a real target repo look like.

## Acceptance criteria

| ID | Criterion | Basis |
|---|---|---|
| CT-1 | Each commit in `changes.json` lists its own changed files (`commits[].files`) | Per-commit attribution; needed for "when" |
| CT-2 | On Map and Flows, a **Changed** badge marks every screen built from a component in a changed file, and every edge whose `via.file` changed. The tooltip names the commit(s) | `builtFrom()`; @derlukasg |
| CT-3 | A **Changed only** filter dims everything not touched since the reviewed commit. "Reviewed" is the existing `seen` marker in `UpdateBanner` | `update-banner.tsx:34` |
| CT-4 | Each scan writes `scans/<sha>.json` (a compact snapshot: components, usage, navigation, tokens and issue ids) and appends to `scans/index.json` | D5 |
| CT-5 | The History panel lists the scans with commit subject and date. Scrubbing to one shows, against now: components added, removed and changed, screens and edges that didn't exist yet, and issues opened and closed. Issue counts are plotted per scan | @derlukasg "when they got added" |
| CT-6 | Before/after: for a selected screen, show it at the scan's `from` commit and at now, side by side or as an onion skin, at the same viewport and theme | @derlukasg "changed against control" |
| CT-7 | Flag reads matching `config.flags.patterns` are scanned into `scan.flags` (flag, file, line, inside). A screen built from a component that reads a flag offers its treatments | Experiments |
| CT-8 | Choosing treatments renders one frame per treatment, control first. Visible text that differs from control is outlined | "screens changed against control" |
| CT-9 | When `src/projects/<id>/metrics.json` exists, edges show conversion and drop-off, and screens show views. Without the file, nothing changes | D7 |

## Slices

### 3a. What changed: badges and filter (CT-1 to CT-3)
- **Areas:**
  - `scan-project.mjs`: `git log --name-only from..to` gives per-commit files.
  - `flows.ts`: `changedReach(project): { screens: Set<key>; edges: Set<edgeKey>; byCommit }`.
  - Map and Flows: badges and the filter.
- **Prerequisite:** T0. Map badges need Plan 1b; without it, this slice ships on Flows only.
- **End condition:** after the latest Aspra commit ("Add guest feedback panel"), the screens that render
  `GuestFeedbackPanel` (if any) show Changed and nothing else does. If it is on no screen, it shows only
  under Incoming, as today.
- **Tests (unit):** on the fixture, a changed file → its components → screens built from them (including
  indirect use through `builtFrom`) and edges citing the file. An unrelated file changes nothing.
- **Manual:** make a throwaway commit in a scratch clone of the repo, never Aspra's working copy. Point a
  copy of the project config at it, rescan, and check the badges.

### 3b. Scan history and scrubber (CT-4, CT-5)
- **Areas:** `scan-project.mjs` (write the snapshot and index; skip if that sha is already there),
  `src/projects/<id>/scans/` (committed, D5), `history.ts` (`diffScans(a, b)`), and a new `history-panel.tsx`
  using `timeline-scrubber`.
- **Prerequisite:** 3a. Issue ids in snapshots need Plan 2a; until then, snapshots store finding counts per
  component.
- **End condition:** after two scans at different commits, the panel lists both, and scrubbing shows the
  diff.
- **Tests (unit):** `diffScans` cases for added, removed and changed (props, line moves that don't count as
  changes) and issue open/close. Also the size guard (R2).
- **Backfill:** optional `npm run scan <id> -- --backfill N`. It checks out each of the last N commits in a
  temporary worktree and scans it. This is a separate sub-slice: it runs git operations on the scanned
  repo's worktrees, so it needs confirming before it is built.

### 3c. Before/after (CT-6): spike, then build
- **Spike (time-boxed to one day), deciding D6:**
  - **Option A, live:** check out `from` in `.canvas/worktrees/<id>@<sha>`. Register it as an extra
    project root that `externalRepos()` resolves, adding projects dynamically or with a query-scoped alias.
    The preview module then imports from it.
    *Done if:* one Aspra screen renders at an older commit next to the current one, with HMR still working
    for the current one.
  - **Option B, snapshots:** a script drives `preview.html` in headless Chromium (Playwright, a new
    devDependency), runs each screen's `drive`, and saves PNGs to `scans/<sha>/screens/<node>.webp` on each
    scan.
    *Done if:* every Aspra screen captures in under 2 minutes.
- **Recommendation:** choose A if the spike passes, because it stays live and interactive. Otherwise B. B
  also feeds Plan 5's pixel comparison.
- **Build:** a "Compare with <sha>" toggle in the selected-screen panel: side by side, or an onion skin with
  an opacity slider.
- **Tests:** unit tests for whichever piece is pure (the alias resolution for A, the capture manifest for
  B). **Manual:** compare one screen with a known visual change.

### 3d. Variants and metrics (CT-7 to CT-9): **blocked**
- **Blocker:** Aspra has no flags or analytics, so there is nothing real to verify against.
  To unblock, do one of:
  - (a) pick a target repo that has them;
  - (b) agree to add a small demo flag to a scratch fork of Aspra;
  - (c) build against the unit fixture only, and mark it unverified on a real app.
- **Design:**
  - `config.flags = { patterns: ["useFlag\\(\"([\\w-]+)\"\\)"], module: "lib/flags.ts", values: { "<flag>": ["control", "b"] } }`.
  - The scanner records the reads.
  - The project's `stubs` swaps the flag module for one that reads `window.__canvasFlags` (set by the
    preview from a new `flags` message in `ToPreview`).
  - The text diff compares visible text nodes between control and each treatment frame.
  - `metrics.json`: `{ screens: { [nodeId]: { views } }, edges: { "<from>><to>": { entered, completed } }, period }`.
- **Tests:** unit tests for the pattern scan, the text diff and metrics joining onto the graph, all on the
  fixture.

## Risks

| ID | Risk | Assumption that makes it safe | Check that could disprove it |
|---|---|---|---|
| R1 | Changed badges over-mark screens: one changed shared file such as `ui.tsx` lights up every screen | That is correct: a library change does reach every screen. The tooltip names the component, so it is understandable | Manual check after a `ui.tsx` commit. If it is too noisy, add a "library changes" toggle |
| R2 | Scan history bloats the repo | A compact snapshot is ~40 KB, about one per push | `diffScans` test with a size guard; check the size after 20 scans |
| R3 | Option A breaks module identity (two copies of React or of the store) | The `dedupe` in `vite.config.ts` (the uncommitted change) covers React | The spike's done condition |
| R4 | Flag stubbing diverges from how the real app resolves flags | The stub module mirrors the real module's API | Blocked with 3d |

## Docs

Add a "History and changes" section to `docs/project-canvas.md`. Document `config.flags` and `metrics.json`
in the project config reference.

## Readiness

- 3a: ready once D0 is accepted.
- 3b: pending **D5**.
- 3c: pending the **D6 spike**.
- 3d: **blocked** on a target repo with flags or analytics (or option b or c above).
