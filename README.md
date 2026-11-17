<div align="center">

<img src="public/favicon.svg" width="56" height="56" alt="" />

# Fettle UI

**Onboard a React repo, see its components and user flows on a canvas, check them, fix them, and send the fixes back to the repo.**

It started as motioncn, a library of animated shadcn components; that work is retired and no longer in the repo.

</div>

## Quick start

```bash
git clone https://github.com/elenichas/motioncn.git
cd motioncn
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
| `npm run dev` | Starts the project canvas (`/p/<project>/components`, `/flows`, `/map`, `/audit`; see `docs/project-canvas.md`) |
| `npm run dev:share` | The same, reachable on your network with a share link: teammates see each other's pointers, selections and edits live ([Sharing](docs/user-guide/sharing.md)) |
| `npm run share:tunnel` | Shares the running canvas through Cloudflare (quick tunnel, or your own with sign-in) |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Typechecks and builds into `dist/` |
| `npm run typecheck` | Typechecks the project |
| `npm run lint:ui` | Checks the app keeps to its own theme: no raw colours ([docs/theme.md](docs/theme.md)) |

## Structure

```
src/
  canvas/               the pan-and-zoom surface, presence, selection sparks
  components/ui/        shadcn/ui components, with Fettle UI's variants (docs/theme.md)
  components/confirm    confirmation and question dialogs
  project/              the project canvas: routes, Overview, Components, User flows, Map, Audit
  projects/<id>/        each onboarded project's scan, flows and decisions
  preview/              the page each preview frame loads (a project's component or screen)
  lib/                  a11y checks, theme (light/dark), tones, storage, utils
scripts/                scanning and onboarding (scan-project, onboard/)
tools/ui-lint/          the design-system linter
```

More: [Project canvas: Map and Audit](docs/project-canvas.md) · [Onboarding](docs/user-guide/onboarding.md) · [Fixing](docs/user-guide/fixing.md) · [Badges](docs/user-guide/badges.md)

Licence: MIT.
