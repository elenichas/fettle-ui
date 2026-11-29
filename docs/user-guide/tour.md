# The guided tour

A one-minute tour of the canvases: what each is for and the controls you use most. It is optional and never starts
by itself.

- **Take it**: the **?** button at the start of every toolbar → *Take the tour*. On a first visit the button offers it
  once; *Not now* is remembered, and the button stays.
- **Move through it**: **Next** / **Back**, or the arrow keys. Each stop opens its canvas and lights up the control it
  is about.
- **Stop**: **×** or **Esc**. The canvas you started from opens again. **?** then offers *Resume the tour* from where you
  stopped, or *Start over*.
- **Send it to someone**: add `?tour=1` to a canvas link and the tour starts when they open it.

Journeys' stops show only for a project with traced flows. Studies' stop says that it uses AI.

The stops are listed in `src/project/tour/steps.ts`; each points at controls tagged `data-tour="…"` in the chrome. A
stop whose control is not on screen shows its card in the middle instead.
