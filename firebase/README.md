# Firebase for Nolan's and Grayson's Games

Nolan's and Grayson's Games keeps its shared numbers in a free Firebase Realtime Database:

- everyone's game ratings (how many people gave each star),
- bug reports from the last 30 days,
- plays per game: per day, and an all-time total,
- the links people make on our wildcard domains,
- who's on the site right now, and what game they have open,
- the visit counter for every one of our sites.

Everything else (favorites, notes, settings, your own ratings) still stays in each visitor's browser.

The site talks to Firebase through its REST API, so there's no Firebase script to load. Visitors are
signed in anonymously the first time they rate, report a bug, play for a minute or visit: no account,
no email, just a random ID kept in their browser. Until `index.html` has a Firebase config, all of
this is off and the site works exactly as before.

## Set it up (about 10 minutes)

1. Go to <https://console.firebase.google.com>, sign in with a Google account and click
   **Create a project**. Any name works (for example `ngg`). You can turn off Google Analytics.
2. In the left menu, open **Build → Authentication**, click **Get started**, then on the
   **Sign-in method** tab pick **Anonymous**, switch it on and click **Save**.
3. Open **Build → Realtime Database** and click **Create Database**. Pick a location (the United
   States is fine), choose **Start in locked mode**, and click **Enable**.
4. Still in Realtime Database, open the **Rules** tab. Delete everything in the box, paste the whole
   of [`database.rules.json`](database.rules.json), and click **Publish**.
5. Click the gear next to **Project Overview** → **Project settings**. Under **Your apps**, click the
   web button (`</>`), give it a nickname (for example `Nolan's and Grayson's Games`), leave Firebase Hosting off, and click
   **Register app**. The code it shows has a `firebaseConfig`. You need two values from it:
   - `apiKey`, which looks like `AIzaSy...`
   - `databaseURL`, which looks like `https://ngg-12345-default-rtdb.firebaseio.com`
     (or ends in `firebasedatabase.app`). If it's missing, copy the address shown at the top of the
     Realtime Database **Data** tab.
6. In `index.html`, search for `const FIREBASE` and fill in the two values:

   ```js
   const FIREBASE = { apiKey: 'AIzaSy...', databaseURL: 'https://ngg-12345-default-rtdb.firebaseio.com' };
   ```

   Then bump the version and `SHELL_CACHE` in `sw.js` as usual, so visitors get the new page.

These two values are meant to be public. Every visitor's browser needs them, and they only let
people do what the rules allow. The rules are what keep the data safe, so never loosen them to
`".read": true, ".write": true`.

## Updating the rules

When a new version of the site needs new rules (1.13.0 did, for all-time plays and shared links, and
1.15.0 did, for who's online),
open **Realtime Database → Rules**, replace everything with the new
[`database.rules.json`](database.rules.json) and click **Publish**. The site keeps working before
you do: it counts plays the old way and keeps new links on each visitor's device until the rules
are there.

## What the rules allow

The database starts locked: nobody can read or write anything except what's listed here, and nobody
can download the whole database at once.

| Path | What it holds | Who can read | Who can write |
|---|---|---|---|
| `r/<game>/s1` … `s5` | How many people gave the game 1 to 5 stars | Anyone | Only +1 to the star you picked and −1 to the star you had, at the same time as your own vote |
| `v/<you>/<game>` | Your vote, 1 to 5 | Only you | Only you, and only together with the matching counts |
| `b/<game>/d<day>` | Bug reports that day: `n` total, `l` won't load, `c` crashes or freezes, `s` no sound, `k` controls, `o` something else | Anyone | +1 to today's total and +1 to one kind, once per person per game per day. Days more than 31 days old can be deleted by anyone signed in |
| `bu/<you>/<game>` | The last day you reported that game | Only you | Only you, with a report |
| `p/d<day>/<game>` | How many people played the game for at least a minute that day | Anyone | +1 for today, once per person per game per day. Days more than 31 days old can be deleted, except `ptStart` and the days before it |
| `pu/<you>/<game>` | The last day you played that game | Only you | Only you, with a play |
| `pt/<game>` | All-time plays from the day after `ptStart` on | Anyone | +1, only together with a play |
| `ptStart` | The day all-time totals began | Anyone | Set once, to today |
| `l/<name>` | A link someone made: `d` which domain (0 funnysmp.org, 1 heavenssmp.net, 2 walkingdown.shop, 3 open2play.online), `t` when | Anyone | New names only, made of the site's word lists (like `brave-teal-otter`), with a free slot. Never changed or deleted |
| `on/<you>` | You're on the site right now: `t` when your tab last checked in (once a minute), `g` the game you have open | Anyone | Only you, with today's time. Removed when your tab closes or goes to the background; anyone can remove an entry over 10 minutes old |
| `lu/<you>/d<domain>/s0` … `s4` | Your 5 link slots on each domain: the name and when | Only you | Only you, with a new link. A slot frees up 7 days after it was used, so it's 5 links per domain per week |
| `visits` | Visits to every one of our sites, from everyone | Anyone | +1, at most once every 30 minutes per person |
| `vu/<you>` | When you last counted as a visit | Only you | Only you, with a visit |

`<game>` is the game's file path, made safe: `games/ugs/retrobowl.html` becomes `ugs~retrobowl`.
`<day>` is the number of days since 1970 in UTC, by Firebase's clock. "Today" in the rules is always
Firebase's today, so a visitor can't report or play for another day by changing their clock.

Old bug reports go away on their own: the site deletes a game's reports older than 31 days whenever
someone opens it, and about one visitor in ten clears daily plays older than a month once a day (they're
already in the all-time totals by then).

### Rankings

The **Top rated** shelf and sort use a Bayesian average, so a game needs several good ratings to
rank high. Every game starts with 5 pretend votes at the site's average rating (3.5 until there are
20 ratings in total). One 5-star vote scores 3.75; nine 5s and one 4 score 4.43, so that game ranks
higher.

**Most played** uses all-time plays: `pt` plus every day up to `ptStart`, which is the day the first
visitor arrived after the rules got totals. Each person counts once per game per day.

## Limits of the free plan

The free (Spark) plan is enough for a site this size. The ones to know:

- **10 GB downloaded a month.** Visitors download everyone's rating counts at most every
  10 minutes and the week's plays at most every 30 minutes, which is a few KB to a few hundred KB
  depending on how many games have been rated and played. Watch it in **Realtime Database → Usage**.
- **1 GB stored.** Each vote or play record is a few dozen bytes.
- **100 connections at once.** The REST API only holds a connection open while a request runs,
  so this is rarely reached.
- **New anonymous users per network address.** Firebase limits how many new anonymous users one
  IP address can create per hour. A whole school often shares one address, so on a busy first day
  some new visitors may not be counted until later. They can still play; the counts just catch up.

## Good to know

- **Nothing here is perfectly cheat-proof.** Someone could clear their browser to get a new
  anonymous ID and vote again. The rules stop everything else (changing other people's votes,
  adding more than one, wiping counts), and the per-hour sign-up limit slows that down.
- **Don't edit rating counts by hand.** A game's counts and the votes behind them have to match, or
  people who voted on that game can't change their vote. To start ratings over, delete `r` and `v`
  together in the **Data** tab. Each visitor's browser then sends their ratings again on their next
  visit.
- **Resetting a person:** "Reset everything" in Settings takes that person's votes out of the
  counts before it clears their browser.
