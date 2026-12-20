import { describe, expect, it } from "vitest";
import { game, side } from "@/domain/schedule/fixtures";
import type { Game } from "@/domain/schedule";
import { LOCK_LOOKBACK_HOURS, MAX_GAME_HOURS, SETTLE_MINUTES, pickupLock } from "./game-lock";

const NOW = new Date("2026-12-19T21:00:00Z");
const MIN = 60_000;
const HOUR = 60 * MIN;

const at = (msBefore: number): string => new Date(NOW.getTime() - msBefore).toISOString();

/** A game "iowa" plays, with the start and last change given as how long before NOW they were. */
function iowaGame(overrides: Partial<Game> = {}): Game {
  return game({
    sport: "ncaaf",
    home: side("tenn"),
    away: side("iowa"),
    ...overrides,
  });
}

const lock = (games: Game[], id = "iowa") => pickupLock(games, id, NOW);

describe("the constants", () => {
  it("are the league's rule: 12 h cap, one hour to settle, a day of lookback", () => {
    expect([MAX_GAME_HOURS, SETTLE_MINUTES, LOCK_LOOKBACK_HOURS]).toEqual([12, 60, 24]);
  });
});

describe("pickupLock: a game being played", () => {
  it("locks while the game is in progress", () => {
    expect(lock([iowaGame({ status: "in_progress", startsAt: at(3 * HOUR) })])).toEqual({
      state: "playing",
    });
  });

  it("locks a scheduled game whose kickoff has passed, because our row lags the scoreboard", () => {
    expect(lock([iowaGame({ status: "scheduled", startsAt: at(10 * MIN) })])).toEqual({
      state: "playing",
    });
  });

  it("locks at the exact kickoff instant", () => {
    expect(lock([iowaGame({ status: "scheduled", startsAt: NOW.toISOString() })])).toEqual({
      state: "playing",
    });
  });

  it("does not lock a scheduled game that starts later", () => {
    expect(lock([iowaGame({ status: "scheduled", startsAt: at(-1 * MIN) })])).toBeNull();
  });

  it("stops locking an in-progress row exactly 12 hours after the start, so a dead row cannot lock forever", () => {
    expect(lock([iowaGame({ status: "in_progress", startsAt: at(12 * HOUR - 1) })])).toEqual({
      state: "playing",
    });
    expect(lock([iowaGame({ status: "in_progress", startsAt: at(12 * HOUR) })])).toBeNull();
  });

  it("stops locking a past-start scheduled row exactly 12 hours after the start", () => {
    expect(lock([iowaGame({ status: "scheduled", startsAt: at(12 * HOUR - 1) })])).toEqual({
      state: "playing",
    });
    expect(lock([iowaGame({ status: "scheduled", startsAt: at(12 * HOUR) })])).toBeNull();
  });

  it("ignores a scheduled game with a placeholder time, even when the placeholder is in the past", () => {
    expect(
      lock([iowaGame({ status: "scheduled", timeTbd: true, startsAt: at(2 * HOUR) })]),
    ).toBeNull();
  });
});

describe("pickupLock: a game that just ended", () => {
  it("is settling for under an hour after the row went final", () => {
    expect(
      lock([iowaGame({ status: "final", startsAt: at(4 * HOUR), lastChangedAt: at(10 * MIN) })]),
    ).toEqual({ state: "settling" });
  });

  it("is settling one second before the hour is up and open at exactly 60 minutes", () => {
    const final = (ago: number) =>
      iowaGame({ status: "final", startsAt: at(5 * HOUR), lastChangedAt: at(ago) });
    expect(lock([final(60 * MIN - 1000)])).toEqual({ state: "settling" });
    expect(lock([final(60 * MIN)])).toBeNull();
  });

  it("is not settling when the row was first stored long after the game: a late insert is not a late finish", () => {
    // A college game nobody holds has no row until the pickup attempt inserts it already final,
    // with updated_at = now. It started 20 h ago, so it cannot have ended within the hour.
    expect(
      lock([iowaGame({ status: "final", startsAt: at(20 * HOUR), lastChangedAt: at(1 * MIN) })]),
    ).toBeNull();
  });

  it("still locks a final row first seen within the game window, since we cannot know when it ended", () => {
    expect(
      lock([iowaGame({ status: "final", startsAt: at(3 * HOUR), lastChangedAt: at(1 * MIN) })]),
    ).toEqual({ state: "settling" });
  });

  it("stops locking a fresh final row exactly 12 hours after the start", () => {
    const final = (startedAgo: number) =>
      iowaGame({ status: "final", startsAt: at(startedAgo), lastChangedAt: at(1 * MIN) });
    expect(lock([final(12 * HOUR - 1)])).toEqual({ state: "settling" });
    expect(lock([final(12 * HOUR)])).toBeNull();
  });

  it("is open once a final game is older than the hour", () => {
    expect(
      lock([iowaGame({ status: "final", startsAt: at(9 * HOUR), lastChangedAt: at(5 * HOUR) })]),
    ).toBeNull();
  });
});

describe("pickupLock: games that never lock", () => {
  it.each(["postponed", "canceled"] as const)("ignores a %s game", (status) => {
    expect(
      lock([iowaGame({ status, startsAt: at(2 * HOUR), lastChangedAt: at(1 * MIN) })]),
    ).toBeNull();
  });
});

describe("pickupLock: whose game it is", () => {
  it("finds the participant on the away side", () => {
    const g = iowaGame({
      status: "in_progress",
      startsAt: at(1 * HOUR),
      home: side("tenn"),
      away: side("iowa"),
    });
    expect(lock([g], "iowa")).toEqual({ state: "playing" });
    expect(lock([g], "tenn")).toEqual({ state: "playing" });
  });

  it("ignores a game the participant is not a side of", () => {
    const g = iowaGame({ status: "in_progress", startsAt: at(1 * HOUR) });
    expect(lock([g], "osu")).toBeNull();
  });

  it("does not match a side with no participant row", () => {
    const g = iowaGame({
      status: "in_progress",
      startsAt: at(1 * HOUR),
      away: side("iowa", { participantId: null }),
    });
    expect(lock([g], "iowa")).toBeNull();
  });

  it("is open with no games", () => {
    expect(lock([])).toBeNull();
  });
});

describe("pickupLock: several games", () => {
  it("returns playing when one game is on and another just ended", () => {
    const justEnded = iowaGame({
      status: "final",
      startsAt: at(5 * HOUR),
      lastChangedAt: at(20 * MIN),
    });
    const onNow = iowaGame({ status: "in_progress", startsAt: at(1 * HOUR) });
    expect(lock([justEnded, onNow])).toEqual({ state: "playing" });
    expect(lock([onNow, justEnded])).toEqual({ state: "playing" });
  });

  it("returns settling when only the just-ended game applies", () => {
    const old = iowaGame({
      status: "final",
      startsAt: at(30 * HOUR),
      lastChangedAt: at(26 * HOUR),
    });
    const justEnded = iowaGame({
      status: "final",
      startsAt: at(5 * HOUR),
      lastChangedAt: at(20 * MIN),
    });
    expect(lock([old, justEnded])).toEqual({ state: "settling" });
  });
});
