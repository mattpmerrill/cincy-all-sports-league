import { describe, expect, it, vi } from "vitest";
import { leagueData } from "@/domain/league/fixtures";
import type { Game } from "@/domain/schedule";
import { game, side } from "@/domain/schedule/fixtures";
import { createScheduleService } from "./schedule.service";

const matt = { id: "u1", displayName: "Matt", avatarUrl: null };

// Wed Oct 7 2026, noon Eastern: the current league week starts Mon Oct 5.
const now = new Date("2026-10-07T16:00:00Z");

/** A games source that behaves like the database filter: `[from, to)` on the start instant. */
function setup(
  games: Game[],
  options: { data?: ReturnType<typeof leagueData> | null; at?: Date } = {},
) {
  const source = vi.fn(async (_season: string, fromIso: string, toIso: string) =>
    games.filter((g) => {
      const t = new Date(g.startsAt).getTime();
      return t >= new Date(fromIso).getTime() && t < new Date(toIso).getTime();
    }),
  );
  const data =
    options.data === undefined
      ? leagueData({ teams: [{ id: "a", owner: matt }, { id: "b" }, { id: "c" }] })
      : options.data;
  const service = createScheduleService({
    league: async () => data,
    games: source,
    now: () => options.at ?? now,
  });
  return { service, source };
}

// Team a holds a-nfl, b holds b-nfl; c holds c-nfl.
const showdown = game({
  home: side("a-nfl", { name: "Steelers", shortName: "PIT" }),
  away: side("b-nfl", { name: "Bengals", shortName: "CIN" }),
  startsAt: "2026-10-11T17:00:00Z", // Sun Oct 11, 1 pm
});
const soloA = game({
  home: side("opp"),
  away: side("a-nfl"),
  startsAt: "2026-10-08T00:20:00Z", // Wed Oct 7, 8:20 pm
});
const unheld = game({ home: side("x"), away: side("y"), startsAt: "2026-10-08T17:00:00Z" });

describe("getWeek: choosing the week", () => {
  it("is null before a season exists", async () => {
    expect(await setup([], { data: null }).service.getWeek({})).toBeNull();
  });

  it("opens on the current Eastern week and asks the cache for exactly that week", async () => {
    const { service, source } = setup([]);
    const page = await service.getWeek({});
    expect(page).toMatchObject({
      weekStart: "2026-10-05",
      rangeLabel: "Oct 5 – 11, 2026",
      isCurrentWeek: true,
      currentWeek: "2026-10-05",
      prevWeek: "2026-09-28",
      nextWeek: "2026-10-12",
    });
    expect(source).toHaveBeenCalledWith(
      "s1",
      "2026-10-05T04:00:00.000Z",
      "2026-10-12T04:00:00.000Z",
    );
  });

  it("asks for a 169-hour range across the November fall-back", async () => {
    const { service, source } = setup([]);
    await service.getWeek({ weekStart: "2026-10-26" });
    const [, from, to] = source.mock.calls[0] ?? [];
    expect(from).toBe("2026-10-26T04:00:00.000Z");
    expect(to).toBe("2026-11-02T05:00:00.000Z");
  });

  it("steps to another week and says it is not the current one", async () => {
    const page = await setup([]).service.getWeek({ weekStart: "2026-10-12" });
    expect(page).toMatchObject({
      weekStart: "2026-10-12",
      isCurrentWeek: false,
      currentWeek: "2026-10-05",
    });
  });

  it("pulls a week outside the season back into it and ends the prev/next links at its edges", async () => {
    const { service } = setup([]);
    const late = await service.getWeek({ weekStart: "2099-01-04" });
    expect(late).toMatchObject({ weekStart: "2027-11-15", nextWeek: null });
    expect(late?.prevWeek).toBe("2027-11-08");
    const early = await service.getWeek({ weekStart: "1999-01-04" });
    // The season starts Thu Aug 27 2026, so its first week starts Mon Aug 24.
    expect(early).toMatchObject({ weekStart: "2026-08-24", prevWeek: null });
  });
});

describe("getWeek: the slate", () => {
  it("lists days with headings, marks today, and attaches each game's neutral status line", async () => {
    const page = await setup([soloA, showdown, unheld]).service.getWeek({ day: "all" });
    expect(page?.days).toHaveLength(7);
    expect(page?.days.map((d) => d.isToday)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(page?.days[2]?.heading).toBe("Wednesday, Oct 7");
    // 00:20 UTC Thursday is 8:20 pm Wednesday in Cincinnati.
    expect(page?.days[2]?.games.map((g) => [g.id, g.line.text])).toEqual([[soloA.id, "8:20 PM"]]);
    expect(page?.days[6]?.games[0]).toMatchObject({ id: showdown.id, isShowdown: true });
    expect(page?.gameCount).toBe(2);
    expect(page?.showdownCount).toBe(1);
  });

  it("counts games for every team, zeros included, whatever the filter", async () => {
    const page = await setup([soloA, showdown]).service.getWeek({ teamSlug: "c" });
    expect(page?.teams.map((t) => [t.team.slug, t.games])).toEqual([
      ["a", 2],
      ["b", 1],
      ["c", 0],
    ]);
  });
});

describe("getWeek: the team filter", () => {
  it("narrows the days to one team's games and keeps the strip whole", async () => {
    const page = await setup([soloA, showdown]).service.getWeek({ teamSlug: "b" });
    expect(page?.selectedTeam).toEqual({ slug: "b", name: "b" });
    expect(page?.gameCount).toBe(1);
    expect(page?.days.flatMap((d) => d.games.map((g) => g.id))).toEqual([showdown.id]);
    expect(page?.teams).toHaveLength(3);
  });

  it("ignores a team slug it does not know instead of showing nothing", async () => {
    const page = await setup([soloA, showdown]).service.getWeek({ teamSlug: "ghost" });
    expect(page?.selectedTeam).toBeNull();
    expect(page?.gameCount).toBe(2);
  });

  it("adds a second team's games, a shared game once", async () => {
    const page = await setup([soloA, showdown]).service.getWeek({ teamSlug: "b", vsSlug: "a" });
    expect(page?.selectedTeam).toEqual({ slug: "b", name: "b" });
    expect(page?.selectedOpponent).toEqual({ slug: "a", name: "a" });
    expect(page?.days.flatMap((d) => d.games.map((g) => g.id))).toEqual([soloA.id, showdown.id]);
    expect(page?.gameCount).toBe(2);
    expect(page?.showdownCount).toBe(1);
  });

  it("ignores a second team it does not know, one without a first, and a repeat of the first", async () => {
    const { service } = setup([soloA, showdown]);
    const unknown = await service.getWeek({ teamSlug: "b", vsSlug: "ghost" });
    expect(unknown?.selectedOpponent).toBeNull();
    expect(unknown?.gameCount).toBe(1);
    const alone = await service.getWeek({ vsSlug: "a" });
    expect(alone?.selectedOpponent).toBeNull();
    expect(alone?.gameCount).toBe(2);
    const same = await service.getWeek({ teamSlug: "b", vsSlug: "b" });
    expect(same?.selectedOpponent).toBeNull();
    const badFirst = await service.getWeek({ teamSlug: "ghost", vsSlug: "a" });
    expect(badFirst?.selectedTeam).toBeNull();
    expect(badFirst?.selectedOpponent).toBeNull();
  });

  it("reports an idle pair when neither team plays", async () => {
    const page = await setup([soloA]).service.getWeek({ teamSlug: "b", vsSlug: "c" });
    expect(page?.empty).toBe("team_idle");
  });

  it("offers every team by name for the select", async () => {
    const page = await setup([]).service.getWeek({});
    expect(page?.teamOptions.map((t) => t.slug)).toEqual(["a", "b", "c"]);
  });
});

describe("getWeek: My team", () => {
  it("finds the signed-in owner's team and nobody else's", async () => {
    const { service } = setup([]);
    expect((await service.getWeek({ viewerId: "u1" }))?.myTeam).toEqual({ slug: "a", name: "a" });
    expect((await service.getWeek({ viewerId: "stranger" }))?.myTeam).toBeNull();
    expect((await service.getWeek({ viewerId: null }))?.myTeam).toBeNull();
    expect((await service.getWeek({}))?.myTeam).toBeNull();
  });
});

describe("getWeek: empty states", () => {
  it("says schedules have not loaded when no games are stored for the week", async () => {
    expect((await setup([]).service.getWeek({}))?.empty).toBe("not_loaded");
  });

  it("says no picks play when games exist but none involve one", async () => {
    expect((await setup([unheld]).service.getWeek({}))?.empty).toBe("no_games");
  });

  it("says the chosen team is idle when others play but it does not", async () => {
    const page = await setup([soloA]).service.getWeek({ teamSlug: "c" });
    expect(page?.empty).toBe("team_idle");
  });

  it("has no empty state when there is something to show", async () => {
    expect((await setup([soloA]).service.getWeek({}))?.empty).toBeNull();
    expect((await setup([soloA]).service.getWeek({ teamSlug: "a" }))?.empty).toBeNull();
  });
});

describe("getWeek: late games and daylight saving", () => {
  it("keeps a 10:30 pm Sunday game on Sunday in this week, not Monday in the next", async () => {
    const late = game({
      sport: "nba",
      home: side("a-nba"),
      away: side("z"),
      startsAt: "2026-10-12T02:30:00Z", // Sun Oct 11, 10:30 pm EDT
    });
    const { service } = setup([late]);
    expect((await service.getWeek({ day: "all" }))?.days[6]?.games).toHaveLength(1);
    expect((await service.getWeek({ weekStart: "2026-10-12" }))?.gameCount).toBe(0);
  });
});

describe("getWeek: one day at a time", () => {
  const live = game({
    status: "in_progress",
    home: side("b-nfl"),
    away: side("o"),
    startsAt: "2026-10-07T17:00:00Z", // Wed Oct 7
  });

  it("returns only the selected day's games, today by default, with the week's totals", async () => {
    const page = await setup([soloA, showdown, live]).service.getWeek({});
    expect(page?.selectedDay).toBe("2026-10-07");
    expect(page?.days.map((d) => d.date)).toEqual(["2026-10-07"]);
    expect(page?.days[0]?.games.map((g) => g.id)).toEqual([live.id, soloA.id]);
    expect(JSON.stringify(page)).not.toContain(showdown.id);
    expect(page?.gameCount).toBe(3);
    expect(page?.showdownCount).toBe(1);
    expect(page?.teams.map((t) => t.games)).toEqual([2, 2, 0]);
  });

  it("gives seven tabs with counts, live games, today and the selection", async () => {
    const page = await setup([soloA, showdown, live]).service.getWeek({ day: "2026-10-11" });
    expect(page?.dayTabs.map((t) => [t.weekday, t.dayOfMonth, t.games, t.live])).toEqual([
      ["Mon", 5, 0, 0],
      ["Tue", 6, 0, 0],
      ["Wed", 7, 2, 1],
      ["Thu", 8, 0, 0],
      ["Fri", 9, 0, 0],
      ["Sat", 10, 0, 0],
      ["Sun", 11, 1, 0],
    ]);
    expect(page?.dayTabs.filter((t) => t.isToday).map((t) => t.date)).toEqual(["2026-10-07"]);
    expect(page?.dayTabs.filter((t) => t.isSelected).map((t) => t.date)).toEqual(["2026-10-11"]);
    expect(page?.dayTabs[0]?.heading).toBe("Monday, Oct 5");
  });

  it("counts only the filtered team's games, also for days that are not selected", async () => {
    const page = await setup([soloA, showdown, live]).service.getWeek({
      teamSlug: "a",
      day: "2026-10-07",
    });
    expect(page?.dayTabs.map((t) => [t.games, t.live])).toEqual([
      [0, 0],
      [0, 0],
      [1, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [1, 0],
    ]);
    expect(page?.days.flatMap((d) => d.games.map((g) => g.id))).toEqual([soloA.id]);
  });

  it("offers the next later day with games, and none after the last", async () => {
    const { service } = setup([soloA, showdown]);
    expect((await service.getWeek({}))?.nextDay).toEqual({
      date: "2026-10-11",
      heading: "Sunday, Oct 11",
      games: 1,
    });
    expect((await service.getWeek({ day: "2026-10-11" }))?.nextDay).toBeNull();
    expect((await service.getWeek({ day: "all" }))?.nextDay).toBeNull();
  });

  it("moves to the next day with games when today has none, but still shows today if asked", async () => {
    const { service } = setup([showdown]);
    expect((await service.getWeek({}))?.selectedDay).toBe("2026-10-11");
    const today = await service.getWeek({ day: "2026-10-07" });
    expect(today?.selectedDay).toBe("2026-10-07");
    expect(today?.days).toMatchObject([{ date: "2026-10-07", games: [] }]);
    expect(today?.nextDay?.date).toBe("2026-10-11");
  });

  it("opens another week on its first day with games and ignores a date from elsewhere", async () => {
    const nextSunday = game({
      home: side("a-nfl"),
      away: side("o"),
      startsAt: "2026-10-18T17:00:00Z",
    });
    const page = await setup([nextSunday]).service.getWeek({
      weekStart: "2026-10-12",
      day: "2026-10-07",
    });
    expect(page?.selectedDay).toBe("2026-10-18");
  });

  it("switches between one day and the whole week", async () => {
    const { service } = setup([soloA, showdown]);
    expect((await service.getWeek({}))?.dayToggle).toEqual({ show: "week", day: "all" });
    const all = await service.getWeek({ day: "all" });
    expect(all?.selectedDay).toBeNull();
    expect(all?.days).toHaveLength(7);
    expect(all?.dayTabs.some((t) => t.isSelected)).toBe(false);
    expect(all?.dayToggle).toEqual({ show: "day", day: null });
    // With a filter the whole week is the default, so going to one day has to name it.
    const filtered = await service.getWeek({ teamSlug: "a" });
    expect(filtered?.selectedDay).toBeNull();
    expect(filtered?.dayToggle).toEqual({ show: "day", day: "2026-10-07" });
    expect((await setup([]).service.getWeek({}))?.dayToggle).toBeNull();
  });
});

describe("getWeek: late games after midnight Eastern", () => {
  // Wed Dec 23, 12:30 am Eastern, which is still 10:30 pm Tuesday in Mountain time.
  const at = new Date("2026-12-23T05:30:00Z");
  const lateGame = game({
    sport: "nba",
    status: "in_progress",
    home: side("a-nba"),
    away: side("o"),
    startsAt: "2026-12-23T03:30:00Z", // Tue Dec 22, 10:30 pm EST
  });
  const tonight = game({
    sport: "nba",
    home: side("b-nba"),
    away: side("o"),
    startsAt: "2026-12-24T00:00:00Z", // Wed Dec 23, 7 pm EST
  });

  it("opens on last night while it is still being played, with today marked and next", async () => {
    const { service } = setup([lateGame, tonight], { at });
    const page = await service.getWeek({});
    expect(page?.selectedDay).toBe("2026-12-22");
    expect(page?.days).toMatchObject([{ date: "2026-12-22", isToday: false }]);
    expect(page?.days[0]?.games.map((g) => g.id)).toEqual([lateGame.id]);
    expect(page?.dayTabs.filter((t) => t.isToday).map((t) => t.date)).toEqual(["2026-12-23"]);
    expect(page?.dayTabs.filter((t) => t.isSelected).map((t) => [t.date, t.live])).toEqual([
      ["2026-12-22", 1],
    ]);
    expect(page?.nextDay).toMatchObject({ date: "2026-12-23", games: 1 });
  });

  it("goes back to that same day from the whole week", async () => {
    const { service } = setup([lateGame, tonight], { at });
    // The link leaves the day out, so it opens the default again.
    expect((await service.getWeek({ day: "all" }))?.dayToggle).toEqual({ show: "day", day: null });
    // A filtered week has to name the day, and it names the live one.
    const filtered = await service.getWeek({ teamSlug: "a" });
    expect(filtered?.selectedDay).toBeNull();
    expect(filtered?.dayToggle).toEqual({ show: "day", day: "2026-12-22" });
  });
});

describe("getTeamWeek", () => {
  it("is null for an unknown team and before a season", async () => {
    expect(await setup([showdown]).service.getTeamWeek("ghost")).toBeNull();
    expect(await setup([], { data: null }).service.getTeamWeek("a")).toBeNull();
  });

  it("lists the team's games from its own side, in start order, with the opponent and result", async () => {
    const finalGame = game({
      status: "final",
      statusDetail: "Final",
      home: side("a-nfl", { score: 27, winner: true }),
      away: side("o", { score: 24, winner: false, shortName: "OPP" }),
      startsAt: "2026-10-06T00:20:00Z", // Mon Oct 5, 8:20 pm
    });
    const week = await setup([showdown, soloA, finalGame]).service.getTeamWeek("a");

    expect(week).toMatchObject({ teamName: "a", slug: "a", weekStart: "2026-10-05" });
    expect(week?.games.map((g) => [g.day, g.side, g.opponent.shortName, g.result.text])).toEqual([
      ["Mon", "home", "OPP", "W 27–24"],
      ["Wed", "away", "OPP", "Wed 8:20 PM"],
      ["Sun", "home", "CIN", "Sun 1:00 PM"],
    ]);
    expect(week?.games[2]).toMatchObject({ sportLabel: "NFL", isShowdown: true });
  });

  it("says which pick is playing, whichever side it is on", async () => {
    const week = await setup([showdown, soloA]).service.getTeamWeek("a");
    expect(week?.games.map((g) => [g.pick.participantId, g.opponent.participantId])).toEqual([
      ["a-nfl", "opp"],
      ["a-nfl", "b-nfl"],
    ]);
    expect(week?.games[1]?.pick).toMatchObject({ name: "Steelers", shortName: "PIT" });
  });

  it("reads a game as a loss from the team's side when it is the away team that lost", async () => {
    const lost = game({
      status: "final",
      home: side("opp", { score: 31, winner: true }),
      away: side("a-nfl", { score: 10, winner: false }),
      startsAt: "2026-10-06T17:00:00Z",
    });
    const week = await setup([lost]).service.getTeamWeek("a");
    expect(week?.games[0]?.result).toMatchObject({ tone: "loss", text: "L 10–31" });
  });

  it("says @ when the team travels and vs at home or on a neutral field", async () => {
    const neutral = game({
      neutralSite: true,
      home: side("opp"),
      away: side("a-nfl"),
      startsAt: "2026-10-09T23:00:00Z",
    });
    const week = await setup([showdown, soloA, neutral]).service.getTeamWeek("a");
    // soloA: away -> "@"; neutral: away on a neutral field -> "vs"; showdown: home -> "vs".
    expect(week?.games.map((g) => g.connector)).toEqual(["@", "vs", "vs"]);
  });

  it("returns an empty list for a team whose picks do not play", async () => {
    const week = await setup([showdown]).service.getTeamWeek("c");
    expect(week).toMatchObject({ teamName: "c", games: [] });
  });
});
