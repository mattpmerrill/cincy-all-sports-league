# ADR-010: A team cannot be picked up from kickoff until an hour after its game ends

Status: accepted (2026-12-20)

## Context

On 2026-12-19 a member dropped a team that was already out of the playoffs and picked up a college
football team 3 h 44 min into a Playoff game that team then won by one point. Sixteen minutes later
the score sync credited the team's next-round appearance, so the new holder gained 10 points for
holding it 16 minutes. The app allowed it by design, and the points were reversed by hand.

The cause is the baseline. A move sets the added participant's live score as the new baseline
([ADR-004](ADR-004-free-agent-moves.md)), and that score does not yet contain the game being played.
Adding a team before its game is a bet. Adding it in the fourth quarter is not: the result is nearly
known, and the whole payoff goes to the new holder. The original request was "simple drop and pick
up, like ESPN", and ESPN locks a player at game time. This closes that gap.

## Decision

**The rule.** A participant cannot be added from kickoff until an hour after its game ends. One pure
function, `pickupLock(games, participantId, now)` in `domain/free-agents/game-lock.ts`, decides from
the participant's recent stored games. It returns `playing`, `settling` or nothing.

| Game state                                                                                                          | Result     | Why                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `in_progress`, started less than 12 h ago                                                                           | `playing`  | The game is on.                                                                                                                                                                                                            |
| `scheduled`, not `timeTbd`, start has passed, started less than 12 h ago                                            | `playing`  | Kickoff has passed but our stored row lags the scoreboard by up to 30 minutes.                                                                                                                                             |
| `final`, last changed less than 60 minutes ago and started less than 12 h ago                                       | `settling` | ESPN's standings and next-round feeds can trail the final whistle; the baseline must include this result. A row first stored already final locks for up to an hour from first sight, because we cannot know when it ended. |
| `final` (changed over 60 minutes ago, or started over 12 h ago), `postponed`, `canceled`, `scheduled` in the future | not locked |                                                                                                                                                                                                                            |
| `scheduled` with `timeTbd`                                                                                          | not locked | The stored time is a placeholder; the status flips to `in_progress` when the game really starts.                                                                                                                           |

`playing` wins over `settling` when both apply (a doubleheader). A game the participant is not a
side of is ignored. The constants `MAX_GAME_HOURS = 12`, `SETTLE_MINUTES = 60` and
`LOCK_LOOKBACK_HOURS = 24` live in that file and nowhere else. The 12 hour bound exists because ESPN
sometimes deletes an event and its row is never updated ([ADR-006](ADR-006-weekly-games-feed.md));
without it a dead row would lock a team forever. "Last changed" is the stored row's `updated_at`,
which the refresh only moves when a row changes, so for a final game it is in practice when the game
was recorded final or last corrected. A row inserted already final carries its insert time, so a
final game is only `settling` while it also started less than 12 hours ago: an old game first stored
by a pickup attempt must not lock a team for an hour with a message that is false.

**Enforced in the service, not in SQL.** Like `sport_locked`, this is a rule the database cannot
know: it depends on game state that `make_free_agent_move` never reads. The function is reachable
only through the free-agents service, so one check there covers every path, and the rule has one
owner. The error code is `game_in_progress`, which the service alone returns.

**Only the added participant is checked.** Dropping a team mid-game gives up its pending win; nobody
gains from it, so locking the drop would only trap a member with a team they no longer want.

**Fresh data, checked before the facts refresh.** After the cached pre-check passes, `makeMove`
refreshes the added participant's games, reads its games from the last 24 hours and applies the
rule. A refused move costs no scores refresh. Where the games come from depends on the sport:

- Pro sports (NFL, NBA, NHL, MLB, MLS, WNBA): the league-wide scoreboard is already stored every 30
  minutes, so the check is one indexed read and no ESPN call.
- College sports (football, basketball, softball): games are stored only for held teams, so a free
  agent's game may have no row. The move first fetches that one team's schedule, two ESPN calls
  (regular season and postseason, [ADR-009](ADR-009-state-the-espn-season-type.md)), over yesterday
  and today, with a 10 second deadline. This comes before the 20 second facts refresh.
- If ESPN cannot answer, or any one of the calls fails, the move is refused with
  `facts_unavailable` and nothing is written. A missing postseason call could hide a live bowl
  game, and a lock that fails open is no lock.
- Golf and tennis are not game sports and are not checked here.

## Consequences

- Adding a team before its game is still allowed (the streaming that ADR-004 accepted); the lock
  starts at kickoff.
- A pro move costs one extra read. A college move costs two extra ESPN calls and up to 10 seconds
  more worst case, 30 seconds with the facts refresh.
- Not covered yet:
  - Golf and tennis majors. A player in the field of a major that is under way can still be picked
    up, with the same hole. Results are stored only when an event completes, so nothing stored says
    the player is competing. Planned as a follow-up, before the Australian Open.
  - Trades. A trade accepted mid-game moves a pending win between two teams that both agreed to it
    and creates no free points.
  - A pro game missing from `games` because ESPN was unreachable all day. The lock reads what is
    stored, so such a team looks open.
  - A game whose row is still marked live or scheduled more than 12 hours after its start is
    treated as dead and does not lock.
- A game first stored already final, that started less than 12 hours ago, locks for up to an hour
  from the moment we first saw it. We cannot know when it ended, and a lock that fails open is no
  lock, so the direction is conservative: a college team whose game ended 6 hours ago and had no
  row yet can be refused for an hour with "just ended" when it is in fact open.
- The sport board marks a locked free agent with a "Playing" or "Just played" chip in place of the
  Add button, to everyone who looks, since it is a fact about the game. The chip is a courtesy and
  the check at confirm is the rule. The board applies the same rule to the cached games of the
  current league week (the Week page's own read, so no extra query), and a failed read leaves the
  chips off rather than failing the page. Two known limits, both ending in the same refusal at
  confirm:
  - A college game between two teams nobody holds is not stored, so that row shows Add until the
    confirm fetches the game and refuses with the message.
  - The board reads the current league week, so a Sunday-night game still settling after Monday
    00:00 Eastern is in last week's read: the row shows Add and the confirm refuses it.
- The league's rule changes in one place: the three constants in `game-lock.ts`, plus the Rules page
  wording.
