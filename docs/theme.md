# Fettle UI's theme

The colours, type and layout values of Fettle UI's own chrome: the sidebar, toolbars, panels and the Overview and
Audit pages. A project's previews render in their own frames, with the project's theme, and never read these.

Where they live:

| | |
|---|---|
| `src/index.css` | every token, the type scale, the layout variables and the few utilities built on them |
| `src/lib/tones.ts` | the class names for a status: `SOFT`, `SOLID`, `DOT`, `TEXT` by tone |
| `src/project/layout.ts` | the layout values in px, for code that measures (fitting frames, panning clear of a panel) |
| `src/project/chrome.tsx` | the shell, toolbar and navigation every canvas shares |
| `src/project/logo.tsx`, `public/favicon.svg` | the mark |

## Colour

Neutrals are tinted slightly toward the brand magenta. One brand colour, four status colours, and two states with a colour of their own (new from main, not in main yet).

| Token | Class | Use it for |
|---|---|---|
| `--primary` | `bg-primary`, `text-primary` | the primary action on a screen, where you are (current canvas, current stage), work done on the canvas (drafts, decisions, AI) |
| `--danger` | `bg-danger`, `text-danger` | fails, broken, blocking (P1) |
| `--warning` | `bg-warning`, `text-warning` | needs a look, partly done (P2) |
| `--success` | `bg-success`, `text-success` | passes, merged, verified |
| `--info` | `bg-info`, `text-info` | in progress, lint, Autofix |
| `--muted-foreground` | `text-muted-foreground` | secondary text, not checked, nothing to do (P3, P4) |
| `--incoming` | `bg-incoming`, `text-incoming` | new from main, not reviewed yet (cyan) |
| `--pending` | `outline-pending` | the dotted outline on what main does not have yet (yellow) |
| `--selection` | `ring-selection`, `text-selection` | what is selected on the canvas |

Each status colour reads as text on the background and as a fill under white text (`text-on-status`).

**Soft by default.** A status chip is a tint and coloured text: `SOFT.danger` (`bg-danger/10 text-danger`). Use
`SOLID` only for the one thing on a screen that must be seen first (a P1, a regression). A pressed toggle is a soft
brand tint (`toggleClass` in `chrome.tsx`), not a solid fill.

Never write a palette colour (`text-red-700`, `bg-zinc-100`, `#0d99ff`): `npm run lint:ui` fails on them.

## Type

Geist and Geist Mono, self-hosted (`@fontsource-variable`). Tailwind's scale, plus the two sizes dense chrome needs:

| Class | Size | For |
|---|---|---|
| `text-2xs` | 11px | small caps labels, chip text |
| `text-xs` | 12px | secondary lines, captions |
| `text-ui` | 13px | the chrome's running text: panels, lists, tables |
| `text-sm` | 14px | buttons, toolbar, titles of rows |
| `text-md` | 15px | section titles |
| `text-lg` and up | | page titles |

## Layout

| Variable / constant | Value | Utility |
|---|---|---|
| `--sidebar-width` / `SIDEBAR_WIDTH` | 260px | `w-sidebar` |
| `--panel-width` / `PANEL_WIDTH` | 420px | `w-panel`, `right-panel` (clear of it) |
| `--chrome-gap` / `CHROME_GAP` | 12px | `max-w-viewport` (window less the gap on both sides) |
| `--canvas-top` | the toolbar's bottom, published by `useToolbarHeight` | `top-canvas`, `max-h-below-toolbar` |

`left-chrome` and `pl-chrome` keep floating chrome clear of the sidebar: the canvas shell sets `data-sidebar`, and the
CSS picks the offset, so no component computes `sidebarOpen ? 284 : 12` itself.

## Checking it

```bash
npm run lint:ui          # the scan's own linter, on the app: fails on raw colours
npm run lint:ui -- --all # every finding
```

What it still reports, on purpose: `calc()` widths and `transition-[left]` (no scale to move to), and inline styles that
carry measured values (positions and sizes on the canvas, colours being edited).

## Motion

One flourish: selecting a new component, screen or map node throws a short burst of sparks from the pointer (or from
the focused frame, by keyboard), like a file on a fresh casting. `src/canvas/sparks.tsx`: plain DOM and the Web
Animations API, drawn from the theme's magenta and yellow, about 0.6s, and nothing at all under
`prefers-reduced-motion`. Pressing the selected component again, or shift-adding one to a comparison, stays quiet.
