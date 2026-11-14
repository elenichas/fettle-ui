# Automated onboarding: from a repo link to a working canvas

14 November 2026 · sandbox only, nothing pushed

## What it does

Paste a repo link in the sidebar (**Add a project**) or run `npm run onboard <link>`.
`scripts/onboard/onboard.mjs` then:

| Step | How | AI? |
|---|---|---|
| Get the code | `git clone` next to motioncn | no |
| Work out the stack (`detect.mjs`) | React or plain page, Next or Vite, Tailwind (v3 config too), CSS-in-JS or plain CSS; `@/` alias, JSX runtime, global CSS, colour constants; themes from CSS variable blocks (light/dark appearances, scoped themes); fonts (`next/font`); 3D modules to stub; product rules files; the repo's checks (TypeScript, ESLint, tests, Python tests, JS syntax) | no |
| Install | npm, pnpm or yarn; a Python venv | no |
| Write the canvas setup (`setup.mjs`) | library (shared component files, not screens or providers), Tailwind token roles for Autofix, stubs, `preview.css`, `parts.tsx`, `previews.tsx`, a generated manifest. For page apps, the backend is started once to record its GET answers. | no |
| Scan, then reload the canvas | checks the frames' styles compile, and says why if not | no |
| Sample content (React) | `specimens.tsx`: props, providers and states per component, plus the whole app | **yes** |
| Components and views (page apps) | `components.json`: selectors, classes, theme, steps to reach them | **yes** |
| User flows | `flows.ts` | **yes** |
| Self-check (`selfcheck.mjs`) | every component, screen and flow step opened headless at **desktop and phone**. Failures go back to Claude once; whatever still fails is left out and listed. | no |

The summary lists what it decided and what is left for a person: whether the library or components are the right
ones, and the names of the flows.

## Test: four repos from their links alone

| Repo | Stack | Time | Result |
|---|---|---|---|
| map3d | Vite, Emotion, 3D | 2½ min | 12 components, all rendering; 3 flows, every screen reached |
| Paper & Parcel | plain HTML/CSS/JS, Python backend, 2 themes | 6 min | 22 components and 6 views, all found on the page, themes assigned; 4 backend answers recorded; 3 flows reached |
| Aspra | Next.js, Tailwind v4, next/font, 3D | 5½ min | 29 components rendering with sample content; 4 flows, 26 screens reached |
| **shadcn-ui/next-template** (never seen before) | Next.js, Tailwind **v3**, theme toggle | ~5 min | 6 components and the app rendering; 2 flows reached (after the 3 fixes below) |

Compared with my hand-written setups: the library and flows are close (Aspra: 4 flows and 26 screens auto vs 33
screens by hand); Paper & Parcel's components are finer-grained (22 vs 15). What was written by hand in about 400 lines
per project now comes from one link.

## What the unseen repo exposed (fixed in the app, for every project)

1. **Tailwind v3 configs**: theme colours in `tailwind.config.js` were unknown to the canvas (Tailwind v4) and the styles
   failed to compile. Onboarding now loads them with `@config` and drops v3's `@tailwind` lines.
2. **A repo's own package versions**: Vite's optimizer handed the repo motioncn's newer `lucide-react` (no `Twitter`
   icon). A self-contained package whose version differs is now taken from the repo itself. Packages with dependencies
   of their own keep the shared copy: serving the repo's `framer-motion` mixed it with motioncn's `motion-dom` and broke
   Aspra. That was caught by the regression sweep and narrowed.
3. **`process.env` in the browser** (Next.js apps): defined in preview frames.

Found on the way and fixed:
- Frames that fail to load their code while Vite prepares packages now reload once, and such results are never stored
  (they showed as "Broke after a merge").
- Self-check counts icons and images as visible, and retries a load hiccup.
- The library excludes screens (`tabs/`, `*-app.tsx`), long files and provider-only files.
- Restarting the sandbox server from a time-limited job killed it; it now runs detached.

## Limits

- **Components and flows are AI judgment.** They are checked (they must render or be reached) but not judged for
  relevance; a person confirms the list.
- **Package conflicts:** a repo whose packages with their own dependencies differ in version from motioncn's still gets
  motioncn's copies. This works for these four repos; it can break a component that relies on the older API.
- **Page apps:** only GET calls are recorded, so states behind POST calls (a chat answer, a run) are not driven unless
  a backend runs.
- **Not tried:** monorepos, apps behind a login, multi-page server-rendered apps, Vue or Svelte.
- **Setup steps run the repo's install scripts**, so only add repos you trust.
- **Needs the Claude Code CLI** for the AI steps. Without it you get a working canvas with components rendered with no
  props and no flows.

## Round 2: review, monorepos, the app's own packages

**Review the setup.** Onboarded projects show a **Setup** button (marked "review" until done). It lists every component
and flow onboarding chose, with onboarding's notes: keep or leave out, and rename. Saved in `setup.json` and applied by
the project registry for both React and page projects.

**Monorepos** (tested on t3-oss/create-t3-turbo, never seen before):
- Workspaces (npm, yarn, pnpm) are read and their apps listed: one app is picked, several are offered in the panel.
- The shared packages the app uses (`packages/ui`) are its library.
- Paths stay relative to the repo root, so branches and Apply in repo work; checks run in the app's folder.

Result: 32 components from `@acme/ui`, all rendering, and every flow screen reached.

Fixed for every project on the way:
- Any tsconfig alias (`~/`), not only `@/`.
- The repo's declared package manager, run through `npx`.
- Stylesheets copied into the canvas keep their relative and package `@import`/`@source` paths.
- tsconfig reading no longer mistakes `**/*` inside a string for a comment.
- Apps whose routes are under `src/app`.

**The app's own packages** (`"deps": "own"`, on by default for onboarded React projects): each project gets its own
pre-bundle of the packages it imports, built from its own `node_modules` with rolldown in `.canvas-deps/`. React stays
single: inside the bundle it is a stand-in for the frame's React, which also covers CommonJS code calling
`require("react")`. Imports of types only are dropped; if a bundle cannot be built, the project falls back to the shared
packages and the server log says why. Tested on all four onboarded React projects: components and flows render with the
apps' real versions (framer-motion 12, not motioncn's 14).

**Flow driving** (every project): controls are pressed as a mouse does (pointer down, up, click), because Radix menus
open on pointer down. Menu items, options, checkboxes and switches can be pressed. A menu that closed because another
frame took the focus is opened again once.

Still open: apps behind a login, multi-page server-rendered apps, Vue/Svelte, sandboxed installs.
