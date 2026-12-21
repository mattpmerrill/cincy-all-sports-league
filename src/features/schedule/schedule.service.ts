import {
  clampWeekStart,
  easternDateOf,
  easternWeekStart,
  formatDayHeading,
  formatWeekRange,
  seasonWeeks,
  stepWeek,
  weekInstants,
  weekdayShort,
} from "@/domain/calendar";
import type { LeagueData, TeamData } from "@/domain/league";
import {
  ALL_DAYS,
  buildWeekSlate,
  chooseDay,
  describeGame,
  describeStatus,
  filterSlateToTeams,
  opposite,
  teamGames,
  teamSide,
  type Game,
  type GameLine,
  type GameSide,
  type GameSideKey,
  type SlateGame,
  type SlateTeam,
  type TeamGameCount,
} from "@/domain/schedule";
import { SPORTS, type SportCode } from "@/domain/sports/sports";

/** The cached league data, which carries every team's current picks and the season's dates. */
export type LeagueSource = () => Promise<LeagueData | null>;
/** The cached games of a season between two instants (ISO strings, `[from, to)`). */
export type GamesSource = (seasonId: string, fromIso: string, toIso: string) => Promise<Game[]>;

export type ScheduleDeps = {
  league: LeagueSource;
  games: GamesSource;
  now?: () => Date;
};

/** A game as the Week page shows it: the slate's facts plus the neutral status line. */
export type GameView = SlateGame & { line: GameLine };

export type DayView = {
  date: string;
  heading: string;
  isToday: boolean;
  games: GameView[];
};

/** One cell of the day strip. Counts respect the team filter. */
export type DayTab = {
  date: string;
  /** "Monday, Dec 21", for the cell's accessible name. */
  heading: string;
  /** "Mon". */
  weekday: string;
  dayOfMonth: number;
  games: number;
  /** Games in progress right now. */
  live: number;
  isToday: boolean;
  isSelected: boolean;
};

export type NextDay = { date: string; heading: string; games: number };

/**
 * The switch between one day and the whole week. `day` is what its link puts in `?day=`; null
 * leaves it out, which opens the default day.
 */
export type DayToggle = { show: "week" | "day"; day: string | null };

export type TeamOption = { slug: string; name: string };

/**
 * Why a week has nothing to list, so the page can say the right thing:
 * - `not_loaded`: no games are stored for the week at all (before the first refresh, or a week
 *   the leagues are not playing).
 * - `no_games`: games exist, but none of them involve a pick.
 * - `team_idle`: the chosen team's picks have no game this week.
 */
export type WeekEmpty = "not_loaded" | "no_games" | "team_idle";

export type WeekPage = {
  seasonName: string;
  weekStart: string;
  rangeLabel: string;
  isCurrentWeek: boolean;
  /** The current week's Monday (inside the season), for the "This week" link. */
  currentWeek: string;
  /** Null at the first and last week of the season. */
  prevWeek: string | null;
  nextWeek: string | null;
  /** The day being shown, or null for the whole week. */
  selectedDay: string | null;
  /** Always seven, Monday first. */
  dayTabs: DayTab[];
  /** Only the selected day, or all seven for the whole week. */
  days: DayView[];
  /** The next later day of the week with games; null for none, or with the whole week shown. */
  nextDay: NextDay | null;
  /** Null when there is no day to switch to (a week with nothing to list). */
  dayToggle: DayToggle | null;
  /** Games in the whole week, after any team filter. */
  gameCount: number;
  showdownCount: number;
  /** Every team's game count for the week, whatever the filter. */
  teams: TeamGameCount[];
  teamOptions: TeamOption[];
  selectedTeam: TeamOption | null;
  /**
   * The second team of a matchup filter, or null. Only set next to `selectedTeam`: the games list
   * then covers either team, and the page heading names both.
   */
  selectedOpponent: TeamOption | null;
  /** The signed-in viewer's own team, for the "My team" shortcut. */
  myTeam: TeamOption | null;
  empty: WeekEmpty | null;
};

/** One game in a team's week, from that team's side. */
export type TeamWeekGame = {
  id: string;
  sport: SportCode;
  sportLabel: string;
  /** "Sun": the Eastern weekday the game is on. */
  day: string;
  side: GameSideKey;
  /** "@" when the team travels, "vs" at home or on a neutral field. */
  connector: "vs" | "@";
  /** The team's own pick in this game. */
  pick: GameSide;
  opponent: GameSide;
  neutralSite: boolean;
  isShowdown: boolean;
  /** The result, the live score or the start time, as the team's pick sees it. */
  result: GameLine;
};

export type TeamWeek = {
  teamName: string;
  slug: string;
  weekStart: string;
  rangeLabel: string;
  games: TeamWeekGame[];
};

const slateTeamOf = (team: TeamData): SlateTeam => ({
  id: team.id,
  slug: team.slug,
  name: team.name,
  owner: team.owner,
  picks: team.picks.map((pick) => ({ sport: pick.sport, participantId: pick.participant.id })),
});

export type ScheduleService = ReturnType<typeof createScheduleService>;

export function createScheduleService(deps: ScheduleDeps) {
  const now = deps.now ?? (() => new Date());

  /** The slate for a week of the active season, or null before a season exists. */
  async function loadSlate(requestedWeek: string | undefined) {
    const league = await deps.league();
    if (!league) return null;

    const today = easternDateOf(now());
    const { startsOn, endsOn } = league.season;
    const currentWeek = clampWeekStart(easternWeekStart(now()), startsOn, endsOn);
    const weekStart = clampWeekStart(requestedWeek ?? currentWeek, startsOn, endsOn);

    const { from, to } = weekInstants(weekStart);
    const games = await deps.games(league.season.id, from.toISOString(), to.toISOString());
    const teams = league.teams.map(slateTeamOf);
    const slate = buildWeekSlate({ weekStart, games, teams });
    return { league, today, currentWeek, weekStart, storedGames: games.length, slate, teams };
  }

  return {
    /**
     * The Week page: a week's games for the picks in play. An unusable `weekStart` (outside the
     * season) is pulled to the nearest week the season covers; an unknown `teamSlug` shows all
     * teams, and an unknown `vsSlug` (or one without a team) is ignored. Null before a season
     * exists.
     */
    async getWeek(input: {
      weekStart?: string;
      teamSlug?: string;
      /** A second team to show next to `teamSlug`, for a matchup's two sides. */
      vsSlug?: string;
      /** "all", or a date of the week; see `chooseDay`. */
      day?: string;
      /** The signed-in user, for the "My team" shortcut. */
      viewerId?: string | null;
    }): Promise<WeekPage | null> {
      const loaded = await loadSlate(input.weekStart);
      if (!loaded) return null;
      const { league, today, currentWeek, weekStart, slate } = loaded;

      const teamOptions: TeamOption[] = league.teams
        .map((t) => ({ slug: t.slug, name: t.name }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const selected = league.teams.find((t) => t.slug === input.teamSlug) ?? null;
      const selectedTeam = selected ? { slug: selected.slug, name: selected.name } : null;
      const opponent =
        selected && input.vsSlug !== selected.slug
          ? (league.teams.find((t) => t.slug === input.vsSlug) ?? null)
          : null;
      const selectedOpponent = opponent ? { slug: opponent.slug, name: opponent.name } : null;
      const mine = input.viewerId
        ? league.teams.find((t) => t.owner?.id === input.viewerId)
        : undefined;

      const shown = selected
        ? filterSlateToTeams(slate, opponent ? [selected.id, opponent.id] : [selected.id])
        : slate;
      const selectedDay = chooseDay({
        days: shown.days,
        today,
        requested: input.day,
        filtered: selected !== null,
      });
      const dayTabs = shown.days.map((day): DayTab => ({
        date: day.date,
        heading: formatDayHeading(day.date),
        weekday: weekdayShort(day.date),
        dayOfMonth: Number(day.date.slice(8)),
        games: day.games.length,
        live: day.games.filter((game) => game.status === "in_progress").length,
        isToday: day.date === today,
        isSelected: day.date === selectedDay,
      }));
      // Only what is shown leaves the server: a whole week of games is most of a megabyte of HTML.
      const days = shown.days
        .filter((day) => selectedDay === null || day.date === selectedDay)
        .map((day): DayView => ({
          date: day.date,
          heading: formatDayHeading(day.date),
          isToday: day.date === today,
          games: day.games.map((game) => ({ ...game, line: describeStatus(game) })),
        }));
      const next =
        selectedDay === null
          ? undefined
          : dayTabs.find((tab) => tab.date > selectedDay && tab.games > 0);

      // Where "one day at a time" goes from the whole week: the day an unfiltered week would open.
      const oneDay = chooseDay({ days: shown.days, today, filtered: false });
      const dayToggle: DayToggle | null =
        selectedDay !== null
          ? { show: "week", day: ALL_DAYS }
          : oneDay === null
            ? null
            : // A filtered week defaults to the whole week, so its link has to name the day.
              { show: "day", day: selected ? oneDay : null };

      const { first, last } = seasonWeeks(league.season.startsOn, league.season.endsOn);

      return {
        seasonName: league.season.name,
        weekStart,
        rangeLabel: formatWeekRange(weekStart),
        isCurrentWeek: weekStart === currentWeek,
        currentWeek,
        prevWeek: weekStart > first ? stepWeek(weekStart, -1) : null,
        nextWeek: weekStart < last ? stepWeek(weekStart, 1) : null,
        selectedDay,
        dayTabs,
        days,
        nextDay: next ? { date: next.date, heading: next.heading, games: next.games } : null,
        dayToggle,
        gameCount: shown.gameCount,
        showdownCount: shown.showdownCount,
        teams: slate.teams,
        teamOptions,
        selectedTeam,
        selectedOpponent,
        myTeam: mine ? { slug: mine.slug, name: mine.name } : null,
        empty:
          loaded.storedGames === 0
            ? "not_loaded"
            : slate.gameCount === 0
              ? "no_games"
              : selected && shown.gameCount === 0
                ? "team_idle"
                : null,
      };
    },

    /**
     * One team's current-week games for its page, each read from the team's own side. Null when
     * the slug matches no team or no season exists.
     */
    async getTeamWeek(slug: string): Promise<TeamWeek | null> {
      const loaded = await loadSlate(undefined);
      const team = loaded?.league.teams.find((t) => t.slug === slug);
      if (!loaded || !team) return null;

      const games = teamGames(loaded.slate, team.id).flatMap((game): TeamWeekGame[] => {
        const side = teamSide(game, team.id);
        if (!side) return [];
        return [
          {
            id: game.id,
            sport: game.sport,
            sportLabel: SPORTS[game.sport].shortLabel,
            day: weekdayShort(game.day),
            side,
            connector: side === "away" && !game.neutralSite ? "@" : "vs",
            pick: game[side],
            opponent: game[opposite(side)],
            neutralSite: game.neutralSite,
            isShowdown: game.isShowdown,
            result: describeGame(game, side, { withDay: true }),
          },
        ];
      });

      return {
        teamName: team.name,
        slug: team.slug,
        weekStart: loaded.weekStart,
        rangeLabel: formatWeekRange(loaded.weekStart),
        games,
      };
    },
  };
}
