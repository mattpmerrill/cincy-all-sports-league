import { describe, expect, it } from "vitest";
import { createLeagueModelSource } from "@/data/league-model";
import { SPORT_CODES } from "@/domain/sports/sports";
import { leagueData, wins } from "@/domain/league/fixtures";
import { createStandingsService, viewerSummary } from "./standings.service";

const service = (data: ReturnType<typeof leagueData> | null) =>
  createStandingsService({
    model: createLeagueModelSource({
      loadData: async () => data,
      now: () => new Date("2026-09-28T16:00:00Z"),
    }),
  });

describe("getLeaderboard", () => {
  it("returns null before a season exists", async () => {
    expect(await service(null).getLeaderboard()).toBeNull();
  });

  it("counts sports by phase and zero-fills each row so contribution bars align", async () => {
    const board = await service(
      leagueData({
        teams: [{ id: "a" }, { id: "b" }],
        results: [wins("a-nfl", 3), wins("b-ncaaf", 1)],
        startsOn: { mlb: "2027-03-24", wnba: "2027-05-01" },
      }),
    ).getLeaderboard();

    expect(board?.progress).toMatchObject({ total: 11, inSeason: 9, complete: 0 });
    expect(board?.progress.phases[SPORT_CODES.indexOf("mlb")]).toBe("upcoming");
    expect(board?.maxSportPoints).toBe(6);
    const row = board?.rows[0];
    expect(row?.sportPoints).toHaveLength(11);
    expect(row?.sportPoints.find((s) => s.sport === "nfl")?.points).toBe(6);
    expect(row?.sportPoints.find((s) => s.sport === "mlb")?.points).toBe(0);
  });

  it("counts only teams that have an owner as claimed", async () => {
    const owner = { id: "u1", displayName: "Matt", avatarUrl: null };
    const board = await service(
      leagueData({ teams: [{ id: "a", owner }, { id: "b" }, { id: "c" }] }),
    ).getLeaderboard();

    expect(board?.claimedTeams).toBe(1);
    expect(board?.rows).toHaveLength(3);
  });
});

describe("viewerSummary", () => {
  const owner = { id: "u1", displayName: "Matt", avatarUrl: null };
  const board = async () => {
    const found = await service(
      leagueData({
        teams: [{ id: "a" }, { id: "b", owner }, { id: "c" }],
        results: [wins("a-nfl", 3), wins("b-nfl", 2), wins("c-nfl", 1)],
      }),
    ).getLeaderboard();
    if (!found) throw new Error("no board");
    return found;
  };

  it("is null for a visitor and for a member without a team", async () => {
    expect(viewerSummary(await board(), null)).toBeNull();
    expect(viewerSummary(await board(), "someone-else")).toBeNull();
  });

  it("describes the viewer's own team and the teams on either side of it", async () => {
    const loaded = await board();
    const [first, own, last] = loaded.rows;
    expect(viewerSummary(loaded, "u1")).toEqual({
      slug: own?.slug,
      name: own?.name,
      rank: 2,
      rankLabel: "2",
      isTied: false,
      total: 4,
      teamCount: 3,
      movement: own?.movement,
      ahead: { name: first?.name, gap: 2, others: 0 },
      behind: { name: last?.name, gap: 2, others: 0 },
      levelWith: [],
    });
  });
});
