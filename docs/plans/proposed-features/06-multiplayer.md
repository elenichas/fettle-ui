# Plan 6: Multiplayer (several people on one canvas, as in Figma or Miro)

**Outcome.** A team opens the same project canvas and works on it together. Each person sees who else is there,
where they are looking, their pointer, what they selected and what they change, live. Two people never lose each
other's work without being told.

Written 2026-11-16 on branch `feature/multiplayer` (from `main` @ `d7475e9`). **Built on that branch:** presence (6a),
the share key and Cloudflare sharing (6b), and merged Edit-tab edits (6c). The rest is a plan. How to share:
[docs/user-guide/sharing.md](../../user-guide/sharing.md).

**Decided (2026-11-16):** the app runs on the owner's computer, with their git login and their Claude account (they
pay for AI). Sharing goes through Cloudflare: a quick tunnel to test, or a named tunnel with Cloudflare Access for
sign-in. The app does not move to Workers: the Vite dev server, git and the Claude CLI have to run where the repos
are.

## What exists (inspected)

motioncn is a Vite dev server (`vite.canvas.ts`) plus a React canvas. That shape already gets it part of the way:

| Part | Shared today? | How it behaves with two people |
|---|---|---|
| Review state (`useStored`, `src/project/store.ts`): decisions, dispositions, triage, policies, families | **Yes, merged** | Sent as per-record operations (`diffOps`), applied by the server to what it has now, broadcast as `canvas:store`. Two people changing *different* records both keep their change. On the same record, the last change wins, silently. |
| Placements (`placements.json`) | Broadcast, not merged | `PUT` replaces the whole list. Two people placing at once means the last one wins. |
| Drafts (`drafts/<entry>.tsx`) | Broadcast through the file watcher | Only the server writes them (Autofix, AI fix), so no browser overwrites another's. Two AI fixes on one entry are the risk (see jobs). |
| Edit-tab edits (`drafts/<entry>.manual.json`) | **Was:** not broadcast, whole list, last one wins. A shared save timer could also drop a save. **Now (6c):** merged, see below. | |
| AI fix and Autofix jobs | One job per entry | A second start on the same entry replaces the first job's record. |
| Apply in repo, publish | Serialized | `repoLock` already queues git work per repo. |
| View (pan, zoom, page, theme, filter) | Per tab (URL and localStorage) | This is right: everyone keeps their own view. |
| Identity | **None** | There is no notion of "who". Commits, decisions and notes have no author. |
| Network | Localhost only | `npm run dev` listens on 127.0.0.1. Nobody else can reach it. |

So data sync is ~60% there (thanks to the store's design). The missing pieces are **presence**, **identity**,
**safe concurrent edits on drafts and placements**, and **a way for other people to reach the server**.

## The levels

Each level works on its own. Stop at any level and the app still works end to end.

### L1: one shared dev server on a network (slice 6a, built)

One person runs `npm run dev:share` (`vite --host`). Teammates on the same network, or through a tunnel such as
Tailscale, open its network URL. Everyone talks to the same server and the same files, so the existing broadcasts
already give live data.

Added on top: **presence**, over the HMR socket every canvas already has (no new dependency, nothing written to disk).

- `src/project/presence-model.ts`: types, colours, initials, screen↔world maths, and `PresenceRoom`, the server's
  in-memory list. It cleans everything it is sent (ids, a 40-character name, a `#rrggbb` colour, finite points).
  Unit tests: `presence-model.test.ts`.
- `vite.presence.ts`: receives `presence:update` and `presence:leave`. It broadcasts `presence:people` at most every
  50 ms, drops a session when its socket closes (`vite:client:disconnect`), and drops it after 45 s of silence.
- `src/canvas/presence.tsx`, drawn by `Canvas`, so the Components, User flows and Map canvases all get it:
  - **Live pointers** in each person's colour, with their name. They are kept in world coordinates, so they land on
    the same spot whatever each person's pan and zoom.
  - **Selection rings**: a ring in someone's colour, with their name, around the frame they pressed.
  - **Who's here** (bottom centre): avatars of everyone on the project, with the page each is on. Press one to go to
    their page. Your own avatar sets your name (kept in this browser).
  - A person is a browser. Two tabs are one avatar. Preview frames load the module but never announce themselves.

Checked by hand with two Playwright browsers against the Aspra canvas. Ada's pointer, selection ring and avatar
showed in Bo's tab. Following Ada to User flows updated Bo's bar. Closing Ada's tab removed her.

**Known limits of 6a**
- Over a component's preview (an iframe), the pointer stops at the frame's edge: the iframe takes the pointer events.
  Fix in 6b: the preview frame forwards its pointer position to the parent (`postMessage`, which it already uses for
  other messages).
- ~~No auth~~: fixed in 6b (share key).
- Names are self-declared, unless the person signed in through Cloudflare Access.

### 6b: share key and Cloudflare (built)

- `vite.share.ts`, the first middleware. Requests from this computer pass. Every other request, including one
  forwarded by cloudflared (`cf-ray`, `x-forwarded-for`), needs `?key=` once and then gets a 30-day cookie. Without
  it, the answer is a 401 page. The key is `CANVAS_SHARE_KEY` or `.canvas/share-key`. The HMR socket needs Vite's
  token, which is only in the gated `/@vite/client`.
- `allowedHosts` takes `.trycloudflare.com` and `CANVAS_SHARE_HOSTS`.
- `/__canvas/whoami` passes on `Cf-Access-Authenticated-User-Email` (only with `cf-ray`), and presence uses it as
  the name. On a LAN, someone holding the key could fake those headers to pick a name. That is cosmetic: they are
  already in.
- `npm run share:tunnel` (`scripts/share-tunnel.mjs`) runs a quick tunnel and prints the link with the key. With
  `CANVAS_TUNNEL=<name>`, it runs a named tunnel instead.
- Checked with curl: local 200; remote without a key, or with a wrong one, 401 (pages and API); with the key, a 302
  that sets the cookie; with the cookie, 200; a `*.trycloudflare.com` host is accepted; an unknown host gets 403.

### 6c: Edit-tab edits merged per property (built)

- `manualOps` / `applyManualOps` in `manual.ts`: a change is `{ selector, key (CSS property or #text), value, was }`.
  `PATCH /__canvas/manual` applies changes to what is saved now. Two people changing different properties, even of
  one element, both keep theirs. When the same property changed in between, the last change wins and comes back in
  `conflicts`, so the writer is told. The server broadcasts `canvas:manual` with who made the change.
- The canvas keeps what the server confirmed and what this tab has. Someone else's change is merged in under this
  tab's unsaved changes. When it is the component you have open, a notice says who changed what. Each component
  has its own save timer, and a failed save says so instead of failing silently.
- Tests: `manual-ops.test.ts`. Checked live: Bo had ArchMark open, Ada's change reached it, and the notice
  appeared.

### L2: safe concurrent edits (rest, next)

Make the data you can lose impossible to lose silently. This is mostly small server changes, in the spirit of the
store's per-record ops:

1. ~~Edit-tab edits~~: done in 6c. Drafts' code is written by the server only. If a code editor ever comes to the
   canvas, it uses `draft-versions` hashes as a `base`, and the server answers 409 when the base is stale.
2. **Soft locks on a component.** While someone has a component's Edit tab or fix step open, others see "Ada is
   editing" on its frame and panel (presence already carries `selected`; add `editing`). It is advice, not a lock.
   Anyone can still edit, after a warning.
3. **Placements as operations** (`add`/`move`/`remove` by entry), the same way as the store.
4. **Same-record conflicts in the store.** Send each op with the record's `at`. When the server's record is newer,
   still apply the op, but tell the other person ("Bo also settled this finding: *accepted* → *not an issue*").
   Last-writer-wins stays, made visible instead of silent.
5. **Jobs say who started them.** "AI fix running, started by Ada" instead of a second start replacing the first.
6. **Authors.** Decisions, dispositions and notes get `by: <name>` (an optional field, so the schemas stay
   compatible). The Send to repo PR body lists who changed what.

### L3: hosted, with accounts

For teams that are not on one network, and for anyone who is not a developer:

- **Auth in front of the server.** The cheapest real option: run behind Tailscale Serve, or a reverse proxy with
  GitHub OAuth (oauth2-proxy) that passes `X-Forwarded-User`. Presence then takes names from the proxy instead of
  self-declared ones. Add roles: *viewer* (no write routes) and *editor*. Publishing and AI stay with the host, or
  each person brings their own token.
- **Production server, not the Vite dev server.** Today the drafts *are* Vite modules (HMR renders them). A hosted
  version keeps a Vite instance per project as the render worker, behind a small API server that owns auth, the
  store, and the presence socket.
- **Where state lives.** It stays files in git (`src/projects/<id>/review/*.json`). That is a feature: the review
  is versioned with the code. The server becomes the only writer, and commits on a schedule.

### L4: real-time co-editing and collaboration features

Only worth it once L2/L3 are in use:

- **CRDT for text drafts** (Yjs + y-codemirror on the Edit tab) gives Figma-style simultaneous typing in one draft.
  Everything else (decisions, placements) is record-shaped and does well with ops plus visible conflicts. It does not
  need a CRDT.
- **Follow mode**: press an avatar to follow that person's view live (pan, zoom, page), as in Figma's spotlight.
  Presence carries the view at a low rate (≈4/s).
- **Comments pinned on frames**, with threads and @mentions, stored like the review state: `review/comments.json`
  plus the store's ops.
- **Activity feed**: "Ada fixed contrast on Button · Bo sent 3 fixes to the repo". Built from the store broadcasts
  that already exist.
- **Cursor chat** and reactions, à la Figma/Miro. Cheap on top of presence, but nice-to-have.

## Build vs buy

| Option | Fit |
|---|---|
| **Own socket (what 6a does)** | No dependency, uses the HMR channel, enough for presence and the op-based sync up to L3. |
| Yjs (`y-websocket`/`y-protocols` awareness) | The standard for presence + CRDT text. Bring it in at L4 for draft co-editing. Its awareness protocol could replace `vite.presence.ts` then. |
| Liveblocks / PartyKit / Supabase Realtime | Hosted rooms, presence and storage. This is the fastest route to a *hosted* product. It also moves state out of git and adds a vendor, which goes against "the review lives in git next to the code". |

**Recommendation:** keep the own-socket approach through L2 (it is small and fits the existing store). Decide on L3
hosting before adopting any vendor. Add Yjs only for the draft editor at L4.

## Decisions

1. Share key: built (6b).
2. L2 order: Edit-tab edits first (6c, built). Next: soft locks ("Ada is editing"), placements as operations,
   authors on decisions, and jobs that say who started them.
3. Hosting: the owner's computer plus Cloudflare Tunnel and Access (decided 2026-11-16).
4. AI: the owner's Claude account for now. Per-person accounts can come later.
