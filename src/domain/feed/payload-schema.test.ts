import { describe, expect, it } from "vitest";
import { parseLeaguePayload } from "./payload-schema";
import { ANNOUNCEMENT_TITLE_MAX_LENGTH } from "./types";

describe("parseLeaguePayload", () => {
  it("round-trips a free-agent move payload", () => {
    const payload = {
      type: "free_agent_move",
      moveId: "m1",
      team: { name: "Coop Doggies", slug: "coop-doggies" },
      sport: "mlb",
      dropped: "Texas Rangers",
      added: "St. Louis Cardinals",
    };
    expect(parseLeaguePayload(payload)).toEqual(payload);
  });

  it("returns null for a free-agent move that lost a field or names an unknown sport", () => {
    const valid = {
      type: "free_agent_move",
      moveId: "m1",
      team: { name: "Coop Doggies", slug: "coop-doggies" },
      sport: "mlb",
      dropped: "Texas Rangers",
      added: "St. Louis Cardinals",
    };
    expect(parseLeaguePayload({ ...valid, added: undefined })).toBeNull();
    expect(parseLeaguePayload({ ...valid, sport: "curling" })).toBeNull();
  });

  it("returns null for a post type it does not know, so the card falls back to the body text", () => {
    expect(parseLeaguePayload({ type: "something_new", items: [] })).toBeNull();
    expect(parseLeaguePayload(null)).toBeNull();
  });
});

describe("parseLeaguePayload, matchups_week", () => {
  const valid = {
    type: "matchups_week",
    weekStart: "2026-10-12",
    results: [
      {
        home: { name: "Sher Bear", slug: "sher-bear" },
        away: { name: "Papie", slug: "papie" },
        homeGain: 12.4,
        awayGain: 8,
        outcome: "home",
      },
    ],
    pairings: [
      {
        home: { name: "Sher Bear", slug: "sher-bear" },
        away: { name: "Coop Doggies", slug: "coop-doggies" },
      },
    ],
  };

  it("round-trips a post with results and pairings, and one with either list empty", () => {
    expect(parseLeaguePayload(valid)).toEqual(valid);
    expect(parseLeaguePayload({ ...valid, results: [] })).toEqual({ ...valid, results: [] });
    expect(parseLeaguePayload({ ...valid, pairings: [] })).toEqual({ ...valid, pairings: [] });
  });

  it("returns null for an unknown outcome or a result that lost a field", () => {
    const [first] = valid.results;
    expect(parseLeaguePayload({ ...valid, results: [{ ...first, outcome: "draw" }] })).toBeNull();
    expect(
      parseLeaguePayload({ ...valid, results: [{ ...first, awayGain: undefined }] }),
    ).toBeNull();
    expect(parseLeaguePayload({ ...valid, weekStart: undefined })).toBeNull();
  });

  it("returns null when the week start is not a real Monday", () => {
    expect(parseLeaguePayload({ ...valid, weekStart: "2026-10-13" })).toBeNull(); // a Tuesday
    expect(parseLeaguePayload({ ...valid, weekStart: "2026-02-31" })).toBeNull();
    expect(parseLeaguePayload({ ...valid, weekStart: "next week" })).toBeNull();
  });
});

describe("parseLeaguePayload, announcement", () => {
  const valid = {
    type: "announcement",
    title: "Scores are fixed",
    pinnedUntil: "2026-12-16T18:00:00.000Z",
  };

  it("round-trips a pinned announcement and one that never pins", () => {
    expect(parseLeaguePayload(valid)).toEqual(valid);
    expect(parseLeaguePayload({ ...valid, pinnedUntil: null })).toEqual({
      ...valid,
      pinnedUntil: null,
    });
  });

  it("defaults a missing pin to null, so an older post never pins by accident", () => {
    expect(parseLeaguePayload({ type: "announcement", title: "Hi" })).toEqual({
      type: "announcement",
      title: "Hi",
      pinnedUntil: null,
    });
  });

  it("returns null for an empty or too long title", () => {
    expect(parseLeaguePayload({ ...valid, title: "" })).toBeNull();
    expect(parseLeaguePayload({ ...valid, title: "   " })).toBeNull();
    expect(
      parseLeaguePayload({ ...valid, title: "x".repeat(ANNOUNCEMENT_TITLE_MAX_LENGTH) }),
    ).not.toBeNull();
    expect(
      parseLeaguePayload({ ...valid, title: "x".repeat(ANNOUNCEMENT_TITLE_MAX_LENGTH + 1) }),
    ).toBeNull();
    expect(parseLeaguePayload({ ...valid, title: undefined })).toBeNull();
  });

  it("returns null when the pin is not a UTC timestamp, so the card shows the plain body", () => {
    expect(parseLeaguePayload({ ...valid, pinnedUntil: "next Tuesday" })).toBeNull();
    expect(parseLeaguePayload({ ...valid, pinnedUntil: "2026-12-16" })).toBeNull();
    expect(parseLeaguePayload({ ...valid, pinnedUntil: 1_765_000_000 })).toBeNull();
  });
});
