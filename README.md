<div align="center">

<img src="public/favicon.svg" width="56" height="56" alt="" />

# Fettle UI

**Onboard a React repo, see its components and user flows on a canvas, check them, fix them, and send the fixes back to the repo.**

</div>

## Quick start

```bash
git clone https://github.com/elenichas/fettle-ui.git
cd fettle-ui
npm install              # also installs the design-system linter (tools/ui-lint)
npm run dev              # http://localhost:5173 → /p/<project>
```

Then, for the project canvas:

1. **Add a project.** Press **+** in the sidebar and paste a repo link. Onboarding clones it next to this folder,
   installs its packages, scans it and sets up its canvases. It works without AI; with the Claude Code CLI it also
   writes sample content and traces user flows.
2. **A project that is already listed** (its folder is in `src/projects/`) needs its repo checked out next to this
   folder, with its own packages installed (`pnpm install`, `npm install`…). The canvas says so when they are missing.
3. **Start on the Overview** (where a project opens): setup, where the work stands, what was checked, and the next step. What onboarding sets up for each kind of app: [Onboarding](docs/user-guide/onboarding.md).
4. **Read the Audit**, fix on the Components canvas, and send fixes to the repo: [From a finding to the repo](docs/user-guide/fixing.md).
   Badges are explained in [Badges](docs/user-guide/badges.md).
5. **Optional, uses AI: Studies.** Claude agents try the app through its screen and report where they got stuck: [Studies](docs/user-guide/studies.md).

What needs what:

| | Needed for |
|---|---|
| Node 20.19+ | Everything |
| The project's repo and its packages | Previews and live accessibility checks |
| `tools/ui-lint` (installed by `npm install`) | Lint findings: raw colours, one-off values, inline styles. Tailwind v4 repos only |
| Claude Code CLI (optional) | AI fix, AI sample content and flows, and applying changes that are more than the component's own code |
| GitHub CLI `gh` (optional) | Opening the pull request from the canvas |

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts the project canvas (`/p/<project>/overview`, `/components`, `/audit`, `/journeys`; see `docs/project-canvas.md` and `docs/user-guide/journeys.md`) |
| `npm run dev:share` | The same, reachable on your network with a share link: teammates see each other's pointers, selections and edits live ([Sharing](docs/user-guide/sharing.md)) |
| `npm run share:tunnel` | Shares the running canvas through Cloudflare (quick tunnel, or your own with sign-in) |
| `npm test` | Unit tests (Vitest), next to the code they test |
| `npm run typecheck` | Typechecks the app, the dev server and the tests |
| `npm run build` | Typechecks and builds into `dist/` |
| `npm run lint:ui` | Checks the app keeps to its own theme: no raw colours ([docs/theme.md](docs/theme.md)) |
| `npm run knip` | Finds unused files, exports and dependencies |
| `npm run onboard` / `npm run scan` | Onboards a repo, or rescans a project (also run from the canvas) |

CI runs the build, the tests, the theme check and knip on every push and pull request.

## Structure

```
index.html, preview.html   the canvas, and the page each preview frame loads
server/                    the dev server: the /__canvas API, running a repo's code, drafts, Autofix, sending to a repo
  canvas-api.ts            the API plugin: watchers, timers, and the route table
  api/routes/              the routes, by area: project, fixes, drafts, review, send
  api/send/                Send to repo: the repo's checks, writing each change, the push, what each send did
  api/watcher.ts           follows each repo's main branch, pulls and rescans
  autofix/                 rule-based fixes, one file per kind (React code in code/, CSS, lint swaps…)
  repo-code.ts             runs a scanned repo's code inside the canvas, with its components swappable
  ops.ts, merge.ts         edits written into a repo without AI; merging duplicates and variants
  presence.ts, share.ts    who else is on the canvas; share links and tunnels
src/
  project/                 the canvas app
    main.tsx               entry: routes to a project's canvases
    shell/                 chrome, routes, sidebar, toolbar, Send to repo, banners, theme menu
    canvases/              one folder per canvas: overview, components, audit, flows, map
    frames/                the live preview frames of components and screens
    panel/                 the selected component's panel: checks, actions, editor, variants, merging
    fixes/                 fix policies, theme alignment, consolidation, merges
    model/                 types, the shared review store, decisions, drafts API, presence
  components/ui/           shadcn/ui components, with Fettle UI's variants (docs/theme.md)
  components/confirm.tsx   confirmation and question dialogs
  preview/                 the page each frame loads (a project's component or screen); next/ stands in for Next.js
  projects/<id>/           each onboarded project: config, scan, flows, drafts and review decisions
  canvas/                  the pan-and-zoom surface, presence, selection sparks, moving frames
  lib/                     accessibility checks, theme (light/dark), tones, storage, utils
scripts/                   scanning and onboarding (scan-project.mjs, onboard/), the theme check, the share tunnel
tools/ui-lint/             the design-system linter, with its own packages
docs/                      the user guide, the theme, and the project canvas reference
```

Local state lives outside git: `.canvas/` (history, sends, live results), `.canvas-deps/` (each project's package
bundle) and `exports/` (agent exports).

More: [Project canvas: Map and Audit](docs/project-canvas.md) · [Onboarding](docs/user-guide/onboarding.md) · [Fixing](docs/user-guide/fixing.md) · [Badges](docs/user-guide/badges.md) · [Studies](docs/user-guide/studies.md)

Licence: MIT.
