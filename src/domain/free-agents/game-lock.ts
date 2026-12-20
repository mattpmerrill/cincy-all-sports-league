import type { Game } from "@/domain/schedule";

// A team cannot be picked up from kickoff until an hour after its game ends (ADR-010). The added
// participant's baseline is its live score at the moment of the move, which does not yet contain
// the game being played, so a pickup in the fourth quarter would pay the whole result to the new
// holder. The three constants below are the rule's only tunables and live here and nowhere else.

/**
 * ESPN sometimes deletes an event and our row is never updated (ADR-006), so a game still marked
 * live or scheduled this long after its start is treated as dead. Without the bound one stale row
 * would lock a team forever.
 */
export const MAX_GAME_HOURS = 12;

/** ESPN's standings and next-round feeds can trail the final whistle; the baseline must include it. */
export const SETTLE_MINUTES = 60;

/** How far back the service reads games. Must stay above `MAX_GAME_HOURS`, or a live game could be missed. */
export const LOCK_LOOKBACK_HOURS = 24;

export type PickupLock = { state: "playing" | "settling" } | null;

type LockableGame = Pick<
  Game,
  "status" | "startsAt" | "timeTbd" | "lastChangedAt" | "home" | "away"
>;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function stateOf(game: LockableGame, now: Date): "playing" | "settling" | null {
  const sinceStart = now.getTime() - new Date(game.startsAt).getTime();
  const withinGameWindow = sinceStart < MAX_GAME_HOURS * HOUR_MS;

  if (game.status === "in_progress") return withinGameWindow ? "playing" : null;
  if (game.status === "scheduled") {
    // Our row lags the scoreboard by up to a refresh, so a kickoff in the past counts as on. A
    // TBD time is a placeholder, and ESPN flips the status itself when the game really starts.
    return !game.timeTbd && sinceStart >= 0 && withinGameWindow ? "playing" : null;
  }
  if (game.status === "final") {
    // A row INSERTED already final carries its insert time as `lastChangedAt` (a college game
    // nobody holds is first stored by the pickup attempt itself). A game that started over
    // MAX_GAME_HOURS ago cannot have ended within the settle hour, so it is not locked. Inside
    // the window we cannot tell a fresh finish from a fresh insert, and a lock that fails open
    // is no lock, so such a row locks for up to an hour from first sight.
    if (!withinGameWindow) return null;
    const sinceChange = now.getTime() - new Date(game.lastChangedAt).getTime();
    return sinceChange < SETTLE_MINUTES * MINUTE_MS ? "settling" : null;
  }
  return null;
}

/**
 * Whether `participantId` is locked for pickup at `now`, from the games it is a side of. Only the
 * added participant of a move is ever checked: dropping a team mid-game only gives up its pending
 * win. `playing` wins over `settling` (a doubleheader).
 */
export function pickupLock(
  games: readonly LockableGame[],
  participantId: string,
  now: Date,
): PickupLock {
  let settling = false;
  for (const game of games) {
    if (game.home.participantId !== participantId && game.away.participantId !== participantId) {
      continue;
    }
    const state = stateOf(game, now);
    if (state === "playing") return { state };
    if (state === "settling") settling = true;
  }
  return settling ? { state: "settling" } : null;
}
