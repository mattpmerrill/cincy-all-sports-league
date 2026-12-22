# Architecture

One Next.js app at the repo root, backed by Supabase (Postgres, Auth, RLS). Code is organized in
layers that may only depend downward. ESLint (`eslint-plugin-boundaries`) enforces the direction
and dependency-cruiser blocks import cycles, so violations fail `pnpm check`.

## Layers

```
            app            routes: compose features, no logic
           /   \
    features    ui         vertical slices; presentational kit
     /   |   \    \
 data  integrations  \    repositories + mappers; ESPN adapter
     \   /            \
     domain            |   pure rules: scoring, standings, sport catalog
        |              |
       lib  <----------+   env, Supabase clients, logger, Result
```

| Layer          | May import                          | Notes                                                                                                                                                      |
| -------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app`          | features, ui, domain, lib           | Routes only. Never touches `data` or `integrations` directly.                                                                                              |
| `features`     | data, integrations, ui, domain, lib | Never another feature.                                                                                                                                     |
| `data`         | domain, lib                         | The only place queries are built. Maps rows to domain types.                                                                                               |
| `integrations` | domain, lib                         | One adapter per vendor (`espn`, `resend`, `webpush`). Only features import them.                                                                           |
| `ui`           | domain, lib                         | Props in, markup out.                                                                                                                                      |
| `domain`       | domain only                         | No React, Next, Supabase or Node. Also declares ports (`PushNotifier`, `PushStore`) that `integrations` and `data` implement without importing each other. |
| `lib`          | lib only                            | Generic plumbing with no business meaning.                                                                                                                 |

## Request flow

Every request that reaches data follows one chain:

```
route / server action  ->  service (feature)  ->  repository (data)  ->  Supabase (RLS)
   transport + auth         the use case            builds the query        final authority
```

- The **route or action** parses input with Zod, checks who is calling, and translates a `Result`
  into a response.
- The **service** is the use case. It loads facts through repositories and calls pure domain
  functions (for example, `calculateParticipantPoints`).
- The **repository** builds queries and maps rows to domain types. Rows never travel upward.
- **RLS** decides what each caller can read or write, regardless of what the app checks.

## Scoring flow

The database stores facts (wins, rounds reached, major finishes, final ranks). Points are computed
in `domain/scoring` from those facts and the scoring rules. See
[ADR-001](decisions/ADR-001-scoring-in-domain-db-stores-facts.md).

```
ESPN public API -> integrations/espn (validate, map) -> features/sync -> data (upsert facts)
                                                                              |
page -> feature query -> data (read facts + rules) -> domain (points, ranks) -> render
```

Sync runs from a `CRON_SECRET`-guarded route on a schedule and uses the server-only secret key.
Sync flow, in order:

```
pg_cron (every 30 min) -> POST /api/cron/sync (bearer CRON_SECRET, constant-time check)
  -> syncLeague({ now, sports? })
     per sport, 4 at a time, failures isolated, each writing a sync_runs row:
       outside season window ........ skipped (noted once a day)
       ResultsProvider.fetchFacts ... records | stages (+bye implication) | majors | ranks
                                      every season-dependent ESPN call states its season type and
                                      the answer is checked against it (see "Season type" below)
       planSportSync (pure) ......... facts + existing rows -> upserts / deletes, locks respected;
                                      a win or tie count is never lowered by more than 1 (else the
                                      sport run fails with record_regressed and writes nothing)
       applyChanges ................. idempotent upsert on (season, participant, rule, event)
       applyRecords ................. same fetch: participant_records, only rows that changed;
                                      a failure is logged and never fails the run
     if anything changed:
       standings_snapshots upsert for today (scoreParticipant -> scoreFantasyTeam -> rankStandings)
       revalidateLeague() ......... drops the cached public read model
```

### Records

A pick also shows its participant's record ("10-4", NHL "30-20-5", MLS "12-8-6", NFL "10-6-1" only
when there is a tie). It is the regular season, except college football, which also counts bowl
games (College Football Playoff games never count; see
[ADR-008](decisions/ADR-008-college-football-bowl-wins.md)). Records are display facts, not scoring facts, so they live
in their own table, `participant_records` (one row per season and participant: wins, losses, ties,
OT losses). Wins keep scoring through `participant_results`, and nothing in `domain/scoring` reads a
record ([ADR-001](decisions/ADR-001-scoring-in-domain-db-stores-facts.md) is unchanged).

- **Write.** The ESPN standings call (pro) or team schedule (college) that already feeds wins also
  carries losses, ties and NHL OT losses. `applyFacts` writes them right after the results, through
  `data/participant-records.repository.ts`, from the same fetch (no extra ESPN calls). A team
  schedule answers for one season type, so a college football team costs a second call for its
  postseason schedule (regular season is `seasontype=2`, postseason is `seasontype=3`); if either
  call fails, or answers for another season type, the whole fetch fails, so a win count is never
  written lower and then higher again. Only rows that changed are written, so a quiet run touches
  nothing. Free agents ride the same path, in the 30-minute run for league-wide feeds and in the
  daily pool job for college. A records failure is logged and swallowed: it must not fail scoring, withhold the snapshot or delay score alerts. Because a loss
  changes a record but no score, a run whose only change is a record still drops the cached model.
- **Read.** `LeagueData.records` carries every record of the season. `buildLeagueModel` attaches a
  `RecordLine` to each `ScoredPick` and `SportPickRow`; the free-agent board attaches one per row. The
  format per sport is `recordStyle` in `domain/sports/sports.ts`, applied by `domain/records`.
  Before a sport's first game there is no row (or an all-zero one), and nothing is shown.
- **Athletes** (WTA, PGA) have no record. Their line ("No. 4 WTA", "No. 12 FedExCup") is read from the
  `final_rank_band` result they already have, whose quantity is the actual rank.
- **Access.** Public read like `participant_results`; only `service_role` writes (no admin edit path,
  since a record is ESPN's number).

Free agents ride along: where ESPN's feed is league-wide (pro sports, WTA, PGA) the same fetch
already covers the whole pool, so the 30-minute run scores free agents with no extra ESPN calls.
College free agents (one ESPN call per team, two for football) are scored by the daily pool job instead, in chunks
of 60. See "Free-agent pool" below.

The admin "Sync now" button runs the same service for one sport. Admin overrides are locked rows that sync never overwrites
([ADR-002](decisions/ADR-002-espn-public-api-with-admin-overrides.md)).

### Season type

ESPN answers a request that names no `seasontype` for the season's current phase, not for the
regular season. On 2026-12-13 college football moved to its postseason overnight, a team schedule
asked for without a season type returned only postseason events, and every college football win was
written as 0 ([ADR-009](decisions/ADR-009-state-the-espn-season-type.md)). Three layers now stand
between that and a score:

- **State it.** `integrations/espn/season-types.ts` owns the numbers (1 preseason, 2 regular, 3
  postseason). `espnUrls.teamSchedule` takes a required season type, so the compiler refuses a call
  that forgets it, and the pro standings call is pinned to the regular season. MLS is the one
  exception, because its regular season is ESPN type 1 and type 2 returns an empty table.
- **Check it.** A schedule response carries `requestedSeason.type`. A mismatch with what was asked
  is an `espn_shape` error for records and a failed request for the games feed. A sparse response
  with no `requestedSeason` is accepted.
- **Never trust a big drop.** The planner refuses to lower a stored win or tie count by more than 1
  in one run (`MAX_RECORD_CORRECTION`). Locked rows are exempt, since sync never writes them.

## Trade flow

Trades swap one pick for one pick within a sport. Every trade write is a `service_role`-only SQL
function, and the domain owns the rules. See [ADR-003](decisions/ADR-003-trades.md).

```
listing:  form -> Server Action (re-checks session) -> trades service
            fresh league model -> domain validation (tradeable sports, ownership)
            -> repository rpc create_trade_listing / propose_direct_trade (+ feed post, one transaction)
offer:    same path via make_trade_offer; at most one pending offer per team per listing
accept:   Server Action -> service: fresh model -> domain validation
            -> live scores of every participant passed to accept_trade_offer
            -> SQL function locks rows, swaps the picks, banks each side's earned points,
               rejects sibling offers, writes the "trade done" feed post
            -> revalidateLeague() drops the cached model
alerts:   service hands alerts to Next's after(): emails go out after the response,
          so a failed email never fails a trade
```

Expiry is derived (`open` past `closes_at` reads as expired), so no job sweeps listings. Team totals
use credited scores (live minus baseline plus banked), so a trade never moves the leaderboard.

## Free-agent flow

A move drops a team's pick in a sport and adds a free agent in one step, with no approval. Every
move write is a `service_role`-only SQL function, and the domain owns the rules. See
[ADR-004](decisions/ADR-004-free-agent-moves.md) and, for the lock while a game is played,
[ADR-010](decisions/ADR-010-pickups-lock-while-a-game-is-played.md).

```
form -> Server Action (re-checks session) -> free-agents service
  pre-check on the cached model (domain validateMove): junk requests cost no ESPN call
  -> pickup lock, team sports only (ADR-010): refresh the added team's games (a college team costs
     two ESPN calls under a 10 s deadline; pro games are already stored), read its games from the
     last 24 h, refuse with game_in_progress from kickoff until an hour after the final
  -> ESPN refresh of the two participants only (20 s deadline; no answer, no move)
  -> fresh, uncached data, validated again
  -> live scores of both participants from createParticipantScorer
  -> repository rpc make_free_agent_move, one transaction:
       locks listings, offers, the pick, the added participant (same order as trades)
       banks the dropped participant's earned points, sets the added one's live score as baseline
       swaps the pick, cancels the team's live listings for the sport,
       voids its pending offers that give that pick, writes the "League" feed post
  -> revalidateLeague() drops the cached model
```

The sport board marks locked free agents (a "Playing" or "Just played" chip instead of Add) from the
cached games of the current league week, the same read the Week page uses; the check above is still
the rule.

Two teams racing for one free agent resolve to a single winner (`not_free_agent` for the loser).
Browsing reads the 10-minute cached model, so a page can be a few minutes behind; the move itself
never is. Like trades, a move never changes the leaderboard: earned points stay with the team.

### Free-agent pool

`participants` holds every team or top athlete ESPN lists for a sport, not just the drafted ones.
A pg_cron job calls `/api/cron/free-agents?sport=<code>` once per sport at 09:15 UTC each day
(bearer `CRON_SECRET`, one sport per request to stay inside the 60 second limit). The route runs
`refreshFreeAgents`: the roster load (`features/sync/roster.ts`, insert-only, so it never renames
or deletes a participant and a re-run inserts nothing) and then, for college sports, scoring of
the free agents in chunks. Pro sports, WTA and PGA free agents are scored in the regular
30-minute sync. Anyone no team holds is a free agent, derived per request (`domain/free-agents`).

## Games flow

The Week page and the team page's "This week" panel read stored games. The games are facts with no
owner; which fantasy teams care about a game is worked out when the page renders. See
[ADR-006](decisions/ADR-006-weekly-games-feed.md).

```
pg_cron (:10 and :40 every hour)  -> POST /api/cron/games?range=live   (yesterday + today)
pg_cron (09:25 UTC daily)         -> POST /api/cron/games?range=weeks  (this week + next)
  bearer CRON_SECRET, constant-time check, range parsed with Zod
  -> refreshGames({ now, range })
     in-season team sports only (season window touches the days), 3 sports at a time, failures isolated:
       pro sports ........ ESPN scoreboard, one call per Eastern day (includes the postseason)
       college sports .... ESPN team schedule per HELD team, two calls: regular season, then postseason
                           (a schedule answers for one season type: `seasontype=2`, then `seasontype=3`;
                           a response for another type counts as a failed request)
       fetchScheduledGames  validates with Zod, maps ESPN status to GameStatus, ScheduledGame facts
       upsertGames ........ participant ids mapped per sport, only new or changed rows written
                            (idempotent on sport + ESPN event id)
     if anything changed: revalidateGames() drops the cached games

page -> getWeek / getTeamWeek (feature service)
     -> cached league (current picks, season dates) + cached games for the week [from, to)
     -> domain buildWeekSlate: games by Eastern day, the fantasy teams holding each side,
        showdowns, per-team counts
     -> describeStatus / describeGame: "1:00 PM", "17–14", "W 27–24"
     -> Week page only: domain chooseDay picks the day; only that day's games go to the page
```

The Week page shows one day at a time, named by `?day=` (an ISO date, or `all` for the whole week).
`chooseDay` owns the default: today in the current week (else the next day with games, else the
latest one), the first day with games in another week, and the whole week when a team or pair filter
is on. In the current week it stays on yesterday while yesterday has a live game and today has none,
because an Eastern day ends while members further west are still watching its late games. That
reaches back one day only, never into the week before. The service returns only the shown days, plus
seven day tabs with game and live counts for the strip. Days are plain links, so the choice survives
back, forward and sharing; a small client component (`useLinkStatus`) marks the tapped link while the
server answers.

The league week (Monday to Sunday, Eastern) belongs to `domain/calendar/week.ts`; a game is on the
Eastern day it starts, so a 10:30 pm tip-off stays on its own day across both clock changes. The
page reads two caches, `league` and `games`, so a pick change shows after the league cache turns
over and a new score after the next refresh. `?week=` outside the season is pulled back into it,
which also bounds the cache keys.

## Matchup flow

Every Monday each fantasy team gets one opponent, and whoever gains more season points over the week
wins. It is bragging rights only: matchups read season totals and never feed back into scoring or
standings, and dependency-cruiser fails the build if `domain/scoring` or `domain/standings` imports
`domain/matchups`. See [ADR-007](decisions/ADR-007-weekly-matchups.md).

```
pg_cron 10:45, 11:45 and 12:15 UTC daily (6:45 am Eastern in EDT and EST, then a retry) -> POST /api/cron/matchups
  bearer CRON_SECRET, constant-time check; the route takes the clock itself, never a parameter
  -> rollWeek({ now })
     rolloverWindow ........ before Monday 06:30 Eastern: not_due; any later day counts as due
     league read fresh ..... admin client, never the cache; no active season: no_season
     rolloverAction ........ pair | close_only (after the season's last week) | skip (before it)
     waitsForMonday ........ no matchups yet and today is not Monday: waiting_for_monday
     buildLeagueModel ...... the same totals the Standings page shows, read once
     pairByStandings ....... standings neighbors, 3-week rematch guard, search with greedy fallback
     rpc roll_matchup_week . one transaction, season row lock:
                               week already has rows .... no-op, rolled false
                               finalize every open earlier week at these totals
                               insert this week with these totals as start points
                               (empty pairings = close only)
     revalidateMatchups() .. after any successful rpc
     if rolled:
       revalidateLeague() ..... so live gains never use totals older than the frozen starts
       League feed post ....... matchups_week payload, written after the commit, at most once
```

The week closes at the rollover, not at Sunday midnight, because scores arrive by the 30-minute sync
and a Sunday-night game can finish after midnight. `:45` sits between the `:00` and `:30` score
syncs and before the 8:00 am digest. The first two jobs are each an hour off for half the year, so
the route's own 06:30 Eastern guard and the week check decide, and the rest of the daily firings
are idempotent no-ops. The third job (12:15 UTC, 7:15 am EST) exists because in standard time only
one firing is due before the 8:00 am digest, so a single failed call would cost that Monday's
digest section; in daylight time it lands at 8:15 am and is a repeat. A Monday the job missed is
caught up on a later day; the week then carries the calendar week's label but its start totals are
from the catch-up day. The first week only opens on a Monday. After the season's last week the run
is close-only, so the active season must be flipped after that run.

`roll_matchup_week` is the single writer (`service_role` only, `security definer`, typed error
tokens). The table is public read with no write path for anyone else. The Monday feed post is lost
if the process dies between the commit and the post, and can never be duplicated.

```
page -> getSafeMatchupReads (Week, Standings, team page; a failure leaves the section out)
     -> cached league (teams, ranks, current totals)  [tag league]
     -> cached matchups of the season, ~10 rows a week [tag matchups, 1 hour expiry]
     -> domain scoreMatchup: live = current total - frozen start; final = frozen end - start
        displayWeek: which week "this week" means (keeps last week's on screen until the rollover)
        buildMatchupStandings: W-L-T, streak, points gained, ordered and ranked
     -> view models: names, ranks, gains, who is ahead (components only format)
```

Results are derived, never stored, so a scoring correction moves a live week at once and cannot
change a final one. Live scores come from the league cache, so a sync never has to drop the
matchups cache. The Week page, the Standings page's `?view=matchups`, the record on season rows and
the team page's matchups section all share this read side. The Monday digest reads the season's
matchups once per run, through `domain/digest`'s `buildMatchupsSection`: the results of the latest
earlier week finalized on or after that Monday, this week's pairings, capped lists with a "See all
{n} matchups" link, and a "still being settled" note instead of scores if the rollover has not run.
The result and pairing sentences come from `domain/matchups` (`resultSentence`, `pairingSentence`),
shared with the feed post. The email goes out without the section if the read or the section build
fails, and the digest report says which of `included`, `none`, `read_failed` or `build_failed`
happened.

## Announcements

The commissioner can post news that members see where they land. An announcement is a League post
in the Feed (`messages.kind = 'league'`, payload `announcement` with a `title` and a `pinnedUntil`
timestamp, the text in the message body) that also sits at the top of the Standings page until its
pin ends, so it is not buried under automatic "Scores update" posts. No migration: the payload is
the existing jsonb column.

```
write:  pnpm announce:post --title "..." --body "..." [--pin-hours 72] [--post]
          -> domain buildAnnouncementPost (trim, title <= 80, text <= 500, pin as a UTC timestamp)
          -> active season; newest announcement has the same title and text: "already posted"
          -> repository insertLeague (secret-key client; dry run unless --post)
read:   Standings page -> AnnouncementBanner -> safe feed read (failure: logged, banner left out)
          -> feed service getPinnedAnnouncement -> repository latestAnnouncement (newest, kept)
          -> domain isPinnedAnnouncement(message, now): pinnedUntil is set and after now
```

Pinning is derived, not stored: nothing sweeps an expired announcement, the read side compares
`pinnedUntil` with the clock, and at the exact end time the pin is already over. After that the post
is an ordinary Feed card. Only the newest announcement is considered, so posting a new one replaces
the pinned one. A League post can be removed like any other (an admin soft-deletes it), which ends
the pin at once. There is no admin form yet: the script is the only way to post, and it is run by
hand against production with the secret key, after a dry run.

## Push flow

Push alerts tell a member about a trade, a reply or reaction, or new points, on a device where they
turned alerts on. Delivery runs after the response, and a failure never changes an action's result.
See [ADR-005](decisions/ADR-005-web-push-alerts.md).

```
trade service | feed service | sync service        (each builds alerts with domain/push builders)
  -> PushNotifier.notify(build)          port in domain/push; returns at once, never throws
  -> after()                             the response is already sent; build() runs now
  -> deliver(alerts)                     integrations/webpush, one correlation id per notify
       push_targets(recipients, topic)   SQL applies the member's per-topic switch
       claim (recipient, dedupe key)     push_sends ledger: at most once, before any send
       sendPush                          encrypt + VAPID JWT (web-push), our fetch, timeouts,
                                         redirect: "error", retry only 429 and 5xx
       record                            404/410 or bad address: remove the device
                                         real rejection (400, 401, 403, 413): count, prune at 5
                                         outage (429, 5xx, timeout, network): log only
```

Each triggering feature composes its own notifier in its `*.server.ts`, because features cannot
import each other. Delivery has a 20 second budget plus a 3 second tail, since `after()` shares the
route's 60 seconds. With no valid VAPID pair, `deliver` logs once and touches nothing.

The device side is in the browser and stays in `features/push`:

```
prompt (home, feed, trades) or the /me Alerts section
  -> enable(): Notification.requestPermission() first, in the click handler
  -> serial queue: register /sw.js (only here) -> pushManager.subscribe(VAPID public key)
  -> subscribePushAction: session re-checked, address checked against the push-service
     allow-list, keys validated -> register_push_subscription (moves the endpoint to this
     member, keeps the 5 newest devices) -> marker { userId, syncedAt } in localStorage
on every route change (device sync, only once the session is known):
  someone else's or no marker ... drop the browser subscription
  permission denied ............. forget it
  VAPID key changed ............. re-subscribe silently if permission is granted
  more than a day since last .... register again (heals a lost row)
sign out: wrapper in app/ deletes the server row and ends the browser subscription first
```

The worker (`public/sw.js`) has no `fetch` handler. It validates each payload by hand against the
same rules as `pushPayloadSchema`, always shows a notification (a generic one for a payload it
refuses), and opens or focuses a same-origin page on tap. The root layout gets only
`isPushAvailable()`, which reads the environment and no cookies, so static pages stay static.

## Conventions

- Expected failures return `Result<T, AppError>` with a stable `code`; unexpected ones throw and
  are logged with a correlation id.
- Environment is parsed once in `lib/env.ts` (public) and `lib/env.server.ts` (secrets, guarded
  by `server-only`).
- Styling uses only the tokens in `app/globals.css`.
