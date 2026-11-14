# Generality test: map3d on the project canvas

14 November 2026 · repo: github.com/cartesiancs/map3d @ e708fd5 · sandbox only, nothing sent to GitHub

## Question

Are the workflow changes made while fixing Aspra general, or were they fitted to Aspra? I onboarded a second, very
different repo into its own project space (Components and User flows canvases), reviewed it, and fixed it through
the UI as before: AI fix, Autofix, settle, approve, Apply in repo, Combine, merge into the sandbox `origin`, verify.

| | Aspra | map3d |
|---|---|---|
| Framework | Next.js, React 19 | Vite, React 19 |
| Styling | Tailwind v4, CSS-variable tokens | Emotion `css` prop, hex colours inline, 4 JS colour constants |
| `@/` | repo root | `src/` |
| Heavy parts | three.js tour | Leaflet map, three.js scene, Overpass API |
| Repo checks | TypeScript, ESLint | TypeScript (no ESLint config) |
| Product rules | PRODUCT.md (44px, 12px) | none |

## Result on map3d

- 20 entries; at the end: 7 verified in main, 11 with nothing open, the 3D scene kept as not checked here, one
  helper not on a mapped screen. Nothing waiting.
- Two flows (8 screens, including drawing a box on the real map) at phone and desktop: no failed checks.
- Fixes: 1 by Autofix (hard-coded colour → theme constant), 4 by AI fix (Modal as a real dialog, Title as a
  heading, BuildingHeights states, MapComponent contrast and a keyboard way to choose an area), 2 by written
  instructions (the too-light `DESC_COLOR` constant, which fixed four components at once; merging four duplicate
  buttons), 1 consolidation decision, 2 settled with reasons. All went to `main` as one combined pull request;
  TypeScript and *Matches the approved fix* passed on every branch.

## What carried over unchanged

The core of the workflow worked on map3d without changes: statuses and next steps, the To do list, decisions and
settlements saved in the project, approval tied to a draft's version, Apply in repo with the repo's own checks,
the fidelity check, Apply all, Combine, merge detection, retiring drafts, *Verified in main*, the keyboard and
dialog checks, the Fix guide and policies in AI prompts.

## What did not, and was generalised (in the app, not for map3d alone)

| # | Assumption that only held for Aspra | Now |
|---|---|---|
| 1 | Projects were imported by name in code | Every `src/projects/<id>/` with a scan is a project |
| 2 | `@/` is the repo root | `aliasRoot` in config (drafts, AI prompt and imports follow it) |
| 3 | A repo's packages come from motioncn's `node_modules` | The repo's own packages first (drafts too); React kept single |
| 4 | JSX compiles with React's runtime | `jsxImportSource` per project, for its files and its drafts |
| 5 | Tokens are CSS variables | `tokensFrom` reads JS constants; "uses the theme" understands them |
| 6 | Flows are reached by pressing controls | Also `drag:<selector>:x1,y1>x2,y2` (maps, canvases) |
| 7 | Pages grow with their content | Specimen frames ignore a repo's `html,body{height:100%;overflow:hidden}` |
| 8 | 12px minimum text applies everywhere | Only for projects that declare product rules; WCAG's inline-link exception |
| 9 | Autofix rules fit any codebase | `styling: "css-in-js"` runs only the safe rule (a hex equal to a theme constant); the rest is AI fix. On map3d the Tailwind rules would have turned a red button white |
| 10 | Draft copies by line patterns | Copies use a parser: 79 of 79 components in both repos copy into a valid draft |
| 11 | AI prompt examples were Aspra's paths, classes and rules | Built from the project's config |
| 12 | A fix is judged on everything in its file | Judged on what it changes: pre-existing findings listed apart; comments and the demo ignored; rem/em sizes read |
| 13 | A broken draft showed as passing | A preview that cannot render is a failing check; the regression guard undoes it |
| 14 | Vite's error overlay | Off: one broken draft took the whole canvas (and every frame) down |
| 15 | — | A dry-run render loop that blocked clicks in the panel |
| 16 | Every project folder's repo is present | A project without its repo is left out and the build still passes |
| 17 | Element text is stable | Settlements and regressions ignore numbers ("203 days" became "202 days" overnight and reopened) |

## What is still Aspra-shaped

- **Onboarding is hand-written.** map3d needed about 420 lines of config, manifest, previews and flows. This is the
  largest cost of adding a project and the first thing to automate (draft them from the scan, then review).
- **Scanner inventories are Tailwind-only**: type sizes, radii, surface styles, and matching hand-written buttons to
  library components found nothing in an Emotion codebase, so consolidation suggestions fall back to "keep".
- **Autofix is mostly Tailwind.** For CSS-in-JS it does one safe thing; AI fix carries the rest (1 of 7 fixes here
  versus most of the mechanical ones on Aspra).
- **Policy defaults are Aspra's** (44px targets, for instance); each project can change them in the Fix guide.
- `drift-buttons` is a reserved manifest id (the canvas replaces it with its button groups); it hid an entry until
  renamed.
- Flows that need a network API or WebGL (map3d's fetch, 3D and export) are listed as not driven.

## Verdict

The workflow generalises; the onboarding and the rule engine do not yet. Everything from finding to verified in
main worked on a second, unrelated repo once 17 Aspra-specific assumptions were made configurable or robust, and
none of those changes broke Aspra (both canvases were re-swept). For a third repo, expect: Tailwind + React → close
to Aspra's experience; CSS-in-JS or other styling → the same workflow with AI fix doing more of the work; any repo →
a manual onboarding step that should be the next thing to automate.
