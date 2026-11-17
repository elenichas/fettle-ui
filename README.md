<div align="center">

<img src="public/favicon.svg" width="56" height="56" alt="" />

# Fettle UI

*Formerly motioncn.*

**A canvas for reviewing a React app's design system: its components, user flows and an audit of every issue. It also ships 38 animated, accessible extensions for [shadcn/ui](https://ui.shadcn.com) as a shadcn registry.**

38 components · 8 categories · 8 themes × light/dark · WCAG AA · install with the shadcn CLI

![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Tailwind v4](https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?logo=tailwindcss&logoColor=white)
![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-registry-000?logo=shadcnui&logoColor=white)
![Motion](https://img.shields.io/badge/Motion-springs-fff100?logo=framer&logoColor=black)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

</div>

## Why motioncn?

shadcn gives you great, ownable building blocks. motioncn adds the **feel**: springs, gestures, layout transitions and small delights. Every component is still plain shadcn underneath:

- 🧱 **Built on stock shadcn**: each component composes `components/ui`, so your theme and tokens just work.
- 🎞️ **One animation runtime**: [Motion](https://motion.dev) (`motion/react`), and every component respects reduced motion.
- 🎨 **Theme‑proof**: preview in 8 shadcn themes, light and dark, or paste your own theme CSS from ui.shadcn.com/themes or tweakcn.
- ♿ **Accessible by default**: a built‑in hover inspector checks contrast, target size, names and keyboard access. 0 failures across all themes.
- 🔀 **Every state, visible**: toggle Enabled, Hover and Disabled on any frame to see how each animation behaves.
- 📦 **Copy or install**: view the source in the code panel, or `npx shadcn add` straight from the registry.

## A taste

| Mood Slider | Weather | Swipe Cards | Voice ↔ Text |
| :---: | :---: | :---: | :---: |
| ![Mood slider](docs/mood-slider.png) | ![Weather widget](docs/weather-widget.png) | ![Swipe cards](docs/swipe-cards.png) | ![Voice input](docs/voice-input.png) |


## Quick start

```bash
git clone https://github.com/elenichas/motioncn.git
cd motioncn
npm install              # also installs the design-system linter (tools/ui-lint)
npm run dev              # http://localhost:5173 → /p/<project>
```

Then, for the project canvas:

1. **Add a project.** Press **+** in the sidebar and paste a repo link. Onboarding clones it next to motioncn,
   installs its packages, scans it and sets up its canvases. It works without AI; with the Claude Code CLI it also
   writes sample content and traces user flows.
2. **A project that is already listed** (its folder is in `src/projects/`) needs its repo checked out next to
   motioncn with its own packages installed (`pnpm install`, `npm install`…). The canvas says so when they are missing.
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
| `npm run build` | Generates the registry, typechecks and builds the static site into `dist/` |
| `npm run dev:share` | The same, reachable on your network with a share link: teammates see each other's pointers, selections and edits live ([Sharing](docs/user-guide/sharing.md)) |
| `npm run share:tunnel` | Shares the running canvas through Cloudflare (quick tunnel, or your own with sign-in) |
| `npm test` | Verifies each registry item installs on its own |

## Install components

Every component is a shadcn registry item:

```bash
npx shadcn@latest add https://YOUR-DOMAIN/r/mood-slider.json   # one component
npx shadcn@latest add https://YOUR-DOMAIN/r/all.json           # all 38
```

`registry.json` and `public/r/*.json` are **generated from the component files**:
- `scripts/build-registry.mjs` reads each file's imports to work out its stock shadcn components, npm packages and motioncn helpers.
- The description comes from the JSDoc above the component.
- `shadcn build` validates and emits the items.

Notes:
- Items depend on **stock** shadcn components.
- Two small accessibility patches in this repo are optional upgrades:
  - Slider forwards `aria-label` to its thumb.
  - Inactive Tabs triggers use `text-foreground/70` for AA contrast.
- `demo-state.tsx` comes along with each component. Outside the playground every component is simply enabled.

## Deploy (makes the install commands real)

`vercel.json` and `netlify.toml` are included.
1. Push to GitHub and import the repo on Vercel or Netlify. Build `npm run build`, output `dist`.
2. Set `REGISTRY_URL` and `VITE_REGISTRY_URL` to the live origin, e.g. `https://motioncn.vercel.app`.
3. Redeploy.

Until then, install commands use the placeholder `motioncn.example.com`. CI (`.github/workflows/ci.yml`) runs the build and the registry check on every push.

## Tests

| Command | What it checks |
| --- | --- |
| `npm run registry:verify` | Installs every registry item on its own into an empty project and typechecks it |

## Catalogue (38 components, 8 categories)

| Category | Components |
| --- | --- |
| Fun widgets | Weather, Music Player, Social Post, Star Rating, Dock, Pomodoro Timer |
| Swipe & gesture | Swipe Cards, Notification Stack, Todo Checklist, Swipe to Delete, Slide to Confirm |
| Sliders | Mood Slider, Price Range, Volume Knob, Timeline Scrubber |
| Data & charts | Filter Chart, Stat Card, Donut Breakdown |
| Skeuomorphic | Bookshelf, Day/Night Switch, Tilt Ticket, Retro Light Switch, Notebook Page Flip |
| Core controls | Morph Button, Sliding Tabs, OTP Input, Popover Form, Accordion, Command Palette |
| Landing page | Spotlight Card, Marquee, Testimonial Stack (placeholder copy), Feature Bento |
| AI | Reasoning, Prompt Input, Agent Task, Voice ↔ Text Input (simulated voice), Image Generation (illustrative art) |

## The rules every component follows

1. **Built on shadcn.** Each one composes stock components from `components/ui`. Where the animation needs new inner markup (Switch, Checkbox), it uses the same Radix primitive and shadcn classes.
2. **Adds motion.** Springs, gestures, layout transitions or a delightful detail.
3. **Three states.** `useDemoState()` / `useHover()` (`components/motion/demo-state.tsx`):
   - *Hover* plays the hover animation without a pointer. Elements marked `data-hover-target` also get their `hover:` styles.
   - *Disabled* uses `<fieldset disabled>`, and each component turns off its gestures.
4. **WCAG AA.** It passes the built-in scan in all 8 themes, light and dark. Rose, Orange, Green, Blue and Violet primaries are darkened from the official presets, so white text on them reaches 4.5:1.
5. **Installs alone.** `npm run registry:verify` must pass.

## Structure

```
src/
  components/ui/        stock shadcn components
  components/motion/    the 38 extensions + helpers (demo-state, slot-number, text-shimmer)
  canvas/canvas.tsx     the pan-and-zoom surface the project canvases are drawn on
  project/              the project canvas: routes, Components, User flows, Map, Audit
  preview/              the page each preview frame loads (a project's component or screen)
  lib/                  themes, a11y checks
  registry.tsx          the registry's components and categories
scripts/                registry build + verify
```

The app's own look (colours, type, layout values) is in [docs/theme.md](docs/theme.md); `npm run lint:ui` checks the chrome keeps to it.

## Adding a component

1. Create `src/components/motion/my-thing.tsx` on top of shadcn components, with a JSDoc above the export.
2. Register it in `src/registry.tsx` (with `file`) and add it to a category.
3. Add a hover animation and a disabled look.
4. Run `npm test` to check it installs on its own.

Licence: MIT. See `LAUNCH.md` for the launch checklist and post drafts.
