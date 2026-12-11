# Studies: what can be learnt about the journeys

Studies has three parts, from the most trustworthy to the least:

1. **Journeys, measured** (no AI). Fettle replays each traced journey on the app and measures it.
2. **Other ways to reach the goal** (made by AI, checked without it). Claude proposes alternative journeys as
   clickable prototypes; Fettle measures and checks them the same way.
3. **Agents try the app** (AI). A panel of Claude agents uses the app the way a person would.

Only parts 2 and 3 need Claude Code on this machine. Without it, part 1 works in full and the other two say why
they are off.

## Journeys, measured (no AI)

Fettle opens each journey from the **Journeys** canvas in a hidden frame, at a phone's size (390×844) and a
desktop's (1280×800), and presses its controls in order, exactly as Play does. Before each press it reads the screen:
where every control is, how big, what the screen asks for, how many words are in view. A control behind a closed menu
(a phone's navigation) is found by opening the menu, and that counts as one more press. Nothing else is guessed: if a
control is not on the screen, the journey stops there and says so, and the numbers cover the steps before it. Stopping
a run, or leaving the page, keeps the results it had.

The list shows, per journey: presses, characters typed, scrolls, pointer travel, an expert's time and small targets.
Open a journey for:

- **Summary**: the same numbers at both sizes, plus the hardest target (Fitts's index of difficulty) and the most
  controls on one screen (Hick's law: more choices, longer decisions).
- **Worth a look**: rules over the numbers (a main action below the fold, a target under 24 px, a screen with no way
  back, a main action that jumps around between steps, a journey longer than the shortest route the traced journeys
  allow). They are places to look, not problems people had.
- **Shared with other journeys**: the presses it starts with, and the screens it passes, that other journeys share.
- **The pointer's path**: every press over one picture (on a phone, over the reach of one thumb), and each screen as a
  wireframe with the control pressed and the move from the last press.
- **Steps**: per press, the target's size, thumb reach or pointer travel, choices, words, typing, whether there is a
  way back, and the time.

What the numbers are not. Times use the Keystroke-Level Model: an expert who makes no mistakes and never searches, so a
lower bound, never how long people take. Each press counts the same in that model, so phone and desktop times differ
only where scrolling or typing does. Thumb reach is a simple one-handed, right-thumb map. Sample data is the app's own.
Press **Measure again** after the app changes.

## Other ways to reach the goal (made by AI, checked without it)

On a journey's page, **Propose alternatives** asks Claude Code to design 1 to 3 other ways to reach the same goal. You
can say what to try ("fewer steps", "one page"). Claude reads the repo and writes only in
`src/projects/<id>/alternatives/<journey>/`: for each alternative a prototype (`<name>.tsx`) built from the app's own
components and theme, and a note (`<name>.json`) with its idea and the presses that walk it.

A prototype is a mock-up: it is not wired to the app's data or logic. Its code runs in Fettle's preview the way the
app's own code does, so read the file before you build on it. Fettle measures each one as soon as it lands, exactly
like the journey, and checks, with no AI, what it must keep, taken from the measured journey:

- it **opens**, and every press it lists is found;
- it **starts** where the journey starts (the journey's first screen with a heading), so presses compare like with
  like. If not, the differences are shown faded;
- it **asks for** each thing the journey asks for (the groups of choices on its screens, and the fields it fills), as a
  field or a group of choices labelled with the same words (a heading, plain text or a button does not count);
- it **ends** on the journey's last heading.

If a replay stopped part-way, the differences are shown faded with a note: they cover only the steps before it.

Each check is matched on the words on the screen, so it is evidence the alternative keeps the journey's asks, not
proof it behaves the same. **Try it** opens the prototype at a phone's or a desktop's size. Delete an alternative with
its bin; the files go with it.

## Agents try the app (AI)

On **Studies** you write short scenarios: who the person is, what they want to do, and how to tell they did it.
Fettle starts the app, then sends a panel of Claude agents to use it the way a person would: they look at the screen
and click, type, press keys, scroll and go back. They never see Fettle, the code, the page source or a shell. Each
agent reports back what it noticed as it went, and Fettle checks on the page whether it really got there.

## What agents can and can't tell you

Treat a study as a cheap first pass. Its results are hypotheses to check with people, not evidence about real users.

| Agents are good at finding | Agents miss |
|---|---|
| Blockers: a step nobody can get past | Real people's hesitation: agents take tidy, short paths |
| Labels and buttons that mislead | Trust: whether a person would believe the screen |
| Dead ends, and recovery that doesn't work | Taste: whether it feels right |
| Saying "done" when the app only looks done | Anything outside the screen (email, a second device) |

When you have no users yet, that first column is still worth a lot: it is what stops anyone.

## Scenarios

A scenario is a small Markdown file in `src/projects/<id>/studies/<slug>.md`, kept in git with the project. Edit it on
the canvas (the pencil) or in the file; the canvas shows a change to the file at once.

```markdown
---
title: Reserve a stay
persona: Someone booking a weekend away on their laptop
experience: some          # new, some or expert
patience: 3               # gives up after 3 tries in a row that change nothing
goal: Pick a stay, accept the house rules and reserve it
start: /
done-when: path /profile  # or: text You're booked, or: element role=button[name="Download"]
budget: 12                # at most 12 actions
flow: reserve-stay        # optional: the traced flow to compare paths with
---
They are in a hurry and have booked stays online before.
```

- **done-when** is one of three checks: the page is a path (`*` matches one part, as in `/stays/*`), some text shows
  on the page, or an element is there. Fettle checks it on the live page after the agent stops, with no AI. The agent
  never sees it.
- **Draft from flows** writes one scenario per traced flow, with no AI: the goal from the flow, the start from its
  first screen, done-when from its last. Check each one: a flow's last screen is not always proof the goal was met
  (two flows can end on the same page).

## Where the app runs

Set up once per project, and kept on this machine only (in Fettle's local state, never in git):

- **Local dev** (the default): the repo's own dev script, started in its folder on a free port from 5193, and stopped
  after the run. `{port}` in the command is that port; it is also in `$PORT`.
- **Local build**: the repo's build, then the command that serves it.
- **Build link**: any URL, such as staging or a pull request preview. A link that may be the live app asks before
  agents use it: anything they submit there is real. A bypass token for protected previews is kept like the other
  secrets and sent as a header.
- **Test account** (optional): given to the agents for when the app asks them to sign in. Use a test account.

Before every run Fettle checks that the app starts and its start page loads. If not, the run says **Setup failed**,
which says nothing about usability. Each report records the commit that was tested when it can be known.

## The agents

The default panel is three agents: Haiku 5.5 at low effort, Sonnet 5.5 at medium and Opus 5.5 at high. Change the
models and effort on the canvas; they run a few at a time (3 by default). Different models see the same screen
differently, which is the point of having more than one.

Before Run, each scenario shows a rough cost and time. A run on fix-lab with the default panel took 25 seconds and
cost $0.14 at API prices. On a Claude plan, it counts toward your usage instead.

### What an agent can do

Its only tools are the screen: **screenshot**, **click** a point, **type** into what has focus, press one **key**,
**scroll**, go **back**, and say **done** or **give up**. Before every action it must say what it notices, what it
expects and what it is doing, or the action is refused. Fettle, not the agent, holds the budget and the persona's
patience: an agent that runs out of either is stopped.

### How it is kept to the screen

Each agent is a Claude Code session with no built-in tools at all (no shell, no files, no web), only the screen
server Fettle starts for the run, no user settings or hooks, and an empty folder outside any repo. Before its first
action Fettle checks the tools the session really has; anything beyond the screen stops it. The screen returns
pictures and the address, never the page's text or code. A test sends agents to read a page's source and run a
command (`FETTLE_LIVE_AGENTS=1 npx vitest run server/studies/lockdown.live.test.ts`): they can't.

## The report

Open a report from a scenario's **Last run**, or from **Reports**. While it runs, it shows each agent's latest screen
and notes.

| Part | What it says |
|---|---|
| Result | **Done** (it said so and the check passes), **Gave up** (it stopped, or ran out of actions or patience), **Wrong outcome** (it said done but the check fails), or **Setup failure** (the app or the agent could not run). Gave up with a passing check means it got there without noticing: that is worth a look. |
| Path | Each agent's pages against the traced flow (the best path), with the actions it took beyond it, and drawn over the app's screens. |
| Where it hesitated | The same thing tried again, going back on itself, actions that changed nothing, long pauses. |
| What it misread | What it expected an action to do, and what the next screen showed instead, from its own notes. |
| Timeline | A screenshot after every action, with its notes. |

Each hesitation and misread says whether it looks like **the agent could not operate it** (a click beside the
control, a map or canvas it aimed at poorly) or **the interface was unclear** (a real button that did nothing, a card
that looks clickable and isn't). It is a guess from the log and the agent's own words, and labelled as one.

**Problems two or more agents hit** become findings (group *logic*, from a study). One agent's trouble stays in its
own tab. Reports are kept on this machine with their screenshots; delete one from the report or from **Reports**.
