# ADR-009: Every ESPN call states its season type, and sync never lowers a win count on a feed's word

Status: accepted (2026-12-13)

## Context

On 2026-12-13 at 08:30 UTC every college football win in production went to 0. All 20 fantasy teams
lost between 29 and 53 points (the league total went from 1808.2 on 2026-12-12 to 1041.6 on
2026-12-13), the NCAA Football run upserted 20 results and 20 records, and the free-agent job at
09:15 UTC upserted 243 more. No code had changed since 2026-11-29. ESPN had.

Facts that shape the design (all verified against live ESPN responses on 2026-12-13):

- A request that names no `seasontype` is answered for the season's CURRENT phase, not for the
  regular season. Our team schedule call sent none and every comment around it assumed type 2.
  Overnight ESPN moved college football from "Regular Season" to "Postseason", so the call for Utah
  (`teams/254/schedule?season=2026`) came back with `requestedSeason.type` 3 and one event, a College
  Football Playoff quarterfinal that had not been played. With `&seasontype=2` the same team returns
  13 completed games and a 13-0 record (12 games plus the Big 12 Championship, which ESPN files as
  type 2). Cincinnati returns 12 games and 6-6 with type 2, and one unplayed bowl with type 3.
- `recordFromSchedule` keeps only events whose `seasonType.type` is 2, found none, and reported 0-0.
  Sync treated that as a correction and wrote it. Utah's 13 wins at 4.1 points is exactly the 53.3
  points that fantasy team lost.
- The top-level `season` in a response is the current phase whatever was asked (the type 2 Utah
  response says `season.type` 3). `requestedSeason` is the type the answer is for, and it is absent
  on sparse responses (a future season, a postseason with nothing scheduled).
- The same trap was set elsewhere and had not gone off yet. College basketball and softball use the
  same schedule call and would have zeroed every win on Selection Sunday. The Week tab feed
  (`games.ts`) made the same call for its regular-season half. Pro standings
  (`/apis/v2/.../standings`) also name no season type, and ESPN's standings do have a postseason
  variant: `football/nfl/standings?season=2025&seasontype=3` returns only the 14 playoff teams, with
  their playoff records (New England 3-1). No pro postseason has happened since the league launched
  in 2026-09, so this was never exercised live. The NFL postseason starts in January.
- Adding `seasontype=2` to the standings call returned byte-identical tables for NFL 2026, NBA 2027,
  NHL 2027 and MLB 2026. MLS is different: its regular season is ESPN season type 1, `seasontype=2`
  returns an EMPTY table, and the call with no season type returned the regular-season table the
  same day, during the MLS playoffs.
- Nothing downstream was corrupted: no free-agent move, trade or banked score happened between
  2026-12-07 and the incident, so no baseline was written from the bad numbers.

## Decision

Three layers, so that no single mistake can zero a score again.

1. **State the season type.** `integrations/espn/season-types.ts` owns ESPN's numbers (1 preseason,
   2 regular, 3 postseason); the local copies in `records.ts` and `games.ts` are gone.
   `espnUrls.teamSchedule(sport, teamId, season, seasonType)` takes the season type as a REQUIRED
   parameter with no default, always sends `&seasontype=N`, and so the compiler refuses the old call.
   `espnUrls.standings` takes an optional one. The college regular-season calls pass 2 and the
   postseason calls 3. Pro standings are pinned to type 2 for NFL, NBA, NHL, MLB and WNBA, and send
   none for MLS, in one table next to the code that uses it.
2. **Check the answer.** A schedule response is compared with the type that was asked for, through
   `requestedSeason.type`. A mismatch is an `espn_shape` error for records (the whole fetch fails, as
   for any other failed call) and a failed request for the Week tab feed, which keeps its other
   calls' games. The message names the sport and both types and carries no payload. A response with
   no `requestedSeason` is accepted: absence contradicts nothing.
3. **Never lower a count on a feed's word.** `planSportSync` fails the whole plan with the code
   `record_regressed` when ESPN reports a win or tie count more than `MAX_RECORD_CORRECTION` (1)
   below what an unlocked row already holds. All regressions in the pass are collected into one
   error whose message holds counts only ("ESPN reported fewer wins or ties than stored for 20
   participants (largest drop 13). Nothing was written."), because it is stored in the public
   `sync_runs` table. One is allowed because a stat correction can take one back. Locked rows are
   exempt, since sync never writes them. Nothing is written after a failed plan: results, records,
   snapshot and cache are all untouched, a free-agent chunk counts as a failed chunk, and
   `refreshParticipants` returns the error so a free-agent move is refused instead of made on bad
   numbers.

Layers 1 and 2 stop this feed problem at its source. Layer 3 does not depend on knowing the cause,
so it also covers the next surprise (a renamed field, a half-empty response, a phase we did not
foresee).

## Consequences

- MLS is the one exception to "always state it", and the reason is ESPN's own calendar: type 2 is
  empty for MLS, so pinning it would zero the league. The table in `records.ts` carries that
  evidence and the date it was verified (2026-12-13). If ESPN changes a league's calendar, that
  table is the one place to change.
- Pro standings during a real pro postseason cannot be observed until the NFL's in January. What is
  verified is that type 2 returns today's tables unchanged; that it keeps returning regular-season
  records once the playoffs start is ESPN's documented behaviour, not something we have seen.
- A legitimate correction larger than 1 (vacated wins, a forfeit) is refused by sync until an admin
  sets the number in the results editor. A locked row is never written, so the edit sticks.
- A tripped guard shows as failed `sync_runs` rows with `error.code` `record_regressed` (or a
  failed free-agent chunk in a `free_agents` run), and scores stay stale rather than wrong until the
  feed is fixed or an admin steps in. Because of that, a failed run with this code is worth a look
  the same day.
- Not changed: the core API paths with `types/2` (`coreGroupTeams`, `fedexCupStandings`) name a
  season type in the URL path already, and the postseason scoreboard queries in `postseason.ts`
  already carry `seasontype=3`.

## Verified

On 2026-12-13, against live ESPN: the three Utah and three Cincinnati schedule calls (no season
type, type 2, type 3), Kentucky basketball with type 2 (identical to no season type, as basketball
is in its regular season), NFL standings with type 2 (byte-identical to none), NFL 2025 standings
with type 3 (playoff teams only), and MLS standings without a season type. The trimmed responses
are the fixtures `schedule-*-2026-*.json` and `schedule-ncaab-kentucky-2027-regular.json`, and the
tests answer by URL the way ESPN answered that day: no season type returns the postseason, type 2 the
regular season, type 3 the postseason. Utah reads 13-0 and Cincinnati 6-6. Each regression test was
run against the old source and fails there. `pnpm build`, the database tests and Playwright were not
run for this change.
