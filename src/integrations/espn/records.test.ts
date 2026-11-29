import { describe, expect, it } from "vitest";
import mlsStandings from "./__fixtures__/standings-mls-2026.json";
import nhlStandings from "./__fixtures__/standings-nhl-handbuilt.json";
import nfl2022 from "./__fixtures__/standings-nfl-2022.json";
import nfl2026 from "./__fixtures__/standings-nfl-2026.json";
import arizonaSchedule from "./__fixtures__/schedule-ncaab-arizona-2026.json";
import cincinnatiPostseason from "./__fixtures__/schedule-ncaaf-cincinnati-2025-postseason.json";
import georgiaPostseason from "./__fixtures__/schedule-ncaaf-georgia-2025-postseason.json";
import miamiPostseason from "./__fixtures__/schedule-ncaaf-miami-2025-postseason.json";
import utahPostseason from "./__fixtures__/schedule-ncaaf-utah-2025-postseason.json";
import utahRegular from "./__fixtures__/schedule-ncaaf-utah-2025-regular.json";
import { fetchTeamRecords, recordFromSchedule, recordsFromStandings } from "./records";
import { standingsSchema, teamScheduleSchema } from "./schemas";
import { jsonResponse, noSleep, scriptedFetch } from "./test-utils";
import { espnUrls } from "./urls";
import { SPORTS } from "@/domain/sports/sports";

const byId = (records: ReturnType<typeof recordsFromStandings>, id: string) =>
  records.find((r) => r.espnTeamId === id);

describe("recordsFromStandings", () => {
  it("keeps NFL ties (2022 Colts finished 4-12-1)", () => {
    const records = recordsFromStandings(standingsSchema.parse(nfl2022));
    expect(byId(records, "11")).toEqual({
      espnTeamId: "11",
      wins: 4,
      losses: 12,
      ties: 1,
      otLosses: 0,
    });
  });

  it("reads MLS draws from ESPN's `ties` stat (Chicago: 12 W, 8 L, 6 D)", () => {
    const records = recordsFromStandings(standingsSchema.parse(mlsStandings));
    expect(byId(records, "182")).toEqual({
      espnTeamId: "182",
      wins: 12,
      losses: 8,
      ties: 6,
      otLosses: 0,
    });
  });

  it("matches the 2026-09-28 NFL spot check and defaults a missing ties stat to 0", () => {
    const records = recordsFromStandings(standingsSchema.parse(nfl2026));
    expect(byId(records, "12")).toMatchObject({ wins: 3, losses: 0 });
    expect(byId(records, "24")).toMatchObject({ wins: 0, losses: 3 });
  });
});

describe("recordsFromStandings (NHL)", () => {
  // The NHL fixture is hand-built from ESPN's known standings shape (ESPN was unreachable when it
  // was written), so this proves our mapping of the `otLosses` stat, not ESPN's feed. Re-record
  // it with the smoke script before trusting the stat name in production.
  it("keeps overtime losses apart from regulation losses (3 W, 2 L, 1 OTL)", () => {
    const records = recordsFromStandings(standingsSchema.parse(nhlStandings));
    expect(byId(records, "1")).toEqual({
      espnTeamId: "1",
      wins: 3,
      losses: 2,
      ties: 0,
      otLosses: 1,
    });
  });

  it("reads teams nested two levels deep and keeps a zero-game team as zeros", () => {
    const records = recordsFromStandings(standingsSchema.parse(nhlStandings));
    expect(byId(records, "10")).toEqual({
      espnTeamId: "10",
      wins: 0,
      losses: 0,
      ties: 0,
      otLosses: 0,
    });
  });
});

describe("recordFromSchedule (college)", () => {
  const schedule = teamScheduleSchema.parse(arizonaSchedule);

  it("counts conference-tournament games but excludes the NCAA Tournament", () => {
    // Fixture: 2 regular-season losses, 3 regular-season wins, the Big 12 tournament (3 wins,
    // filed by ESPN as regular season) and 5 NCAA Tournament games (4 wins, the Final Four loss).
    expect(recordFromSchedule(schedule, "12")).toEqual({
      espnTeamId: "12",
      wins: 6,
      losses: 2,
      ties: 0,
      otLosses: 0,
    });
  });

  it("would report 10-3 if postseason games leaked in, so the filter is doing the work", () => {
    const everythingRegular = {
      events: schedule.events.map((e) => ({ ...e, seasonType: { type: 2 } })),
    };
    expect(recordFromSchedule(everythingRegular, "12")).toMatchObject({ wins: 10, losses: 3 });
  });

  it("ignores games that are not finished and records an equal-score finish as a tie", () => {
    const game = (completed: boolean, a: number, b: number) => ({
      seasonType: { type: 2 },
      competitions: [
        {
          status: { type: { completed } },
          competitors: [
            { score: a, team: { id: "1" } },
            { score: b, team: { id: "2" } },
          ],
        },
      ],
    });
    const record = recordFromSchedule(
      { events: [game(false, 0, 0), game(true, 17, 17), game(true, 20, 10)] },
      "1",
    );
    expect(record).toMatchObject({ wins: 1, losses: 0, ties: 1 });
  });
});

describe("fetchTeamRecords", () => {
  it("refuses a league-wide college fetch instead of hammering ESPN", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse({}));
    const result = await fetchTeamRecords("ncaab", 2026, { fetchImpl });
    expect(result).toMatchObject({ ok: false, error: { code: "espn_unsupported" } });
    expect(calls).toHaveLength(0);
  });

  it("fetches one schedule per requested college team, in parallel but bounded", async () => {
    let inFlight = 0;
    let peak = 0;
    const { fetchImpl, calls } = scriptedFetch(async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      return jsonResponse(arizonaSchedule);
    });
    const ids = Array.from({ length: 14 }, (_, i) => String(100 + i));

    const result = await fetchTeamRecords("ncaab", 2026, {
      fetchImpl,
      sleep: noSleep,
      espnTeamIds: [...ids, ids[0] as string],
    });

    expect(calls).toHaveLength(14);
    expect(peak).toBeLessThanOrEqual(6);
    expect(result.ok && result.value.map((r) => r.espnTeamId)).toEqual(ids);
  });

  it("filters a pro standings table to the requested teams", async () => {
    const { fetchImpl } = scriptedFetch(() => jsonResponse(nfl2026));
    const result = await fetchTeamRecords("nfl", 2026, { fetchImpl, espnTeamIds: ["4"] });
    expect(result).toEqual({
      ok: true,
      value: [{ espnTeamId: "4", wins: 2, losses: 1, ties: 0, otLosses: 0 }],
    });
  });

  it("surfaces a failed team schedule as a typed error", async () => {
    const { fetchImpl } = scriptedFetch(() => jsonResponse({}, 404));
    const result = await fetchTeamRecords("ncaasb", 2026, { fetchImpl, espnTeamIds: ["999999"] });
    expect(result).toMatchObject({ ok: false, error: { code: "espn_not_found" } });
  });
});

describe("college football bowls (real 2025 ESPN schedules)", () => {
  const NO_GAMES = { events: [] };
  type Body = Record<string, unknown>;

  /**
   * Answers the regular-season call (no `seasontype`) and the postseason call (`seasontype=3`)
   * for each team from its own pair of recorded responses.
   */
  const footballFetch = (teams: Record<string, { regular: Body; postseason: Body }>) =>
    scriptedFetch((url) => {
      const team = /teams\/(\d+)\/schedule/.exec(url)?.[1] ?? "";
      const pair = teams[team];
      if (!pair) return jsonResponse({}, 404);
      return jsonResponse(url.includes("seasontype=3") ? pair.postseason : pair.regular);
    });

  const football = (teams: Record<string, { regular: Body; postseason: Body }>) => {
    const { fetchImpl, calls } = footballFetch(teams);
    const fetchRecords = () =>
      fetchTeamRecords("ncaaf", 2025, {
        fetchImpl,
        sleep: noSleep,
        espnTeamIds: Object.keys(teams),
      });
    return { fetchRecords, calls };
  };

  const recordOf = async (team: string, regular: Body, postseason: Body) => {
    const result = await football({ [team]: { regular, postseason } }).fetchRecords();
    if (!result.ok) throw new Error(`expected records, got ${result.error.code}`);
    return result.value[0];
  };

  it("adds a bowl win to the regular season (Utah 10-2, then the Las Vegas Bowl)", async () => {
    expect(await recordOf("254", utahRegular, utahPostseason)).toEqual({
      espnTeamId: "254",
      wins: 11,
      losses: 2,
      ties: 0,
      otLosses: 0,
    });
  });

  it("adds a bowl loss as a loss (Cincinnati, the Liberty Bowl)", async () => {
    expect(await recordOf("2132", NO_GAMES, cincinnatiPostseason)).toMatchObject({
      wins: 0,
      losses: 1,
    });
  });

  it("never counts College Football Playoff games (Georgia's quarterfinal loss, Miami's four games)", async () => {
    expect(await recordOf("61", NO_GAMES, georgiaPostseason)).toMatchObject({ wins: 0, losses: 0 });
    expect(await recordOf("2390", NO_GAMES, miamiPostseason)).toMatchObject({ wins: 0, losses: 0 });
  });

  it("would give Miami 3-1 if the headline rule did not exclude the playoff, so the rule is doing the work", () => {
    const miami = teamScheduleSchema.parse(miamiPostseason);
    const everything = { schedule: miami, countsGame: () => true };
    expect(
      recordFromSchedule(teamScheduleSchema.parse(NO_GAMES), "2390", everything),
    ).toMatchObject({ wins: 3, losses: 1 });
  });

  it("counts a bowl that is not finished for nothing", async () => {
    const unfinished = structuredClone(utahPostseason);
    for (const event of unfinished.events)
      for (const competition of event.competitions) competition.status.type.completed = false;
    expect(await recordOf("254", utahRegular, unfinished)).toMatchObject({ wins: 10, losses: 2 });
  });

  it("counts a postseason game with no headline as a bowl", async () => {
    const noNotes = structuredClone(utahPostseason);
    for (const event of noNotes.events)
      for (const competition of event.competitions) competition.notes = [];
    const noHeadline = structuredClone(utahPostseason);
    for (const event of noHeadline.events)
      for (const competition of event.competitions) (competition as Body).notes = [{}];
    const missingKey = structuredClone(utahPostseason);
    for (const event of missingKey.events)
      for (const competition of event.competitions) delete (competition as Body).notes;

    for (const postseason of [noNotes, noHeadline, missingKey])
      expect(await recordOf("254", utahRegular, postseason)).toMatchObject({ wins: 11, losses: 2 });
  });

  it("reads each response for its own season type only, so nothing is counted twice", async () => {
    // The regular response is also served for the postseason call and vice versa.
    expect(await recordOf("254", utahRegular, utahRegular)).toMatchObject({ wins: 10, losses: 2 });
    // Counted once, from the postseason call: the postseason game in the regular response is ignored.
    expect(await recordOf("254", utahPostseason, utahPostseason)).toMatchObject({
      wins: 1,
      losses: 0,
    });
  });

  it("makes the regular-season call and then the postseason call for each football team", async () => {
    const { fetchRecords, calls } = football({
      "254": { regular: utahRegular, postseason: utahPostseason },
      "2132": { regular: NO_GAMES, postseason: cincinnatiPostseason },
    });
    const result = await fetchRecords();
    expect(result.ok && result.value.map((r) => [r.espnTeamId, r.wins, r.losses])).toEqual([
      ["254", 11, 2],
      ["2132", 0, 1],
    ]);
    expect([...calls].sort()).toEqual(
      [
        espnUrls.teamSchedule(SPORTS.ncaaf, "254", 2025),
        espnUrls.teamSchedule(SPORTS.ncaaf, "254", 2025, 3),
        espnUrls.teamSchedule(SPORTS.ncaaf, "2132", 2025),
        espnUrls.teamSchedule(SPORTS.ncaaf, "2132", 2025, 3),
      ].sort(),
    );
  });

  it("fails the whole fetch when one team's postseason call fails", async () => {
    const { fetchImpl } = scriptedFetch((url) => {
      if (url.includes("/teams/2132/") && url.includes("seasontype=3"))
        return jsonResponse({}, 404);
      return jsonResponse(url.includes("seasontype=3") ? utahPostseason : utahRegular);
    });
    const result = await fetchTeamRecords("ncaaf", 2025, {
      fetchImpl,
      sleep: noSleep,
      espnTeamIds: ["254", "2132"],
    });
    expect(result).toMatchObject({ ok: false, error: { code: "espn_not_found" } });
  });

  it("fails the fetch when the postseason response is not a schedule", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      jsonResponse(url.includes("seasontype=3") ? { events: "none" } : utahRegular),
    );
    const result = await fetchTeamRecords("ncaaf", 2025, {
      fetchImpl,
      sleep: noSleep,
      espnTeamIds: ["254"],
    });
    expect(result).toMatchObject({ ok: false, error: { code: "espn_shape" } });
  });

  it("makes no postseason call for basketball or softball (their records are unchanged)", async () => {
    for (const sport of ["ncaab", "ncaasb"] as const) {
      const { fetchImpl, calls } = scriptedFetch(() => jsonResponse(arizonaSchedule));
      const result = await fetchTeamRecords(sport, 2026, {
        fetchImpl,
        sleep: noSleep,
        espnTeamIds: ["12", "13"],
      });
      expect(result.ok).toBe(true);
      expect(calls).toHaveLength(2);
      expect(calls.some((url) => url.includes("seasontype"))).toBe(false);
    }
  });
});

describe("espnUrls.teamSchedule", () => {
  it("asks for the regular season unless given a season type", () => {
    expect(espnUrls.teamSchedule(SPORTS.ncaaf, "254", 2025)).toBe(
      "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/254/schedule?season=2025",
    );
  });

  it("adds seasontype=3 for the postseason", () => {
    expect(espnUrls.teamSchedule(SPORTS.ncaaf, "254", 2025, 3)).toBe(
      "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/254/schedule?season=2025&seasontype=3",
    );
  });
});
