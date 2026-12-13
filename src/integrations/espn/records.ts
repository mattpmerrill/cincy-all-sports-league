import { err, ok, type Result } from "@/lib/result";
import { SPORTS, type Sport, type SportCode } from "@/domain/sports/sports";
import type { TeamRecord } from "./facts";
import { getJson, mapWithConcurrency, type EspnClientOptions, type EspnError } from "./http";
import { standingsSchema, teamScheduleSchema, type StandingsNode } from "./schemas";
import { checkRequestedSeasonType, ESPN_SEASON_TYPE, type EspnSeasonType } from "./season-types";
import { espnUrls } from "./urls";

export type TeamRecordsOptions = EspnClientOptions & {
  /** Only return these teams. Required for college sports, where we never fetch whole leagues. */
  espnTeamIds?: readonly string[];
};

const COLLEGE_SPORTS: ReadonlySet<SportCode> = new Set(["ncaaf", "ncaab", "ncaasb"]);
/**
 * True for sports whose records cost ESPN calls per team (college: one, or two for football, whose
 * bowls are a separate call), so a caller must name the teams it wants. The one owner of that
 * knowledge: sync uses it to decide what a regular run can afford to include.
 */
export const isPerTeamRecordsSport = (sport: SportCode): boolean => COLLEGE_SPORTS.has(sport);

/**
 * The pro leagues whose records come from one standings call, and the season type each call
 * states. Left out, ESPN answers for the CURRENT phase, so a league in its playoffs would return
 * the postseason table (NFL 2025 at `seasontype=3`: only the 14 playoff teams, with playoff
 * records such as New England 3-1) and we would write those as the season record.
 *
 * `null` sends no season type, and only MLS needs that: its regular season is ESPN type 1, so
 * `seasontype=2` returns an EMPTY table, while no season type returned the regular-season table
 * on 2026-12-13, during the MLS playoffs. Verified the same day for the rest: `seasontype=2`
 * returned byte-identical tables for NFL, NBA, NHL and MLB (WNBA is pinned like them, but its
 * season is over and it was not compared). Re-check this table when ESPN changes a calendar.
 */
const PRO_STANDINGS_SEASON_TYPE: Partial<Record<SportCode, EspnSeasonType | null>> = {
  nfl: ESPN_SEASON_TYPE.regular,
  nba: ESPN_SEASON_TYPE.regular,
  nhl: ESPN_SEASON_TYPE.regular,
  mlb: ESPN_SEASON_TYPE.regular,
  mls: null,
  wnba: ESPN_SEASON_TYPE.regular,
};
const TEAM_FETCH_CONCURRENCY = 6;

/**
 * Which postseason games a college sport adds to a team's record, by the game's lower-cased
 * headline. The one owner of that knowledge: a sport listed here costs a second schedule call per
 * team (a schedule answers for one season type, so the postseason is its own call), and a sport
 * missing here makes no postseason call at all. Basketball and softball are deliberately absent:
 * their postseason earns round milestones, never a win.
 */
const POSTSEASON_RECORD_GAMES: Partial<Record<SportCode, (headline: string) => boolean>> = {
  // College Football Playoff games earn round milestones, so a win there must not also score the
  // per-win points. Every other postseason game is a bowl. A game with no headline counts as a
  // bowl: there are about 40 bowls against 11 playoff games, and every playoff game in the 2024
  // and 2025 feeds carried the headline, so a headline-less game is far likelier a bowl.
  ncaaf: (headline) => !headline.includes("college football playoff"),
};

/**
 * Win-loss record per team.
 *
 * Pro leagues: one standings call pinned to the regular season (see
 * `PRO_STANDINGS_SEASON_TYPE`), which carries ties (NFL) and draws (MLS, exposed as `ties`). NHL overtime losses are kept apart from `losses`
 * (`otLosses`, ESPN's own split) so the NHL record can read W-L-OTL; scoring only uses wins.
 *
 * College: a team schedule per requested id, counted game by game, plus a second call for the
 * postseason schedule where the sport counts any of it (football bowls). See
 * {@link recordFromSchedule}.
 */
export async function fetchTeamRecords(
  sportCode: SportCode,
  espnSeason: number,
  options: TeamRecordsOptions = {},
): Promise<Result<TeamRecord[], EspnError>> {
  const sport = SPORTS[sportCode];
  const wanted = options.espnTeamIds ? new Set(options.espnTeamIds) : null;

  if (sportCode in PRO_STANDINGS_SEASON_TYPE) {
    const standings = await getJson(
      espnUrls.standings(sport, espnSeason, PRO_STANDINGS_SEASON_TYPE[sportCode] ?? undefined),
      standingsSchema,
      options,
    );
    if (!standings.ok) return standings;
    return ok(
      recordsFromStandings(standings.value).filter((r) => !wanted || wanted.has(r.espnTeamId)),
    );
  }

  if (COLLEGE_SPORTS.has(sportCode)) {
    if (!options.espnTeamIds || options.espnTeamIds.length === 0) {
      return err(
        "espn_unsupported",
        `${sportCode} records need espnTeamIds (no league-wide fetch)`,
      );
    }
    return recordsFromTeamSchedules(sport, espnSeason, [...new Set(options.espnTeamIds)], options);
  }

  return err("espn_unsupported", `${sportCode} has no team records`);
}

export function recordsFromStandings(root: StandingsNode): TeamRecord[] {
  const byTeam = new Map<string, TeamRecord>();
  const walk = (node: StandingsNode) => {
    for (const entry of node.standings?.entries ?? []) {
      const stat = (name: string) => entry.stats.find((s) => s.name === name)?.value ?? 0;
      byTeam.set(entry.team.id, {
        espnTeamId: entry.team.id,
        wins: stat("wins"),
        losses: stat("losses"),
        ties: stat("ties"),
        otLosses: stat("otLosses"),
      });
    }
    node.children?.forEach(walk);
  };
  walk(root);
  return [...byTeam.values()];
}

async function recordsFromTeamSchedules(
  sport: Sport,
  espnSeason: number,
  teamIds: string[],
  options: EspnClientOptions,
): Promise<Result<TeamRecord[], EspnError>> {
  const results = await mapWithConcurrency(teamIds, TEAM_FETCH_CONCURRENCY, async (teamId) => {
    const regular = await getSchedule(sport, teamId, espnSeason, ESPN_SEASON_TYPE.regular, options);
    if (!regular.ok) return regular;

    const countsPostseasonGame = POSTSEASON_RECORD_GAMES[sport.code];
    if (!countsPostseasonGame) return ok(recordFromSchedule(regular.value, teamId));

    // After the first call, not beside it, so at most TEAM_FETCH_CONCURRENCY calls are in flight.
    // A failure here fails the team, and so the whole fetch: a record built from the regular
    // season alone would drop wins and bring them back on the next run, posting false score changes.
    const postseason = await getSchedule(
      sport,
      teamId,
      espnSeason,
      ESPN_SEASON_TYPE.postseason,
      options,
    );
    if (!postseason.ok) return postseason;
    return ok(
      recordFromSchedule(regular.value, teamId, {
        schedule: postseason.value,
        countsGame: countsPostseasonGame,
      }),
    );
  });

  const records: TeamRecord[] = [];
  for (const result of results) {
    if (!result.ok) return result;
    records.push(result.value);
  }
  return ok(records);
}

type Schedule = ReturnType<typeof teamScheduleSchema.parse>;

/** One team schedule for the season type asked for; a response for another type is an error. */
async function getSchedule(
  sport: Sport,
  teamId: string,
  espnSeason: number,
  seasonType: EspnSeasonType,
  options: EspnClientOptions,
): Promise<Result<Schedule, EspnError>> {
  const schedule = await getJson(
    espnUrls.teamSchedule(sport, teamId, espnSeason, seasonType),
    teamScheduleSchema,
    options,
  );
  if (!schedule.ok) return schedule;
  return checkRequestedSeasonType(schedule.value, seasonType, sport.code);
}

/**
 * A postseason schedule plus the sport's rule for which of its games count (see
 * `POSTSEASON_RECORD_GAMES`), given the game's lower-cased headline.
 */
type PostseasonGames = { schedule: Schedule; countsGame: (headline: string) => boolean };

/**
 * A college team's record from its regular-season schedule, plus the postseason games the sport
 * counts. Football adds its bowl games; see `POSTSEASON_RECORD_GAMES`.
 *
 * College basketball wins = ESPN "regular season" games, which INCLUDES conference tournaments
 * and EXCLUDES the NCAA Tournament, NIT and Crown.
 *
 * ESPN files conference-tournament games under season type 2 (competition type "tournament",
 * headline like "Big 12 Tournament - Semifinal"), while the NCAA Tournament and other
 * postseason events are season type 3. `schedule` is only ever the response to a type 2 request
 * (ESPN answers for the current phase when none is stated, so `getSchedule` always states it and
 * rejects an answer for another type), but we filter on `seasonType` anyway so a mixed response can
 * never leak postseason games in. Football's conference title games and softball's SEC tournament
 * are type 2 too, so they count.
 *
 * Each response is read for its own season type only (2 from `schedule`, 3 from `postseason`), so
 * a game that appears in both is never counted twice.
 *
 * Only completed games count: postponed and future games have `completed: false`.
 */
export function recordFromSchedule(
  schedule: Schedule,
  espnTeamId: string,
  postseason?: PostseasonGames,
): TeamRecord {
  // A schedule has no overtime-loss concept (college has none), so `otLosses` stays 0.
  const record: TeamRecord = { espnTeamId, wins: 0, losses: 0, ties: 0, otLosses: 0 };
  tally(record, schedule, ESPN_SEASON_TYPE.regular, () => true);
  if (postseason)
    tally(record, postseason.schedule, ESPN_SEASON_TYPE.postseason, postseason.countsGame);
  return record;
}

function tally(
  record: TeamRecord,
  schedule: Schedule,
  seasonType: number,
  countsGame: (headline: string) => boolean,
): void {
  for (const event of schedule.events) {
    if (event.seasonType.type !== seasonType) continue;
    for (const competition of event.competitions) {
      if (!competition.status.type.completed) continue;
      if (!countsGame((competition.notes?.[0]?.headline ?? "").toLowerCase())) continue;
      const me = competition.competitors.find((c) => c.team.id === record.espnTeamId);
      const them = competition.competitors.find((c) => c.team.id !== record.espnTeamId);
      if (!me || !them) continue;

      const outcome = gameOutcome(me, them);
      if (outcome === "win") record.wins += 1;
      else if (outcome === "loss") record.losses += 1;
      else if (outcome === "tie") record.ties += 1;
    }
  }
}

type Side = Schedule["events"][number]["competitions"][number]["competitors"][number];

// Trust ESPN's winner flag first; fall back to scores so a missing flag never drops a game.
// A completed game with neither flag and equal scores is a genuine tie.
function gameOutcome(me: Side, them: Side): "win" | "loss" | "tie" | null {
  if (me.winner) return "win";
  if (them.winner) return "loss";
  if (me.score == null || them.score == null) return null;
  if (me.score === them.score) return "tie";
  return me.score > them.score ? "win" : "loss";
}
