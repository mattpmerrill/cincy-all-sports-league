# ADR-008: College football bowl wins count as wins

Status: accepted

## Context

College football wins came only from ESPN's regular season (season type 2), so a team that won a
bowl game scored nothing for it. The owner's decision (Matt, 2026-11-29): a bowl win counts as a
win, at the regular-season value (4.1 points).

Facts that shape the design:

- A College Football Playoff (CFP) game is also played "at the Rose Bowl" and so on. Those games
  already earn the round milestones (first round, quarterfinal, semifinal, champion, runner-up), so
  counting them as wins as well would pay twice.
- ESPN's team schedule returns only the regular season unless `&seasontype=3` is added.
- The league-wide postseason scoreboard is not usable for bowls: for 2025 it returned 25 of about 40
  games and dropped two bowls we checked (Las Vegas and Liberty).
- A first-round bye needs no change. `withImpliedEarlierStages` already gives a team every round
  below the highest round it appears in, so a bye team, which first appears in a quarterfinal, gets
  the first-round milestone too. A regression test on the real 2025 CFP feed pins this.
  What that pays depends on the season's playoff scoring mode. In 2026-27 it is `highest_only`, so
  the bye team is paid for its deepest round (20 for the quarterfinal, the same as a team that won
  its first-round game) and the implied first round adds nothing; in `cumulative` it would add 10.

## Decision

- A bowl is a postseason game (season type 3) whose headline does not contain "college football
  playoff". A completed bowl win adds 1 to `wins` and a bowl loss adds 1 to `losses`, so the
  displayed record and the points agree. A postseason game with no headline counts as a bowl: there
  are about 40 bowls against 11 playoff games, and every playoff game in the 2024 and 2025 feeds
  carried the headline.
- Wins keep scoring through the existing `per_win` rule, so nothing in `domain/scoring` or the sync
  planner changes. The rule's label becomes "Regular-season or bowl win" (a data migration, no
  schema change).
- Football only. Basketball and softball postseason games stay out of the record. The knowledge of
  which sport counts which postseason games lives in one place in the ESPN adapter
  (`POSTSEASON_RECORD_GAMES` in `integrations/espn/records.ts`).
- The adapter reads each team's own postseason schedule (`teams/{id}/schedule?season=...&seasontype=3`),
  not the scoreboard. If either call for a team fails, the whole fetch fails, as a regular-season
  failure already does. A record built from one of the two responses would drop wins and bring them
  back on the next run, and each swing would post a false score change.
- Each response is read for its own season type only (2 from the regular call, 3 from the
  postseason call), so no game is counted twice.

## Consequences

- One more ESPN call per football team per sync. Measured on 2026-11-29: a 20-team football sync
  takes about 1 second and the 245-team free-agent job about 5 seconds, both far inside the 60
  second route limit. The two calls for a team run one after the other, so the number of calls in
  flight stays at the existing bound of 6.
- Before bowl season ESPN returns an empty postseason schedule, so the extra call changes nothing
  until the first bowl is played.
- The headline match is the one fragile spot: if ESPN renames the CFP headline, playoff games would
  start to count as wins. The tests pin the real 2025 headlines, and the admin editor can correct a
  count meanwhile.
- The Week tab is a separate feed (`integrations/espn/games.ts`). It originally read only the
  regular-season schedule, so it showed no bowl, Playoff or NCAA tournament game; it now makes the
  same postseason call per held college team (ADR-006).
