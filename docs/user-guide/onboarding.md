# What onboarding sets up, with and without AI

Add a project from a repo link (**+** in the sidebar). Onboarding clones it next to Fettle UI's folder, installs what it needs,
scans it, and checks every component and screen on the running canvas. It works without AI for three kinds of app.

| The app | Components | Screens | Flows |
|---|---|---|---|
| **Next.js** (app router) | The files several places import, with sample content written from their props | Each page in `app/` that does not load data on the server | From the links between pages |
| **React with React Router** (Vite) | The same | Each route in the entry file that takes no parameter | From `<Link to>` and `<NavLink to>` between routes |
| **Plain HTML, CSS and scripts** | The classes the stylesheet gives a box of their own, found on the running page | The views the navigation links to | One flow through the navigation |

With the Claude Code CLI, onboarding also writes sample content for components that need real data, finds components
that only appear after an action, and traces flows a person would follow rather than every link.

## What is left out, and said

Each of these is listed in the onboarding notes, never dropped silently.

- **A route with a parameter** (`/clients/:id`): there is no id to show it with.
- **A page that loads its data on the server** (an `async` component).
- **A component that needs data it does not get**: it reads **Broken**, with the error. Give it sample content in
  `src/projects/<id>/specimens.tsx`, or run onboarding with AI.
- **A part of a page app that only a script writes** (a dialog, a result card): it appears after an action the canvas
  cannot guess.
- **3D scenes**: shown as a stand-in; their parts are counted, not listed.

## How a React Router app runs in a frame

A preview frame has the canvas's address, not the app's, so a browser router would match nothing. Onboarding copies the
app's entry file to `src/projects/<id>/router-app.tsx` with three changes: the browser router becomes a memory router
that starts at the screen's route, the line that mounts the app is dropped, and imports point at the repo. The same
file gives lone components the providers the app wraps around its routes (a store, a router), so they do not fail
with "used outside its provider".

## The Overview

Every project opens on its **Overview**: what it needs on this machine, where the work stands (open issues, what the
rules can fix, drafts, branches, merged), what was actually checked, and one next step. *What was checked* lists each
component as measured (at which widths and themes), not rendering, not reached by any flow, or not measured yet.
