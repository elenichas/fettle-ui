# Studies: agents try the app

**Studies uses AI.** It is the one part of Fettle that needs it: Claude, through Claude Code on this machine. Nothing
else in Fettle depends on it. Without Claude Code, the canvas still shows your scenarios and past reports, and Run is
off with the reason.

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
