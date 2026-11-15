# Plan 2: Audit tab and agent export

**Outcome.** Every finding becomes an **issue** with an id that doesn't change between scans, an impact, a
priority, the screens it affects, and steps to reproduce it. Issues that recur across components roll up
into **patterns** (epics). An **Audit** canvas lists them with filters. One action exports everything as
files an agent can triage and file from, in the style of Mercury's `agent/` folder. Mercury could only
audit as a black box. This canvas knows who owns each fix (`Ownership`), how far a change reaches
(`reachOf`), and the exact presses that reach a screen (`drive`). The export carries all three.

**Scope.** A new `src/project/issues.ts`, `audit-canvas.tsx` and `agent-export.ts`. Changes to
`scripts/scan-project.mjs` (check ids on findings), `types.ts` (`Note.check`), `decisions.ts` (per-issue
state), `vite.canvas.ts` (`/export` route), `.gitignore`, and docs.
**Out of scope:** pushing tickets to Linear or GitHub (the export is ticket-ready, and an agent or person
files it), and changing how findings are produced.

## What exists (inspected)

- **Findings come from two sources:**
  - Static `Note`s (`{ level, text, where? }`) on `Entry.findings`, from the manifest and the scanner
    (`offBrand()` in `scan-project.mjs`; for example "13 hard-coded colours (#ff00cc, …) instead of brand
    tokens.").
  - Live a11y `LiveFinding`s (`{ what, check, value, level } & Ownership`) posted by preview frames. They
    exist only in the open browser session.
- `kindOf()` (`review-model.ts:370`) sorts notes into layout, a11y, tokens, states, duplicate, structure or
  other. It works by regex on the text, because notes have no check id.
- `actionable()` (`review-model.ts:390`) merges review notes with live failures and dedupes across viewports.
- `routeFindings()` (`routing.tsx:24`) groups live failures by owner/via (where the fix belongs).
- `statusOf()` / `STATUS` (`review-model.ts`) give each entry a lifecycle state, from needs-fix through
  verified.
- `decisionsFile()` / `agentBrief()` (`decisions.ts`) already export the decisions per entry, as JSON and as a
  brief to paste. `consolidate.ts` already rolls hand-written buttons up into groups. That is a pattern in
  all but name.
- `reachOf()` (`flows.ts:201`): uses, the components it is used in, the library parts it renders, and the
  flow screens it appears on.
- Decisions live in `localStorage` (`motioncn:decisions:<id>`).

**Not established by inspection:** how stable finding text is across rescans. Counts and colour lists are
embedded in the text, so ids can't come from the raw text (see R1).

## Acceptance criteria

| ID | Criterion | Basis |
|---|---|---|
| AU-1 | Each issue has an id `<component-slug>.<check>`, for example `guest-feedback-panel.hard-coded-colours`. The id stays the same across a rescan that changes only the count or values in the text | Mercury: "stable id … never changes between exports" |
| AU-2 | Each issue has `impact` (broken-task, accessibility, consistency or cosmetic), `severity` (from the level: issue → high, warn → medium, info → low) and `priority` P1–P4 from the D3 rubric. Ties are broken by reach: uses, then screens | Mercury rubric; `reachOf()` |
| AU-3 | Each issue carries its ownership (`scope: component \| usage`, the owner, and `via` where present) and the source location | `Ownership`, `routeFindings()` |
| AU-4 | Each issue lists the affected screens (`reachOf().screens`). The reproduce steps are human-readable, made from the shortest screen's `base` and `drive` ("Open *Today*", "Press *Plan a stay*", …) | `drive.ts`; Mercury `reproduce` |
| AU-5 | Issues with the same `check` in ≥ 3 components roll up into a pattern, with a suggested epic (title, goal, done-when, child ids). The button consolidation groups show as a pattern too | Mercury `patterns.json`; `consolidate.ts` |
| AU-6 | The Audit canvas lists issues, grouped by pattern then standalone. It filters by priority, impact, kind, status and component. Counts update as you filter | Mercury Audit tab |
| AU-7 | Clicking an issue opens its entry on Components (Checks tab) or its screen on the Map/Flows | `openEntry(id, "checks")` |
| AU-8 | An issue can be marked **Intentional** (with a note) or **Filed** (with a tracker URL). Both persist like decisions and appear in the export | Mercury "verify before filing" |
| AU-9 | **Dev mode** on Map and Flows colours each screen's badge by its highest open priority | Mercury "Dev mode" |
| AU-10 | **Export for agents** writes `exports/<project>/agent/`, containing: `llms.txt`, `README.md`, `issues-index.json`, `issues.json`, `issues.jsonl`, `patterns.json`, `screens.json`, `journeys.json`, `decisions.json` and `tickets/<id>.md`. It reports the path | Mercury `agent/` |
| AU-11 | Every ticket contains a `dedupeKey` (`motioncn:<project>:<issue id>`), summary, evidence, ownership, affected screens, reproduce steps, a fix hypothesis by fix type (Manual/Autofix/AI), acceptance criteria and a verify-before-filing checklist | Mercury ticket template |
| AU-12 | The export's `meta` records the project, repo, scanned commit, export time and schema version. It also records whether live a11y results were included, and for how many entries | Honesty about coverage |

## Design

**Check ids at the source.**
- `Note` gains `check?: string`.
- The scanner's `offBrand()` emits ids for its findings: `hard-coded-colours`, `inline-styles`, `own-font`,
  `small-text`, `clickable-div`, `img-alt`, `no-tokens` and `no-library`.
- Live findings already carry `check`.
- For hand-written manifest notes without a `check`, `checkOf(note)` derives one: `kindOf()` plus a slug of
  the text with digits, hex colours and parentheticals stripped.

**Issue record** (`issues.ts`, pure):

```ts
type Impact = "broken-task" | "accessibility" | "consistency" | "cosmetic"
type Issue = {
  id: string; dedupeKey: string; title: string; summary: string; evidence: string[]; evidenceType: "scan" | "live-check" | "review"
  check: string; kind: FindingKind; impact: Impact; severity: "high" | "medium" | "low"
  priority: { level: "P1" | "P2" | "P3" | "P4"; rationale: string }
  component: string; entry: string; where?: string; ownership?: Ownership
  reach: { uses: number; screens: number }; screens: Array<{ key: string; title: string; flow: string }>
  reproduce: string[]; fix: { type: FixType | null; hypothesis: string }; acceptance: string[]
  status: Status; triage?: { state: "intentional" | "filed"; note?: string; url?: string; at: string }
  patterns: string[]
}
function issuesOf(project, pages, live: Record<string, FrameA11y>, decisions): Issue[]
function patternsOf(issues: Issue[], project): Pattern[]
```

**Priority rubric (D3).** Impact comes from the kind:
- a11y → accessibility
- layout or states at issue level → broken-task
- tokens, duplicate or structure → consistency
- other → cosmetic

| | high | medium | low |
|---|---|---|---|
| broken-task, accessibility | P1 | P2 | P3 |
| consistency | P2 | P3 | P4 |
| cosmetic | P3 | P4 | P4 |

**Audit canvas.** `CanvasId` gains `"audit"`. It is a scrolling list, not an infinite canvas, built from
shadcn `Tabs`, `Badge`, `Command`-style filters and the existing `STATUS` chips. Triage state sits in the
decisions store under the key `issue:<id>`, and `decisionsFile()` skips those keys.

**Export (D4, revised after inspection).** Live a11y results exist only in the browser, so the canvas builds
the export there: `buildAgentExport(...) → Record<path, string>`. It then POSTs the files to a new
`/__canvas/export` route, which writes them under `exports/<id>/agent/` (gitignored). The route accepts only
relative paths matching `^[\w./-]+$` with no `..`. A command-line export (static findings only) is a
follow-up, and would load the same builder through `server.ssrLoadModule`.

## Slices

### 2a. Issue model
- **Areas:** `types.ts` (`Note.check`), `scan-project.mjs` (emit check ids), `issues.ts`, unit tests.
- **Prerequisite:** T0.
- **End condition:** `issuesOf(fixture)` and `patternsOf()` return the expected records. A rescan of Aspra
  keeps every existing id.
- **Tests (unit):**
  - AU-1: the same note with different counts gives the same id. Two checks on one component give
    different ids.
  - AU-2: one case per rubric cell, plus the reach tie-break.
  - AU-3, AU-4: a fixture component on a shared screen.
  - AU-5: below and at the threshold.
- **Defect detection:** a test fails if the id includes the count ("13" → "14"). Mutate the slug function
  and confirm the test fails.
- **Manual check:** `npm run scan aspra` twice, then diff the issue ids (needs a small dev-only dump).

### 2b. Audit canvas, triage, dev mode
- **Areas:** `audit-canvas.tsx`, `canvas-switch.tsx`, `main.tsx`, `decisions.ts` (issue keys),
  `flows-canvas.tsx` / `map-canvas.tsx` badges.
- **Prerequisite:** 2a. Map badges also need Plan 1b. Without it, they apply only to Flows.
- **End condition:** AU-6 to AU-9, checked on Aspra.
- **Tests:** unit tests for the filter function and for `decisionsFile()` leaving out `issue:` keys.
  **Manual:** filter combinations against counts, click-through to both canvases, triage that survives a
  reload, dev-mode colours.

### 2c. Agent export
- **Areas:** `agent-export.ts` (builder plus ticket template), `vite.canvas.ts` (`/export`), a toolbar
  button, `.gitignore` (`exports/`), docs.
- **Prerequisite:** 2a. Plan 1a adds `screens.json`; without it, that file is built from flows.
- **End condition:** AU-10 to AU-12. An agent given only `exports/aspra/agent/llms.txt` can find, read and
  draft a ticket for the top P1.
- **Tests:**
  - Unit: builder output on the fixture. Every index row has its ticket file; every ticket contains its
    dedupeKey; the JSONL line count equals the issue count.
  - Unit: the route's path guard rejects `../x` and absolute paths. To prove the guard works, temporarily
    remove the `..` check and confirm the test fails.
  - **Manual:** export from Aspra, then open three tickets in a Markdown preview.
- **Review trigger:** the `/export` route writes files from a request body. It needs a security-focused
  review.

## Risks

| ID | Risk | Assumption that makes it safe | Check that could disprove it |
|---|---|---|---|
| R1 | Ids change when finding text changes | Scanner findings carry `check`, and only hand notes fall back to slugs | 2a's rescan diff |
| R2 | An export made before frames render misses live a11y issues | `meta` says how many entries had live results (AU-12) | Export right after load, then check `meta` |
| R3 | The priority rubric ranks things oddly for Aspra | The rubric is one table in one place and easy to tune | Review Aspra's top 10 with the user after 2a |
| R4 | Path traversal via the export route | The route is dev-server only, with paths whitelisted | The unit test in 2c, plus review |

## Docs

Add an "Audit and export" section to `docs/project-canvas.md`: the issue fields, the rubric, triage states,
the export layout and the agent workflow. The export's own generated `README.md` restates the workflow for
agents.

## Readiness

Pending **D0, D3, D4**. Once they are accepted, the plan is ready to implement. 2b's Map badges depend on
Plan 1b.
