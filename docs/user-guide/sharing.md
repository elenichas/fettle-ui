# Sharing the canvas with other people

The canvas keeps running **on your computer**. It uses your git login, your repos, and your Claude account for AI.
Other people open it in their browser, through your network or through Cloudflare. Everyone sees the others'
pointers, selections and edits live.

> Anyone you share with can do everything you can on the canvas. That includes **Send to repo** (it pushes with your
> git login) and **AI fix** (it uses your Claude account). Share only with people you trust that much.

## Who gets in

- **You, on this computer**: as always. Nothing changes for `localhost`.
- **Anyone else** needs the share link once. It is the canvas's address with `?key=…`. Their browser keeps the key
  for 30 days. Without it they see "Ask for the link".
- The key is made on first start and kept in `.canvas/share-key`. `npm run dev` prints the link. **To shut everyone
  out**, delete that file and restart: a new key is made. You can also set your own with `CANVAS_SHARE_KEY`.

## On the same network (office, home)

```bash
npm run dev:share
```

It prints `Share: http://192.168.x.x:5173/?key=…`. Send that link.

## Through Cloudflare, no setup (quick tunnel)

For someone who is not on your network. You need `cloudflared` (`brew install cloudflared`); a Cloudflare account
is not needed.

```bash
npm run dev            # in one terminal
npm run share:tunnel   # in another: prints https://<random>.trycloudflare.com/?key=…
```

The address is new each time, and it stops when you press Ctrl+C. The share key is what keeps it private.

## Through Cloudflare, with sign-in (your account)

This gives a fixed address on your own domain, and Cloudflare Access asks people to sign in before they reach the
canvas. Their signed-in email becomes their name on the canvas. Access is free for up to 50 users. You need a
domain on your Cloudflare account.

One-time setup (replace `example.com` with your domain):

```bash
cloudflared tunnel login                                  # opens Cloudflare in the browser
cloudflared tunnel create motioncn
cloudflared tunnel route dns motioncn canvas.example.com
```

Then write `~/.cloudflared/config.yml`:

```yaml
tunnel: motioncn
credentials-file: /Users/<you>/.cloudflared/<tunnel id>.json   # printed by "tunnel create"
ingress:
  - hostname: canvas.example.com
    service: http://localhost:5173
  - service: http_status:404
```

In the Cloudflare dashboard, go to **Zero Trust → Access → Applications → Add an application → Self-hosted**.
Set the domain to `canvas.example.com`, and add a policy that **allows** the people you want (their emails, or your
Google/GitHub organisation).

Each time you share:

```bash
CANVAS_SHARE_HOSTS=canvas.example.com npm run dev
CANVAS_TUNNEL=motioncn npm run share:tunnel
```

Send `https://canvas.example.com/?key=…`. With Access in front, the key is a second lock. Keep it anyway: it
also guards the canvas if Access is ever misconfigured.

## What people see

- **Pointers and selections** of everyone on the same page, in each person's colour.
- **Who is here**, at the bottom of the canvas. Press someone to go to their page. Press your own avatar to set your
  name (behind Access, your name is your email).
- **Edits in the Edit tab** reach everyone live. Changes to different properties all stay, even on the same element.
  When two people change the same property, the last change wins and both people are told.
- **Decisions, settled findings and policies** were already shared live, record by record.

Still one person at a time (see [the plan](../plans/proposed-features/06-multiplayer.md)): an AI fix on the same
component, and placing components on a page (the last one wins).
