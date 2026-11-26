# Journeys

Every screen of the app and every way between them, on one canvas. You can follow one flow, play it on the live
app, fix what gets in the user's way, and record new flows by clicking through. Journeys replaces the User flows and
Map canvases: their old links (`/flows`, `/map`, `?c=flows`, `?c=map`) open it, and a User flows link opens its flow
in a row. It needs traced flows (`src/projects/<id>/flows.ts`).

## The map

Every flow merged into one graph.

- **A screen is shown once**, whichever flows pass through it. Two flow screens are the same screen when they start
  from the same preview with the same presses, or show the same component under the same title. Set `mapId` on a
  flow screen to merge two screens anyway, or to keep them apart.
- **Arrows** are what the user does on one screen to reach the next, with the state change in the code behind it.
  A red dashed arrow cites code that is no longer in the repo: trace that flow again.
- **Each journey has its own colour and number.** The colours are picked to stay apart for red- and green-blind
  eyes, and the number goes everywhere the colour does (arrow labels, markers, the key), so colour is never the only
  cue. Where journeys share a step, their lines run side by side (one strand per journey, each on the same side every
  time), so you can follow one through the screens it shares.
- **Start and Goal markers**: a tag with the journey's number on the left of the screen it starts on, and a flag on
  the right of the screen it ends on. Zoomed far out they shrink to the number and icon. Press one to follow that
  journey; hover or focus it to light it up.
- **Lights**: every screen has two, just outside its top corners. The left one is the way back, the right one the
  way on. Green (✓): checked on the live screen and fine. Amber (!): needs a look (a page with no way back, fields with
  no way to submit). Red (×, pulsing): stuck (an overlay with no way to close it, nothing to press, or the canvas
  could not press its way to the screen). Grey, dashed: not checked yet: the live checks run once the screen loads, so
  zoom in. A fork badge (⑂ 2) beside the right light says the screen splits two ways. A screen where a journey starts
  has no left light, and one where it ends has no right light (its Goal marker says so). Zoomed far out, only red and
  amber lights stay. Press a light and the screen's card opens with what it means first.
- **A red, dashed arrow** goes into a screen the canvas could not reach: a press on the way was not there (the app
  changed, or the flow names it differently).
- **The key** (bottom left) lists every journey with its number and colour, its steps, and a mark when its screens
  have issues (×) or warnings (!). Hover or focus a journey to light it up; press it to follow it. Below, what the
  lights mean. It folds away, and folds itself while a card is open.
- **Keyboard**: Tab reaches the markers, the lights, the key and the toolbar (the live screens are left out until you
  select one). A card takes focus when it opens and gives it back when it closes. Escape closes the screen's card,
  then stops following the journey.
- **Select a screen** and its card opens on the canvas, beside the screen and tied to it by a dashed line: its flows
  (*Follow* picks one), the steps in and out, its checks, and the components it is built from (*Open component*).
  The card follows the screen as you pan and zoom, and sits on whichever side has room. On a phone, cards are a
  sheet at the bottom of the window: low at first, so the journey stays in view above it (the view leaves room for
  it), and taller with its handle. The key folds away while a card is open, and on a phone it is hidden then.
- **Keys**: `F` (or Shift+1) fits the map, `C` centres the selected screen, `+` and `-` zoom, Esc deselects.
- Screens are title cards below 15% zoom, and load four at a time as they come into view.
- **Priorities** (flag button): each screen shows the highest priority of the open issues it shows, and how many.

## Follow a flow

Pick a journey in the toolbar, in the key, on a Start or Goal marker, or with *Follow* in a screen's card. Its line
lights up (the arrows hold still: only Play moves them), its steps are
numbered on the screens, and the rest fades. A screen the flow comes back to shows both numbers. The flow's card
opens on the canvas at the journey's start, left of its Start marker (the view leaves room for it): its goal, Play (and where
and why it stopped), its friction and its findings. The steps are on the map. Drag it by its header to put it anywhere: it then stays there on the
canvas, moving as you pan and zoom. Double-click the header to put it back. *Every journey* in the toolbar menu, pressing the journey again in the key, or Escape goes back to
the whole map.

**Lay out in a row** straightens the picked flow into a row, one screen per step, the way User flows showed it, so
you can read it in order and compare steps. The toolbar, the panel and the Checks switch are the same in both
layouts. A screen moved by hand stays where you put it in each layout.

## Play

**Play**, in the flow's card, presses through the flow on a live copy of the app and travels the journey with it.
The copy runs unseen: the screens on the canvas never change while Play runs. First it loads the journey's screens
(*Getting the journey's screens ready…*), so none of them is still opening as Play reaches it; while it runs, only the
journey's own screens load. At each step it presses the control on the screen the user is on, then the view glides
along the journey's arrow to the next screen: the arrow fills in, in the journey's colour, behind a dot, and a ring
moves to the next screen. It stays there a moment, then goes on. The arrows move only while Play travels them. If you pan or zoom during a trip,
the view is yours; Play goes on without moving it.

While Play runs, the card folds into a bar at the top of the canvas, so it never covers the screens being played: the
journey, the step it is on, a segment per step (green when proved, red when blocked), and *Pause*, *Step* (one step,
then wait), *Restart* and the speed (0.5×, 1×, 2×). *Show the journey card* (the expand button) brings the card back;
the × stops Play. Screen readers hear each step as it plays, and where Play stopped. No AI.

A confirmation the app asks for is answered yes.

**What Play proved shows on the map**, the way usability tools mark a path walked: each arrow Play pressed through
gets a green tick on its label, and the one it stopped at turns red. Every
journey played since the page opened keeps its ticks on the map (they are not saved: play again after a reload).

**When a step breaks, Play is blocked there**, like a road closed on the way. The trip stops halfway along the
arrow, a stop sign stands on it with what happened and the code line the flow cites for it, the rest of the arrow is
red, and the ring turns red on the screen the user is stuck on. The bar says *Blocked at step N*; the
card says it too. What blocks a step:

- the control the flow names is not there (the app changed, or the flow names it differently);
- pressing it changed nothing;
- the app threw an error.

The pressing is `src/project/canvases/journeys/play.ts`: pure and tested, so the same plan can later replay flows
headlessly on a pull request.

## Checks on the journey

Whether the user can get where they want, and back, and how easily. This is about the journey, not how screens look
(the Components canvas and the Audit cover that). **Logic** in the toolbar lists the findings, with *On <screen>* to
go to each one. **Checks** in the toolbar has two toggles, *Components* and *Logic*: turn on either, both or neither.
*Components* shows each screen's accessibility chip; *Logic* shows its logic chip. The selected screen's panel shows
the same sections (both when neither is on). Logic findings are on screens and journeys, never on a component's
badges. The code lives in `src/project/canvases/flows/flow-logic.ts` and `experience.ts` (pure, tested); the live
screens report through `src/preview/controls.ts`.

Found by code, with no AI:

| Check | From | What it finds | Fix |
|---|---|---|---|
| No way back | live screen | A sheet, modal or drawer with no Close, Cancel, Done or Back control (an issue). A page reached by pressing with no Back, Home or navigation bar (a warning). An arrow on the map back towards the start counts as a way back. | AI fix, made like the app's other ways back |
| Dead end | live screen | Nothing to press and nothing to fill in. | AI fix (a way back, made like the app's others) |
| Does nothing | live screen | A button with no handler on it or around it (React apps only). Real links, submit buttons in a form and labels count as handled. | AI |
| Can't submit | live screen | Fields, but no Save, Continue or submit button and no form that sends on Enter. Search fields are left out. | AI |
| Same name, different place | live screen | Two links with the same name that go to different places. | AI |
| Inconsistent labels | live screens | The same action named differently on different screens: Back on one, Go back on another. | Autofix |
| One action, two places | map | The same action on a screen leads to different screens in different flows. | AI |
| No confirmation | map | Delete, remove, discard, sign out and the like go straight to a page, with no modal, sheet or confirmation step. | AI fix, made like the app's other confirmations |
| Overlay on overlay | map | A sheet or modal opened on top of another. | AI |
| Buried deep | map | More than 5 presses to reach a screen, not counting a wizard's Continue and Next. | AI |
| Exit to nowhere | map | An exit's `toScreen` names a flow screen that does not exist. | By hand, in `flows.ts` |
| No way to undo | live screens | An action whose counterpart is on none of the screens checked: Sign in but no Sign out, Add but no Remove. | AI |
| Missing states | the step's code | A step whose code fetches or submits, with no loading, empty or error state in it. (Not the component's own missing-state note: that is a design finding on the component.) | AI |
| No feedback | Play | A press that changed nothing the user can see: no new screen, no dialog, no message. | AI |
| Inconsistent steps | the flow | A wizard's main button says different things on different steps (Continue, then Next). | Autofix |
| No progress | live screens | Three or more form steps in a flow, and none shows a step or progress indicator. | AI |
| Unreached screens | the app's routes | A page of the app no flow reaches. Record a flow to it. | By hand |
| Friction | the flow | Presses and fields to fill, compared across flows: a flow more than twice the usual, and at least four more, is a warning. The journey card shows its clicks, fields to fill and screens either way. | AI |

Live checks run on each screen once it has loaded. The menu says how many have been checked: zoom in or move around
to check more.

**Settle** sets a finding aside, with a reason: *Intentional*, *Not real* or *Filed*. It is saved with the project
(`src/projects/<id>/review/logic-settled.json`), so everyone sees it, and it is listed under *Settled* in the menu,
where *Open again* brings it back. What *Fine as it is* kept in a browser before is moved in once, as intentional.

**Review with AI** (optional, in the same menu): Claude reads each flow's goal, what every checked screen offers,
and what code already found. It suggests up to 8 missing steps or actions, such as a review before paying or a way to
edit or undo. It may read the repo but changes nothing. Its suggestions are labelled *AI*, are saved in
`.canvas/flow-review/<project>.json`, and the call appears in the AI activity log. Without Claude Code installed, the
code checks work as before.

## Fix a journey

Journey findings are fixed the way component findings are: Autofix where a rule is enough, AI for what needs
judgment. A fix to how people move through the app follows how the app already does it: a control dropped at the
top of a screen is not a way back.

- **Autofix** (no AI), on the finding: *Inconsistent labels* and *inconsistent steps*. Every screen says the label
  most of them use (a tie goes to the plainest: Back, Close, Continue). The flows' presses are renamed to match, and
  back again on Undo. When the labels are not written as text in the screens' files, the AI fix is offered instead.
- **Fix with AI**, for the rest: Claude gets every flow through the screen, in order, with the presses and the code
  each step cites. It writes a draft of the screen's component, like any AI fix.
  - *No way back* and *Dead end*: the canvas first finds how the app goes back elsewhere, with no AI: the map's
    arrows that go back (they say Back or Close, or undo another arrow; with the code they cite) and the Back and
    Close controls on the live screens, with the file that draws each, the most like this screen first (a sheet's Close for a sheet, a page's Back for a
    page). The finding names the closest ones (“Made like the app's other ways back: …”). Claude reads their code and
    makes the way back the same: the same control, in the same place, going back the same way. If the app has none
    to follow, it changes nothing and says so.
  - *No confirmation*: the same, from the app's other confirmations.

  Without AI, these findings show the same examples, to make the change by hand.
An Autofix shows on the canvas at once: the screens render with it, and the map shows it as a **ghost change**,
dashed in magenta: the new label. Then **the flow through it replays by itself**. The finding clears when the replay passes; if it stops, the finding says at which step. *Replay* plays
it again, *Undo* takes the fix back. The fix waits in **Send to repo** with the other changes made on the canvas, and
goes to the repo with them.

## Record a flow

**Record a flow from here**, in a screen's panel, opens that screen live. Click through it as a user would: each
press is a step, named the way a flow presses it, and titled after the screen it led to (or *After “Press”*). *Start
again* reloads it. *Save as a flow* writes it into `src/projects/<id>/flows.ts` under *Flows recorded on the canvas*,
and it plays and is checked like the others. No AI: it closes the gaps the traced flows leave.

## Copy as Mermaid

**Mermaid** in the toolbar copies the picked flow, in order, or with no flow picked, the whole map, as a Mermaid
diagram to paste into docs or a pull request. Overlays are rounded, places off the canvas are dashed circles, and
arrows that cite code no longer in the repo are dotted.
