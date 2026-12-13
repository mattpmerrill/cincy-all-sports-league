import { describe, expect, it } from "vitest";
import handBuiltNflDay from "./__fixtures__/handbuilt-scoreboard-nfl-2026-10-04.json";
import handBuiltCfbSchedule from "./__fixtures__/handbuilt-schedule-ncaaf-2132-2026.json";
import handBuiltTbdOpponent from "./__fixtures__/handbuilt-schedule-ncaaf-georgia-cfp-quarterfinal-tbd-opponent.json";
import utahRegular2026 from "./__fixtures__/schedule-ncaaf-utah-2026-regular.json";
import utahTrap2026 from "./__fixtures__/schedule-ncaaf-utah-2026-no-seasontype-postseason-phase.json";
import arizonaPostseason from "./__fixtures__/games-schedule-ncaab-arizona-2026-postseason.json";
import miamiPostseason from "./__fixtures__/games-schedule-ncaaf-miami-2025-postseason.json";
import utahPostseason from "./__fixtures__/games-schedule-ncaaf-utah-2025-postseason.json";
import utahRegular from "./__fixtures__/games-schedule-ncaaf-utah-2025-regular.json";
import { fetchScheduledGames, gameFromEvent, gamesFromEvents, mapGameStatus } from "./games";
import { gamesScoreboardSchema, gamesTeamScheduleSchema } from "./schemas";
import { jsonResponse, noSleep, scriptedFetch } from "./test-utils";

// Every fixture here is HAND-BUILT from ESPN's known response shape (the live API was blocked
// when this was written), so these tests prove our mapping of that shape, not ESPN's behaviour.
// Record real responses with `dev/smoke.ts games` and swap them in.
const nflDay = gamesScoreboardSchema.parse(handBuiltNflDay).events;
const cfbSchedule = gamesTeamScheduleSchema.parse(handBuiltCfbSchedule).events;

const oct4 = { from: "2026-10-04", to: "2026-10-04" };
const byEvent = (id: string, window = oct4) => {
  const game = gamesFromEvents(nflDay, window).games.find((g) => g.espnEventId === id);
  if (!game) throw new Error(`no game ${id}`);
  return game;
};

describe("mapGameStatus", () => {
  const type = (name: string, state: string, completed: boolean) => ({ name, state, completed });

  it("maps ESPN's states", () => {
    expect(mapGameStatus(type("STATUS_SCHEDULED", "pre", false))).toBe("scheduled");
    expect(mapGameStatus(type("STATUS_IN_PROGRESS", "in", false))).toBe("in_progress");
    expect(mapGameStatus(type("STATUS_HALFTIME", "in", false))).toBe("in_progress");
    expect(mapGameStatus(type("STATUS_FINAL", "post", true))).toBe("final");
    expect(mapGameStatus(type("STATUS_FINAL_OT", "post", true))).toBe("final");
  });

  it("reads the name before the state, because postponed and canceled games are 'post'", () => {
    expect(mapGameStatus(type("STATUS_POSTPONED", "post", false))).toBe("postponed");
    expect(mapGameStatus(type("STATUS_CANCELED", "post", false))).toBe("canceled");
    expect(mapGameStatus(type("STATUS_CANCELLED", "post", false))).toBe("canceled");
  });

  it("treats a delay or suspension as the game being on", () => {
    expect(mapGameStatus(type("STATUS_RAIN_DELAY", "in", false))).toBe("in_progress");
    expect(mapGameStatus(type("STATUS_SUSPENDED", "post", false))).toBe("in_progress");
  });

  it("falls back to `completed` when there is no state, and never invents a result", () => {
    expect(mapGameStatus({ completed: true })).toBe("final");
    expect(mapGameStatus({})).toBe("scheduled");
    expect(mapGameStatus({ state: "post", completed: false })).toBe("postponed");
  });
});

describe("gameFromEvent (hand-built NFL day)", () => {
  it("maps a finished overtime game with ESPN's winner flags and string scores", () => {
    expect(byEvent("900000001")).toEqual({
      espnEventId: "900000001",
      startsAt: new Date("2026-10-04T17:00:00Z"),
      timeTbd: false,
      status: "final",
      statusDetail: "Final/OT",
      note: null,
      neutralSite: false,
      home: {
        espnTeamId: "23",
        name: "Pittsburgh Steelers",
        shortName: "PIT",
        score: 27,
        winner: true,
      },
      away: {
        espnTeamId: "4",
        name: "Cincinnati Bengals",
        shortName: "CIN",
        score: 24,
        winner: false,
      },
    });
  });

  it("reads a live game's scores whether ESPN sends a number or a {value, displayValue} object", () => {
    const live = byEvent("900000002");
    expect(live).toMatchObject({ status: "in_progress", statusDetail: "Q3 4:12" });
    expect([live.home.score, live.away.score]).toEqual([17, 20]);
    // Nobody has won yet, so the flags ESPN sends (false) are not results.
    expect([live.home.winner, live.away.winner]).toEqual([null, null]);
  });

  it("drops the placeholder 0-0 and winner=false ESPN sends before kickoff, and keeps the headline", () => {
    const upcoming = byEvent("900000003");
    expect(upcoming.status).toBe("scheduled");
    expect(upcoming.statusDetail).toBeNull();
    expect([upcoming.home.score, upcoming.away.score]).toEqual([null, null]);
    expect([upcoming.home.winner, upcoming.away.winner]).toEqual([null, null]);
    expect(upcoming.note).toBe("Sunday Night Football");
  });

  it("keeps the Sunday-night game on Sunday: 00:20 UTC Monday is 8:20 pm Eastern Oct 4", () => {
    expect(byEvent("900000003").startsAt.toISOString()).toBe("2026-10-05T00:20:00.000Z");
    expect(gamesFromEvents(nflDay, { from: "2026-10-05", to: "2026-10-05" }).games).toEqual([]);
  });

  it("maps a postponed game with no scores", () => {
    const postponed = byEvent("900000004");
    expect(postponed).toMatchObject({ status: "postponed", statusDetail: "Postponed" });
    expect(postponed.home).toMatchObject({ score: null, shortName: "NYJ" });
  });

  it("builds a name when ESPN sends only part of one, and never an empty label", () => {
    const [first] = nflDay;
    if (!first) throw new Error("fixture is empty");
    const sparse = {
      ...first,
      competitions: first.competitions.map((c) => ({
        ...c,
        competitors: c.competitors.map((t) =>
          t.homeAway === "home"
            ? { ...t, team: { id: "23", location: "Pittsburgh", name: "Steelers" } }
            : { ...t, team: { id: "4" } },
        ),
      })),
    };
    const game = gameFromEvent(sparse);
    expect(game?.home).toMatchObject({
      name: "Pittsburgh Steelers",
      shortName: "Pittsburgh Steelers",
    });
    expect(game?.away).toMatchObject({ name: "4", shortName: "4" });
  });

  it("skips an event without home and away labels and counts it", () => {
    const { games, skipped } = gamesFromEvents(nflDay, oct4);
    expect(skipped).toBe(1);
    expect(games.map((g) => g.espnEventId)).toEqual([
      "900000001",
      "900000002",
      "900000003",
      "900000004",
    ]);
  });

  it("skips an event whose start cannot be read", () => {
    const [first] = nflDay;
    if (!first) throw new Error("fixture is empty");
    const broken = {
      ...first,
      date: "soon",
      competitions: first.competitions.map((c) => ({ ...c, date: undefined })),
    };
    expect(gameFromEvent(broken)).toBeNull();
  });

  it("returns each ESPN event once when two days both list it", () => {
    const { games } = gamesFromEvents([...nflDay, ...nflDay], oct4);
    expect(games).toHaveLength(4);
  });
});

describe("gamesFromEvents (preseason)", () => {
  // ESPN's season type: 1 preseason, 2 regular season, 3 postseason. The scoreboard carries it
  // on `season`, a team schedule on `seasonType`.
  const asType = <T extends (typeof nflDay)[number]>(event: T, type: number, id: string): T => ({
    ...event,
    id,
    season: { type },
  });
  const [first] = nflDay;
  if (!first) throw new Error("fixture has no events");

  it("drops a scoreboard game ESPN marks as preseason, and does not count it as skipped", () => {
    const events = [
      asType(first, 1, "pre-1"),
      asType(first, 2, "reg-1"),
      asType(first, 3, "post-1"),
    ];
    const { games, skipped } = gamesFromEvents(events, oct4);
    expect(games.map((g) => g.espnEventId)).toEqual(["reg-1", "post-1"]);
    expect(skipped).toBe(0);
  });

  it("drops a team-schedule game ESPN marks as preseason", () => {
    const window = { from: "2026-10-01", to: "2026-10-31" };
    const [, second, ...rest] = cfbSchedule;
    if (!second) throw new Error("fixture too short");
    const events = [{ ...second, seasonType: { type: 1 } }, ...rest];
    expect(gamesFromEvents(events, window).games.map((g) => g.espnEventId)).toEqual(["910000003"]);
  });

  it("keeps an event that carries no season type at all", () => {
    const bare = { ...first, season: undefined, seasonType: undefined };
    expect(gamesFromEvents([bare], oct4).games).toHaveLength(1);
  });
});

describe("gameFromEvent (hand-built college schedule)", () => {
  const window = { from: "2026-10-01", to: "2026-10-31" };
  const { games } = gamesFromEvents(cfbSchedule, window);

  it("keeps only games inside the window", () => {
    expect(games.map((g) => g.espnEventId)).toEqual(["910000002", "910000003"]);
  });

  it("flags a game whose kickoff ESPN has not set, on the Eastern day ESPN's placeholder falls on", () => {
    expect(games[0]).toMatchObject({ timeTbd: true, status: "scheduled", statusDetail: null });
    // 04:00 UTC Oct 10 is midnight Eastern: still Oct 10, not Oct 9.
    expect(
      gamesFromEvents(cfbSchedule, { from: "2026-10-10", to: "2026-10-10" }).games,
    ).toHaveLength(1);
  });

  it("reads home and away from the labels, not the order, and builds names from location and name", () => {
    expect(games[0]?.home).toMatchObject({
      espnTeamId: "2116",
      name: "UCF Knights",
      shortName: "UCF",
    });
    expect(games[0]?.away).toMatchObject({ espnTeamId: "2132", shortName: "CIN" });
  });

  it("carries the neutral-site flag and the headline", () => {
    expect(games[1]).toMatchObject({
      neutralSite: true,
      note: "Neutral Site Classic",
      timeTbd: false,
    });
  });

  it("maps a finished game's object scores", () => {
    const all = gamesFromEvents(cfbSchedule, { from: "2026-09-01", to: "2026-09-30" }).games;
    expect(all[0]).toMatchObject({
      status: "final",
      home: { score: 38, winner: true },
      away: { score: 14, winner: false },
    });
  });
});

describe("fetchScheduledGames: pro scoreboard", () => {
  const request = { window: oct4, espnSeason: 2026 };

  it("makes one scoreboard call per day, starting the day before the window", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse(handBuiltNflDay));
    const result = await fetchScheduledGames("nfl", request, { fetchImpl, sleep: noSleep });

    expect(calls).toEqual([
      "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261003&limit=1000",
      "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261004&limit=1000",
    ]);
    expect(result.ok && result.value).toMatchObject({ requests: 2, failedRequests: 0, skipped: 1 });
    // Both days returned the same events; each game is kept once.
    expect(result.ok && result.value.games).toHaveLength(4);
  });

  it("covers a whole week plus the day before it with 8 calls (one more than days)", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse({ events: [] }));
    await fetchScheduledGames(
      "nhl",
      { window: { from: "2026-10-05", to: "2026-10-11" }, espnSeason: 2026 },
      { fetchImpl, sleep: noSleep },
    );
    expect(calls).toHaveLength(8);
    expect(calls[0]).toContain("/hockey/nhl/scoreboard?dates=20261004");
    expect(calls[7]).toContain("dates=20261011");
  });

  it("keeps the games it got when one day fails, and reports the failure", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      url.includes("dates=20261003") ? jsonResponse({}, 500) : jsonResponse(handBuiltNflDay),
    );
    const result = await fetchScheduledGames("nfl", request, { fetchImpl, sleep: noSleep });
    expect(result.ok && result.value.failedRequests).toBe(1);
    expect(result.ok && result.value.games.length).toBeGreaterThan(0);
  });

  it("fails when every call fails, so the caller can tell an outage from an empty day", async () => {
    const { fetchImpl } = scriptedFetch(() => jsonResponse({}, 503));
    const result = await fetchScheduledGames("nfl", request, { fetchImpl, sleep: noSleep });
    expect(result).toMatchObject({ ok: false, error: { code: "espn_http" } });
  });

  it("fails with espn_shape when an event loses its id", async () => {
    const { fetchImpl } = scriptedFetch(() =>
      jsonResponse({ events: [{ date: "2026-10-04T17:00Z", competitions: [] }] }),
    );
    const result = await fetchScheduledGames("nfl", request, { fetchImpl, sleep: noSleep });
    expect(result).toMatchObject({ ok: false, error: { code: "espn_shape" } });
  });
});

describe("fetchScheduledGames: college team schedules", () => {
  const request = { window: { from: "2026-10-01", to: "2026-10-31" }, espnSeason: 2026 };

  it("asks for each distinct held team once (both schedules) and keeps a game they all report once", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse(handBuiltCfbSchedule));
    const result = await fetchScheduledGames(
      "ncaaf",
      { ...request, espnTeamIds: ["2132", "2116", "2132"] },
      { fetchImpl, sleep: noSleep },
    );
    expect(calls.sort()).toEqual([
      "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/2116/schedule?season=2026&seasontype=2",
      "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/2116/schedule?season=2026&seasontype=3",
      "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/2132/schedule?season=2026&seasontype=2",
      "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/2132/schedule?season=2026&seasontype=3",
    ]);
    expect(result.ok && result.value.games.map((g) => g.espnEventId)).toEqual([
      "910000002",
      "910000003",
    ]);
  });

  it("refuses a league-wide college fetch instead of hammering ESPN", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse({}));
    for (const espnTeamIds of [undefined, []]) {
      const result = await fetchScheduledGames("ncaab", { ...request, espnTeamIds }, { fetchImpl });
      expect(result).toMatchObject({ ok: false, error: { code: "espn_unsupported" } });
    }
    expect(calls).toHaveLength(0);
  });
});

describe("fetchScheduledGames: college postseason", () => {
  // Recorded from ESPN on 2026-11-29. A team schedule answers for one season type, the one in
  // `&seasontype=`, so each held team needs both calls (2 and 3). The scripted ESPN answers by
  // that parameter, like the real one.
  const FOOTBALL = "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams";
  const BASKETBALL =
    "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams";
  const options = (fetchImpl: typeof fetch) => ({ fetchImpl, sleep: noSleep });
  const utahSeason = (url: string) =>
    jsonResponse(url.includes("seasontype=3") ? utahPostseason : utahRegular);
  const bowlWindow = { from: "2025-12-28", to: "2026-01-02" };
  const footballRequest = { window: bowlWindow, espnSeason: 2025, espnTeamIds: ["254"] };

  it("includes a bowl in a window that covers it (football)", async () => {
    const { fetchImpl } = scriptedFetch(utahSeason);
    const result = await fetchScheduledGames("ncaaf", footballRequest, options(fetchImpl));
    expect(result.ok && result.value.games).toHaveLength(1);
    expect(result.ok && result.value.games[0]).toMatchObject({
      espnEventId: "401778331",
      note: "SRS Distribution Las Vegas Bowl",
      neutralSite: true,
      status: "final",
      statusDetail: "Final",
      home: { espnTeamId: "254", shortName: "UTAH", score: 44, winner: true },
      away: { espnTeamId: "158", score: 22, winner: false },
    });
  });

  it("includes an NCAA tournament game in a window that covers it (basketball)", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      jsonResponse(url.includes("seasontype=3") ? arizonaPostseason : { events: [] }),
    );
    const result = await fetchScheduledGames(
      "ncaab",
      {
        window: { from: "2026-03-20", to: "2026-03-20" },
        espnSeason: 2026,
        espnTeamIds: ["12"],
      },
      options(fetchImpl),
    );
    expect(result.ok && result.value.games).toHaveLength(1);
    expect(result.ok && result.value.games[0]).toMatchObject({
      espnEventId: "401856529",
      note: "NCAA Men's Basketball Championship - West Region - 1st Round",
      home: { espnTeamId: "12" },
      away: { espnTeamId: "112358" },
    });
  });

  it("keeps all four College Football Playoff games of a team's run", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      jsonResponse(url.includes("seasontype=3") ? miamiPostseason : { events: [] }),
    );
    const result = await fetchScheduledGames(
      "ncaaf",
      { window: { from: "2025-12-15", to: "2026-01-31" }, espnSeason: 2025, espnTeamIds: ["2390"] },
      options(fetchImpl),
    );
    expect(result.ok && result.value.games.map((g) => g.espnEventId)).toEqual([
      "401779841",
      "401769070",
      "401769075",
      "401769076",
    ]);
  });

  it("asks for each team's regular season, then its postseason", async () => {
    const { fetchImpl, calls } = scriptedFetch(utahSeason);
    const result = await fetchScheduledGames("ncaaf", footballRequest, options(fetchImpl));
    expect(calls).toEqual([
      `${FOOTBALL}/254/schedule?season=2025&seasontype=2`,
      `${FOOTBALL}/254/schedule?season=2025&seasontype=3`,
    ]);
    expect(result.ok && result.value).toMatchObject({ requests: 2, failedRequests: 0 });
  });

  it("makes both calls for every distinct team, and for basketball too", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse({ events: [] }));
    await fetchScheduledGames(
      "ncaab",
      { window: bowlWindow, espnSeason: 2026, espnTeamIds: ["12", "26", "12"] },
      options(fetchImpl),
    );
    expect([...calls].sort()).toEqual([
      `${BASKETBALL}/12/schedule?season=2026&seasontype=2`,
      `${BASKETBALL}/12/schedule?season=2026&seasontype=3`,
      `${BASKETBALL}/26/schedule?season=2026&seasontype=2`,
      `${BASKETBALL}/26/schedule?season=2026&seasontype=3`,
    ]);
  });

  it("never has more calls in flight than the six workers, one team's two calls in turn", async () => {
    let inFlight = 0;
    let peak = 0;
    const fetchImpl: typeof fetch = async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
      return jsonResponse({ events: [] });
    };
    const espnTeamIds = Array.from({ length: 20 }, (_, i) => String(100 + i));
    const result = await fetchScheduledGames(
      "ncaaf",
      { window: bowlWindow, espnSeason: 2025, espnTeamIds },
      options(fetchImpl),
    );
    expect(peak).toBe(6);
    expect(result.ok && result.value.requests).toBe(40);
  });

  it("stores a game once when both calls return it, or when two held teams both do", async () => {
    // The postseason body served for every call, so the bowl arrives four times: twice per team.
    const { fetchImpl } = scriptedFetch(() => jsonResponse(utahPostseason));
    const result = await fetchScheduledGames(
      "ncaaf",
      { ...footballRequest, espnTeamIds: ["254", "158"] },
      options(fetchImpl),
    );
    expect(result.ok && result.value.requests).toBe(4);
    expect(result.ok && result.value.games.map((g) => g.espnEventId)).toEqual(["401778331"]);
  });

  it("keeps every other game when one team's postseason call fails, and counts the failure", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      url.includes("/teams/158/") && url.includes("seasontype=3")
        ? jsonResponse({}, 500)
        : utahSeason(url),
    );
    const result = await fetchScheduledGames(
      "ncaaf",
      {
        window: { from: "2025-08-01", to: "2026-01-31" },
        espnSeason: 2025,
        espnTeamIds: ["254", "158"],
      },
      options(fetchImpl),
    );
    // Both teams get the Utah body, so every Utah game still arrives: 12 regular and the bowl.
    expect(result.ok && result.value).toMatchObject({ requests: 4, failedRequests: 1 });
    expect(result.ok && result.value.games).toHaveLength(13);
  });

  it("keeps a team's postseason game when its regular-season call fails", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      url.includes("seasontype=3") ? jsonResponse(utahPostseason) : jsonResponse({}, 503),
    );
    const result = await fetchScheduledGames("ncaaf", footballRequest, options(fetchImpl));
    expect(result.ok && result.value).toMatchObject({ requests: 2, failedRequests: 1 });
    expect(result.ok && result.value.games.map((g) => g.espnEventId)).toEqual(["401778331"]);
  });

  it("is still the typed error when every call fails", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse({}, 503));
    const result = await fetchScheduledGames(
      "ncaaf",
      { ...footballRequest, espnTeamIds: ["254", "158"] },
      options(fetchImpl),
    );
    expect(result).toMatchObject({ ok: false, error: { code: "espn_http" } });
    // Both calls of both teams were tried: one failing call must not hide the other's games.
    expect(calls.filter((url) => url.includes("seasontype=3"))).toHaveLength(2 * 3);
  });

  it("fails the postseason call alone with espn_shape when its events go missing", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      url.includes("seasontype=3") ? jsonResponse({ timestamp: "x" }) : utahSeason(url),
    );
    const result = await fetchScheduledGames(
      "ncaaf",
      { ...footballRequest, window: { from: "2025-08-01", to: "2026-01-31" } },
      options(fetchImpl),
    );
    expect(result.ok && result.value).toMatchObject({ requests: 2, failedRequests: 1 });
    expect(result.ok && result.value.games).toHaveLength(12);
  });

  it("keeps a playoff game whose opponent ESPN has not decided, like any unknown opponent", async () => {
    // Hand-built (see the fixture's _comment): Georgia's bye-week quarterfinal against ESPN's
    // placeholder team -2 "TBD". It must parse, be kept, and carry the placeholder as a plain side.
    expect(() => gamesTeamScheduleSchema.parse(handBuiltTbdOpponent)).not.toThrow();
    const { fetchImpl } = scriptedFetch((url) =>
      jsonResponse(url.includes("seasontype=3") ? handBuiltTbdOpponent : { events: [] }),
    );
    const result = await fetchScheduledGames(
      "ncaaf",
      { window: { from: "2026-01-01", to: "2026-01-02" }, espnSeason: 2025, espnTeamIds: ["61"] },
      options(fetchImpl),
    );
    expect(result.ok && result.value.skipped).toBe(0);
    expect(result.ok && result.value.games).toEqual([
      expect.objectContaining({
        espnEventId: "401769073",
        status: "scheduled",
        note: "College Football Playoff Quarterfinal at the Allstate Sugar Bowl",
        home: expect.objectContaining({ espnTeamId: "61", shortName: "UGA", score: null }),
        away: { espnTeamId: "-2", name: "TBD", shortName: "TBD", score: null, winner: null },
      }),
    ]);
  });

  it("still skips an event whose two sides are the same team, placeholder or not", () => {
    const [event] = gamesTeamScheduleSchema.parse(handBuiltTbdOpponent).events;
    const competition = event?.competitions[0];
    if (!event || !competition) throw new Error("fixture is empty");
    const twice = {
      ...event,
      competitions: [
        {
          ...competition,
          competitors: competition.competitors.map((c) => ({
            ...c,
            team: { ...c.team, id: "-1" },
          })),
        },
      ],
    };
    expect(gamesFromEvents([twice], { from: "2026-01-01", to: "2026-01-02" })).toEqual({
      games: [],
      skipped: 1,
    });
  });
});

describe("fetchScheduledGames: the regular-season call states its season type", () => {
  // Recorded from ESPN on 2026-12-13, when a football schedule asked for without a season type
  // answered for the postseason phase, so the regular call must say `seasontype=2` itself.
  const options = (fetchImpl: typeof fetch) => ({ fetchImpl, sleep: noSleep });
  const request = {
    window: { from: "2026-08-01", to: "2027-01-31" },
    espnSeason: 2026,
    espnTeamIds: ["254"],
  };

  it("sends seasontype=2 with the first call and seasontype=3 with the second", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse({ events: [] }));
    await fetchScheduledGames("ncaaf", request, options(fetchImpl));
    expect(calls[0]).toMatch(/teams\/254\/schedule\?season=2026&seasontype=2$/);
    expect(calls[1]).toMatch(/teams\/254\/schedule\?season=2026&seasontype=3$/);
  });

  it("reads Utah's 13 regular-season games from the response recorded for type 2", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      jsonResponse(url.includes("seasontype=2") ? utahRegular2026 : { events: [] }),
    );
    const result = await fetchScheduledGames("ncaaf", request, options(fetchImpl));
    expect(result.ok && result.value).toMatchObject({ requests: 2, failedRequests: 0 });
    expect(result.ok && result.value.games).toHaveLength(13);
  });
});

describe("fetchScheduledGames: the answer must be for the season type asked", () => {
  const options = (fetchImpl: typeof fetch) => ({ fetchImpl, sleep: noSleep });
  const request = {
    window: { from: "2026-08-01", to: "2027-01-31" },
    espnSeason: 2026,
    espnTeamIds: ["254"],
  };

  it("counts a response for another season type as a failed request and takes no game from it", async () => {
    // Every call is answered with the 2026-12-13 postseason-phase response, whatever it asked for.
    const { fetchImpl } = scriptedFetch(() => jsonResponse(utahTrap2026));
    const result = await fetchScheduledGames("ncaaf", request, options(fetchImpl));
    // The regular call asked for type 2 and got 3: failed. The postseason call got what it asked for.
    expect(result.ok && result.value).toMatchObject({ requests: 2, failedRequests: 1 });
    expect(result.ok && result.value.games.map((g) => g.espnEventId)).toEqual(["401874299"]);
  });

  it("is the typed error when every call is mismatched, like any other total failure", async () => {
    const { fetchImpl } = scriptedFetch((url) =>
      jsonResponse(url.includes("seasontype=3") ? utahRegular2026 : utahTrap2026),
    );
    const result = await fetchScheduledGames("ncaaf", request, options(fetchImpl));
    expect(result).toMatchObject({ ok: false, error: { code: "espn_shape" } });
  });

  it("accepts a sparse response with no requestedSeason", async () => {
    const { fetchImpl } = scriptedFetch(() => jsonResponse({ events: [] }));
    const result = await fetchScheduledGames("ncaaf", request, options(fetchImpl));
    expect(result.ok && result.value).toMatchObject({ requests: 2, failedRequests: 0 });
  });
});

describe("fetchScheduledGames: pro sports are untouched", () => {
  it("reads the scoreboard and never a team schedule, even when team ids are passed", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse({ events: [] }));
    await fetchScheduledGames(
      "nfl",
      { window: oct4, espnSeason: 2026, espnTeamIds: ["4"] },
      { fetchImpl, sleep: noSleep },
    );
    expect(calls).toHaveLength(2);
    expect(calls.every((url) => url.includes("/scoreboard?dates="))).toBe(true);
  });
});

describe("fetchScheduledGames: sports without games", () => {
  it("refuses golf and tennis, which are tournaments", async () => {
    const { fetchImpl, calls } = scriptedFetch(() => jsonResponse({}));
    for (const sport of ["pga", "wta"] as const) {
      const result = await fetchScheduledGames(
        sport,
        { window: oct4, espnSeason: 2026 },
        { fetchImpl },
      );
      expect(result).toMatchObject({ ok: false, error: { code: "espn_unsupported" } });
    }
    expect(calls).toHaveLength(0);
  });
});
