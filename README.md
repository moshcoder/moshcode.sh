# moshcode.sh

The home page for [moshcode](https://github.com/moshcoder/moshcode) — a metal
wrapper CLI for agentic coding.

Before this repo, `moshcode.sh` was a parked domain: it rendered as a tenant
config inside the `moshcoding` Next.js app (`configs/moshcode.sh.json`), the same
way `moshscript.com` and the rest of the parked names do. This is the real site,
on its own Railway service, so the product domain stops sharing a codebase with
the parking lot.

## Run it

```sh
bun install
bun start           # http://localhost:3000
bun run dev         # same, with --watch
bun test            # bun test
```

## What it serves

| route | |
|---|---|
| `/` | the landing page |
| `/commands` | all 51 commands, grouped |
| `/commands.json` | the same table as data |
| `/pricing` | what is free, what each credit pack costs and buys, and the button to buy |
| `/blog` | the post index |
| `/blog/<slug>` | one post |
| `/blog/rss.xml` | the feed (`/blog/feed.xml` is the same thing) |
| `/llms.txt` | a plain-text brief for agents |
| `/install.sh` | **302** to `https://moshcoding.com/install.sh` |
| `/healthz` | Railway's health check |
| `/robots.txt`, `/sitemap.xml` | the usual |

### `/install.sh` is a redirect, on purpose

There are two installers in this world and they are not the same script:
`moshcoding.com/install.sh` installs into `$MOSHCODE_HOME/pkg`, while the raw
`install.sh` in the CLI repo replaces `~/.moshcode` wholesale. Serving a copy
here would make a third one to keep in sync, and the first time it drifted
someone would lose a config directory. So the route redirects and `curl -fsSL`
follows it.

## The command table is generated

`data/commands.json` is built from the `<!-- COMMANDS -->` block in the moshcode
README, which the CLI itself emits with `moshcode help --markdown` and guards
with a test. So the site cannot advertise a verb that does not exist, or miss one
that does.

```sh
bun run sync:commands                               # pull from GitHub
MOSHCODE_README=../moshcode/README.md bun run sync:commands   # or a local checkout
bun run check                                       # exit 1 if it is stale
```

Re-run it after a moshcode release that adds or renames a command.

## The pricing page is generated too

The credit packs are sold by app.moshcode.sh, which lives in the moshcode repo
(`apps/pwa`), so this site cannot import its constants. `data/pricing.json` is
built from the source files that hold them: `PACKS` in
`apps/pwa/src/routes/credits.mjs` (what `POST /credits/buy` sells), and
`CHANNEL_COST` and `SIGNUP_BONUS` in `apps/pwa/src/lib/credits.mjs`. `/pricing`
renders from that file and nothing on the page is a number typed here.

The sync also confirms the purchase path the page's button leads to is still
there (`GET /dashboard` behind sign-in, carrying the form that posts to
`/credits/buy`). It fails if the path is gone or a constant stops being a plain
literal, so the page cannot show a price it had to guess or a button with no
checkout behind it.

```sh
bun run sync:pricing                               # pull from GitHub
MOSHCODE_REPO=../moshcode bun run sync:pricing     # or a local checkout
bun run check                                      # exit 1 if commands.json or pricing.json is stale
```

Re-run it after the app changes a pack, a channel cost or the signup bonus.

## Content

All copy lives in `src/content.mjs` — hero, sections, terminal panes and footer
links, as data. `src/site.mjs` is layout only, so a wording change never means
touching markup. Every terminal pane on the page is real output from the
moshcode README rather than an invented screenshot.

## The blog

Posts live in `src/posts.mjs`, one object each, with the body as an ordered list
of blocks (`h2`, `p`, `list`, `terminal`). `src/blog.mjs` renders the index, the
post page and the RSS feed from that array using the same chrome as the rest of
the site. Adding an entry is the whole publish: the index, the feed, the sitemap
and the canonical URL all come off it, and a test asserts every post is reachable
and carries its own canonical tag.

Paragraph and list text is authored markup and is passed through unescaped so a
sentence can carry a link. Terminal panes are escaped, so pasted output stays
verbatim and inert.

## Deploy

Railway, from `Dockerfile`, with `railway.json` setting the health check.
Pushing to `main` is the whole deploy.

MIT.
